import { z } from 'zod';
import { ITEM_CATEGORIES, LOCATION_STATUSES, LOCATION_TYPES, MOVEMENT_TYPES } from './types';

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const createLocationSchema = z.object({
  name: z.string().trim().min(2, 'Camp or location name is required.').max(100),
  type: z.enum(LOCATION_TYPES).default('CAMP'),
  notes: z.string().trim().max(500).optional().default(''),
});

export const updateLocationSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  status: z.enum(LOCATION_STATUSES).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createItemSchema = z.object({
  category: z.enum(ITEM_CATEGORIES),
  brand: z.string().trim().min(1, 'Brand is required.').max(80),
  model: z.string().trim().min(1, 'Model is required.').max(120),
  sku: z.string().trim().max(60).optional().default(''),
  minStockAlert: z.coerce.number().int().min(0).max(10000).default(5),
});

export const updateItemSchema = z.object({
  category: z.enum(ITEM_CATEGORIES).optional(),
  brand: z.string().trim().min(1).max(80).optional(),
  model: z.string().trim().min(1).max(120).optional(),
  sku: z.string().trim().max(60).optional(),
  minStockAlert: z.coerce.number().int().min(0).max(10000).optional(),
});

export const createMovementSchema = z.object({
  type: z.enum(MOVEMENT_TYPES),
  itemId: z.string().trim().min(1, 'Select an equipment item.'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1.').max(100000),
  adjustmentDirection: z.enum(['IN', 'OUT']).optional(),
  fromLocationId: z.string().trim().optional().nullable(),
  toLocationId: z.string().trim().optional().nullable(),
  newCampName: z.string().trim().max(100).optional().nullable(),
  serialOrMacs: z.union([z.string(), z.array(z.string())]).optional(),
  referenceNote: z.string().trim().max(500).optional().default(''),
  handledBy: z.string().trim().max(100).optional().default(''),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});
