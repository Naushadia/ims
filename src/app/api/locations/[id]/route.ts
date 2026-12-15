import { MongoServerError, ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import {
  getDb,
  type ItemDoc,
  type LocationDoc,
  type MovementDoc,
  type StockBalanceDoc,
} from '@/lib/mongodb';
import { AppError } from '@/lib/movements';
import { normalizeLocationName } from '@/lib/normalize';
import { updateLocationSchema } from '@/lib/validators';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) {
      throw new AppError('Invalid location ID.', 400);
    }

    const db = await getDb();
    const oid = new ObjectId(id);
    const location = await db.collection<LocationDoc>('locations').findOne({ _id: oid });
    if (!location) {
      throw new AppError('Location not found.', 404);
    }

    const [allLocations, items, balances, movements] = await Promise.all([
      db.collection<LocationDoc>('locations').find({}).toArray(),
      db.collection<ItemDoc>('items').find({}).toArray(),
      db
        .collection<StockBalanceDoc>('stock_balances')
        .find({ locationId: oid, quantity: { $gt: 0 } })
        .toArray(),
      db
        .collection<MovementDoc>('movements')
        .find({ $or: [{ fromLocationId: oid }, { toLocationId: oid }] })
        .sort({ createdAt: -1 })
        .limit(100)
        .toArray(),
    ]);

    const locMap = new Map(allLocations.map((l) => [l._id.toHexString(), l]));
    const itemMap = new Map(items.map((i) => [i._id.toHexString(), i]));

    const inventory = balances
      .map((b) => {
        const item = itemMap.get(b.itemId.toHexString());
        if (!item) return null;
        return {
          itemId: item._id.toHexString(),
          category: item.category,
          brand: item.brand,
          model: item.model,
          sku: item.sku,
          quantity: b.quantity,
          updatedAt: b.updatedAt.toISOString(),
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((a, b) => a.category.localeCompare(b.category) || a.brand.localeCompare(b.brand));

    const history = movements.map((m) => {
      const item = itemMap.get(m.itemId.toHexString());
      const fromLoc = m.fromLocationId ? locMap.get(m.fromLocationId.toHexString()) : null;
      const toLoc = m.toLocationId ? locMap.get(m.toLocationId.toHexString()) : null;
      return {
        id: m._id.toHexString(),
        type: m.type,
        itemId: m.itemId.toHexString(),
        itemName: item ? `${item.brand} ${item.model}` : 'Unknown Equipment',
        itemCategory: item?.category ?? 'OTHER',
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

    return NextResponse.json({
      location: {
        id: location._id.toHexString(),
        name: location.name,
        type: location.type,
        status: location.status,
        notes: location.notes ?? '',
        createdAt: location.createdAt.toISOString(),
        updatedAt: location.updatedAt.toISOString(),
      },
      inventory,
      movements: history,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) {
      throw new AppError('Invalid location ID.', 400);
    }

    const body = await request.json().catch(() => null);
    const parsed = updateLocationSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid update fields.', 400);
    }

    const db = await getDb();
    const oid = new ObjectId(id);
    const existing = await db.collection<LocationDoc>('locations').findOne({ _id: oid });
    if (!existing) {
      throw new AppError('Location not found.', 404);
    }

    const updates: Partial<LocationDoc> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) {
      updates.name = parsed.data.name.trim();
      updates.normalizedName = normalizeLocationName(parsed.data.name);
    }
    if (parsed.data.status !== undefined) {
      if (existing.type !== 'CAMP' && parsed.data.status === 'INACTIVE') {
        throw new AppError('Central Warehouse and Faulty cannot be deactivated.', 400);
      }
      updates.status = parsed.data.status;
    }
    if (parsed.data.notes !== undefined) {
      updates.notes = parsed.data.notes.trim();
    }

    try {
      const updated = await db
        .collection<LocationDoc>('locations')
        .findOneAndUpdate({ _id: oid }, { $set: updates }, { returnDocument: 'after' });
      if (!updated) throw new AppError('Location not found.', 404);

      return NextResponse.json({
        location: {
          id: updated._id.toHexString(),
          name: updated.name,
          type: updated.type,
          status: updated.status,
          notes: updated.notes ?? '',
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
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
