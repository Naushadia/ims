import { MongoServerError } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { getDb, type ItemDoc, type LocationDoc, type StockBalanceDoc } from '@/lib/mongodb';
import { AppError } from '@/lib/movements';
import { normalizeLocationName } from '@/lib/normalize';
import type { CategoryCounts, LocationDTO } from '@/lib/types';
import { createLocationSchema } from '@/lib/validators';

function emptyCounts(): CategoryCounts {
  return { MIKROTIK: 0, AP: 0, SWITCH: 0, OTHER: 0, total: 0 };
}

export async function GET(request: NextRequest) {
  try {
    const db = await getDb();
    const typeFilter = request.nextUrl.searchParams.get('type');
    const query: Record<string, unknown> = {};
    if (typeFilter && ['WAREHOUSE', 'CAMP', 'FAULTY'].includes(typeFilter)) {
      query.type = typeFilter;
    }

    const [locations, items, balances] = await Promise.all([
      db.collection<LocationDoc>('locations').find(query).sort({ type: 1, name: 1 }).toArray(),
      db.collection<ItemDoc>('items').find({}).toArray(),
      db.collection<StockBalanceDoc>('stock_balances').find({ quantity: { $gt: 0 } }).toArray(),
    ]);

    const itemCategoryMap = new Map(items.map((i) => [i._id.toHexString(), i.category]));
    const countsByLoc = new Map<string, CategoryCounts>();

    for (const bal of balances) {
      const lid = bal.locationId.toHexString();
      const cat = itemCategoryMap.get(bal.itemId.toHexString());
      if (!cat) continue;
      let entry = countsByLoc.get(lid);
      if (!entry) {
        entry = emptyCounts();
        countsByLoc.set(lid, entry);
      }
      entry[cat] += bal.quantity;
      entry.total += bal.quantity;
    }

    const result: LocationDTO[] = locations.map((loc) => {
      const id = loc._id.toHexString();
      return {
        id,
        name: loc.name,
        type: loc.type,
        status: loc.status,
        notes: loc.notes ?? '',
        createdAt: loc.createdAt.toISOString(),
        updatedAt: loc.updatedAt.toISOString(),
        counts: countsByLoc.get(id) ?? emptyCounts(),
      };
    });

    return NextResponse.json({ locations: result });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = createLocationSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid location details.', 400);
    }

    const db = await getDb();
    const normalizedName = normalizeLocationName(parsed.data.name);
    const now = new Date();

    try {
      const doc: Omit<LocationDoc, '_id'> = {
        name: parsed.data.name.trim(),
        normalizedName,
        type: parsed.data.type,
        status: 'ACTIVE',
        notes: parsed.data.notes ?? '',
        createdAt: now,
        updatedAt: now,
      };
      const inserted = await db.collection<LocationDoc>('locations').insertOne(doc as LocationDoc);
      return NextResponse.json(
        {
          location: {
            id: inserted.insertedId.toHexString(),
            name: doc.name,
            type: doc.type,
            status: doc.status,
            notes: doc.notes,
            createdAt: doc.createdAt.toISOString(),
            updatedAt: doc.updatedAt.toISOString(),
            counts: emptyCounts(),
          },
        },
        { status: 201 }
      );
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new AppError('A camp or location with this name already exists.', 409);
      }
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
