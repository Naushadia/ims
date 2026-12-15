import { MongoServerError } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { getDb, type ItemDoc, type LocationDoc, type StockBalanceDoc } from '@/lib/mongodb';
import { AppError } from '@/lib/movements';
import { normalizeItemPart } from '@/lib/normalize';
import type { ItemDTO } from '@/lib/types';
import { createItemSchema } from '@/lib/validators';

export async function GET() {
  try {
    const db = await getDb();
    const [items, locations, balances] = await Promise.all([
      db.collection<ItemDoc>('items').find({}).sort({ category: 1, brand: 1, model: 1 }).toArray(),
      db.collection<LocationDoc>('locations').find({}).toArray(),
      db.collection<StockBalanceDoc>('stock_balances').find({ quantity: { $gt: 0 } }).toArray(),
    ]);

    const locTypeMap = new Map(locations.map((l) => [l._id.toHexString(), l.type]));
    const totalsByItem = new Map<
      string,
      { warehouse: number; camps: number; faulty: number; total: number }
    >();

    for (const bal of balances) {
      const iid = bal.itemId.toHexString();
      const ltype = locTypeMap.get(bal.locationId.toHexString());
      if (!ltype) continue;
      let t = totalsByItem.get(iid);
      if (!t) {
        t = { warehouse: 0, camps: 0, faulty: 0, total: 0 };
        totalsByItem.set(iid, t);
      }
      if (ltype === 'WAREHOUSE') t.warehouse += bal.quantity;
      else if (ltype === 'CAMP') t.camps += bal.quantity;
      else if (ltype === 'FAULTY') t.faulty += bal.quantity;
      t.total += bal.quantity;
    }

    const result: ItemDTO[] = items.map((item) => {
      const id = item._id.toHexString();
      return {
        id,
        category: item.category,
        brand: item.brand,
        model: item.model,
        ...(item.sku ? { sku: item.sku } : {}),
        minStockAlert: item.minStockAlert,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
        totals: totalsByItem.get(id) ?? { warehouse: 0, camps: 0, faulty: 0, total: 0 },
      };
    });

    return NextResponse.json({ items: result });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const parsed = createItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid equipment details.', 400);
    }

    const db = await getDb();
    const now = new Date();
    const brand = parsed.data.brand.trim();
    const model = parsed.data.model.trim();
    const sku = parsed.data.sku?.trim().toUpperCase();

    const doc: Omit<ItemDoc, '_id'> = {
      category: parsed.data.category,
      brand,
      model,
      normalizedBrand: normalizeItemPart(brand),
      normalizedModel: normalizeItemPart(model),
      ...(sku ? { sku } : {}),
      minStockAlert: parsed.data.minStockAlert,
      createdAt: now,
      updatedAt: now,
    };

    try {
      const inserted = await db.collection<ItemDoc>('items').insertOne(doc as ItemDoc);
      return NextResponse.json(
        {
          item: {
            id: inserted.insertedId.toHexString(),
            category: doc.category,
            brand: doc.brand,
            model: doc.model,
            ...(doc.sku ? { sku: doc.sku } : {}),
            minStockAlert: doc.minStockAlert,
            createdAt: doc.createdAt.toISOString(),
            updatedAt: doc.updatedAt.toISOString(),
            totals: { warehouse: 0, camps: 0, faulty: 0, total: 0 },
          },
        },
        { status: 201 }
      );
    } catch (err) {
      if (err instanceof MongoServerError && err.code === 11000) {
        throw new AppError('This equipment model already exists in the catalog.', 409);
      }
      throw err;
    }
  } catch (err) {
    return handleApiError(err);
  }
}
