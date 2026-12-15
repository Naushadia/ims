import { ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { getRequestSession } from '@/lib/auth';
import { getDb, getMongoClient, type ItemDoc, type LocationDoc, type MovementDoc } from '@/lib/mongodb';
import { AppError, executeMovement } from '@/lib/movements';
import { sanitizeCsvCell } from '@/lib/normalize';
import { CATEGORY_LABELS, MOVEMENT_LABELS, type ItemCategory, type MovementType } from '@/lib/types';
import { createMovementSchema } from '@/lib/validators';

export async function GET(request: NextRequest) {
  try {
    const db = await getDb();
    const params = request.nextUrl.searchParams;
    const locationId = params.get('locationId');
    const category = params.get('category');
    const type = params.get('type');
    const from = params.get('from');
    const to = params.get('to');
    const q = params.get('q')?.trim().toLowerCase() || '';
    const format = params.get('format');
    const limitParam = Number(params.get('limit') || 200);
    const limit = format === 'csv' ? 5000 : Math.min(Math.max(limitParam, 1), 500);

    const [locations, items] = await Promise.all([
      db.collection<LocationDoc>('locations').find({}).toArray(),
      db.collection<ItemDoc>('items').find({}).toArray(),
    ]);

    const locMap = new Map(locations.map((l) => [l._id.toHexString(), l]));
    const itemMap = new Map(items.map((i) => [i._id.toHexString(), i]));

    const query: Record<string, unknown> = {};

    if (locationId && ObjectId.isValid(locationId)) {
      const oid = new ObjectId(locationId);
      query.$or = [{ fromLocationId: oid }, { toLocationId: oid }];
    }

    if (type && ['STOCK_IN', 'DISPATCH', 'TRANSFER', 'RETURN', 'FAULTY', 'ADJUSTMENT'].includes(type)) {
      query.type = type;
    }

    if (category && ['MIKROTIK', 'AP', 'SWITCH', 'OTHER'].includes(category)) {
      const matchingItemIds = items
        .filter((i) => i.category === (category as ItemCategory))
        .map((i) => i._id);
      query.itemId = { $in: matchingItemIds };
    }

    if (from || to) {
      const dateRange: Record<string, Date> = {};
      if (from) {
        const d = new Date(from);
        if (!Number.isNaN(d.getTime())) dateRange.$gte = d;
      }
      if (to) {
        const d = new Date(to);
        if (!Number.isNaN(d.getTime())) {
          d.setHours(23, 59, 59, 999);
          dateRange.$lte = d;
        }
      }
      if (Object.keys(dateRange).length > 0) {
        query.createdAt = dateRange;
      }
    }

    const docs = await db
      .collection<MovementDoc>('movements')
      .find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();

    let rows = docs.map((m) => {
      const item = itemMap.get(m.itemId.toHexString());
      const fromLoc = m.fromLocationId ? locMap.get(m.fromLocationId.toHexString()) : null;
      const toLoc = m.toLocationId ? locMap.get(m.toLocationId.toHexString()) : null;
      return {
        id: m._id.toHexString(),
        type: m.type,
        itemId: m.itemId.toHexString(),
        itemName: item ? `${item.brand} ${item.model}` : 'Unknown Equipment',
        itemCategory: item?.category ?? ('OTHER' as ItemCategory),
        quantity: m.quantity,
        adjustmentDirection: m.adjustmentDirection,
        fromLocationId: fromLoc ? fromLoc._id.toHexString() : null,
        fromLocationName: fromLoc?.name ?? null,
        toLocationId: toLoc ? toLoc._id.toHexString() : null,
        toLocationName: toLoc?.name ?? null,
        serialOrMacs: m.serialOrMacs ?? [],
        referenceNote: m.referenceNote ?? '',
        handledBy: m.handledBy ?? '',
        performedBy: m.performedBy,
        createdAt: m.createdAt.toISOString(),
      };
    });

    if (q) {
      rows = rows.filter(
        (r) =>
          r.itemName.toLowerCase().includes(q) ||
          (r.fromLocationName && r.fromLocationName.toLowerCase().includes(q)) ||
          (r.toLocationName && r.toLocationName.toLowerCase().includes(q)) ||
          r.referenceNote.toLowerCase().includes(q) ||
          r.handledBy.toLowerCase().includes(q) ||
          r.serialOrMacs.some((s) => s.toLowerCase().includes(q))
      );
    }

    if (format === 'csv') {
      const headers = [
        'Date',
        'Action',
        'Category',
        'Equipment',
        'Qty',
        'From',
        'To',
        'Serial / MACs',
        'Handled By',
        'Note',
        'Recorded By',
      ];
      const csvLines = [headers.map(sanitizeCsvCell).join(',')];
      for (const r of rows) {
        const actionLabel =
          r.type === 'ADJUSTMENT' && r.adjustmentDirection
            ? `${MOVEMENT_LABELS[r.type as MovementType]} (${r.adjustmentDirection === 'IN' ? '+' : '-'})`
            : MOVEMENT_LABELS[r.type as MovementType] || r.type;
        csvLines.push(
          [
            r.createdAt,
            actionLabel,
            CATEGORY_LABELS[r.itemCategory] || r.itemCategory,
            r.itemName,
            r.quantity,
            r.fromLocationName || '-',
            r.toLocationName || '-',
            r.serialOrMacs.join('; '),
            r.handledBy || '-',
            r.referenceNote || '',
            r.performedBy,
          ]
            .map(sanitizeCsvCell)
            .join(',')
        );
      }
      return new NextResponse(csvLines.join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="ims-history.csv"',
        },
      });
    }

    return NextResponse.json({ movements: rows });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getRequestSession(request);
    if (!session) {
      throw new AppError('Unauthorized. Please sign in.', 401);
    }

    const body = await request.json().catch(() => null);
    const parsed = createMovementSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Check movement form fields.', 400);
    }

    const [client, db] = await Promise.all([getMongoClient(), getDb()]);
    const result = await executeMovement(db, client, {
      ...parsed.data,
      performedBy: session.email,
    });

    return NextResponse.json(result, { status: result.deduplicated ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
