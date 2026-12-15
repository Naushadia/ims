import { NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { getDb, type ItemDoc, type LocationDoc, type MovementDoc, type StockBalanceDoc } from '@/lib/mongodb';
import type { CategoryCounts, ItemCategory } from '@/lib/types';

function emptyCounts(): CategoryCounts {
  return { MIKROTIK: 0, AP: 0, SWITCH: 0, OTHER: 0, total: 0 };
}

export async function GET() {
  try {
    const db = await getDb();
    const [locations, items, balances, recentMovements] = await Promise.all([
      db.collection<LocationDoc>('locations').find({}).toArray(),
      db.collection<ItemDoc>('items').find({}).toArray(),
      db.collection<StockBalanceDoc>('stock_balances').find({ quantity: { $gt: 0 } }).toArray(),
      db.collection<MovementDoc>('movements').find({}).sort({ createdAt: -1 }).limit(8).toArray(),
    ]);

    const locMap = new Map(locations.map((l) => [l._id.toHexString(), l]));
    const itemMap = new Map(items.map((i) => [i._id.toHexString(), i]));

    const buckets = {
      warehouse: emptyCounts(),
      camps: emptyCounts(),
      faulty: emptyCounts(),
    };

    const warehouseItemQty = new Map<string, number>();

    for (const bal of balances) {
      const loc = locMap.get(bal.locationId.toHexString());
      const item = itemMap.get(bal.itemId.toHexString());
      if (!loc || !item) continue;

      const cat: ItemCategory = item.category;
      const qty = bal.quantity;

      if (loc.type === 'WAREHOUSE') {
        buckets.warehouse[cat] += qty;
        buckets.warehouse.total += qty;
        const iid = item._id.toHexString();
        warehouseItemQty.set(iid, (warehouseItemQty.get(iid) ?? 0) + qty);
      } else if (loc.type === 'CAMP') {
        buckets.camps[cat] += qty;
        buckets.camps.total += qty;
      } else if (loc.type === 'FAULTY') {
        buckets.faulty[cat] += qty;
        buckets.faulty.total += qty;
      }
    }

    const lowStockAlerts = items
      .map((item) => {
        const warehouseQty = warehouseItemQty.get(item._id.toHexString()) ?? 0;
        return {
          id: item._id.toHexString(),
          category: item.category,
          brand: item.brand,
          model: item.model,
          warehouseQty,
          minStockAlert: item.minStockAlert,
        };
      })
      .filter((row) => row.warehouseQty <= row.minStockAlert)
      .sort((a, b) => a.warehouseQty - b.warehouseQty);

    const activeCampsCount = locations.filter((l) => l.type === 'CAMP' && l.status === 'ACTIVE').length;

    const recent = recentMovements.map((m) => {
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
      buckets,
      activeCampsCount,
      equipmentCount: items.length,
      lowStockAlerts,
      recentMovements: recent,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
