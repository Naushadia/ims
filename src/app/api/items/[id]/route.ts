import { MongoServerError, ObjectId } from 'mongodb';
import { NextRequest, NextResponse } from 'next/server';
import { handleApiError } from '@/lib/api-helpers';
import { getDb, type ItemDoc } from '@/lib/mongodb';
import { AppError } from '@/lib/movements';
import { normalizeItemPart } from '@/lib/normalize';
import { updateItemSchema } from '@/lib/validators';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!ObjectId.isValid(id)) {
      throw new AppError('Invalid equipment ID.', 400);
    }

    const body = await request.json().catch(() => null);
    const parsed = updateItemSchema.safeParse(body);
    if (!parsed.success) {
      throw new AppError(parsed.error.issues[0]?.message || 'Invalid equipment fields.', 400);
    }

    const db = await getDb();
    const oid = new ObjectId(id);
    const existing = await db.collection<ItemDoc>('items').findOne({ _id: oid });
    if (!existing) {
      throw new AppError('Equipment item not found.', 404);
    }

    const setFields: Partial<ItemDoc> = { updatedAt: new Date() };
    const unsetFields: Record<string, ''> = {};

    if (parsed.data.category !== undefined) setFields.category = parsed.data.category;
    if (parsed.data.brand !== undefined) {
      setFields.brand = parsed.data.brand.trim();
      setFields.normalizedBrand = normalizeItemPart(setFields.brand);
    }
    if (parsed.data.model !== undefined) {
      setFields.model = parsed.data.model.trim();
      setFields.normalizedModel = normalizeItemPart(setFields.model);
    }
    if (parsed.data.minStockAlert !== undefined) {
      setFields.minStockAlert = parsed.data.minStockAlert;
    }
    if (parsed.data.sku !== undefined) {
      const cleanedSku = parsed.data.sku.trim().toUpperCase();
      if (cleanedSku) setFields.sku = cleanedSku;
      else unsetFields.sku = '';
    }

    try {
      const updateOp: Record<string, unknown> = { $set: setFields };
      if (Object.keys(unsetFields).length > 0) updateOp.$unset = unsetFields;

      const updated = await db
        .collection<ItemDoc>('items')
        .findOneAndUpdate({ _id: oid }, updateOp, { returnDocument: 'after' });
      if (!updated) throw new AppError('Equipment item not found.', 404);

      return NextResponse.json({
        item: {
          id: updated._id.toHexString(),
          category: updated.category,
          brand: updated.brand,
          model: updated.model,
          ...(updated.sku ? { sku: updated.sku } : {}),
          minStockAlert: updated.minStockAlert,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        },
      });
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
