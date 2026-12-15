export const LOCATION_TYPES = ['WAREHOUSE', 'CAMP', 'FAULTY'] as const;
export type LocationType = (typeof LOCATION_TYPES)[number];

export const LOCATION_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type LocationStatus = (typeof LOCATION_STATUSES)[number];

export const ITEM_CATEGORIES = ['MIKROTIK', 'AP', 'SWITCH', 'OTHER'] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const MOVEMENT_TYPES = [
  'STOCK_IN',
  'DISPATCH',
  'TRANSFER',
  'RETURN',
  'FAULTY',
  'ADJUSTMENT',
] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  MIKROTIK: 'MikroTik',
  AP: 'AP',
  SWITCH: 'Switch',
  OTHER: 'Other',
};

export const MOVEMENT_LABELS: Record<MovementType, string> = {
  STOCK_IN: 'Add Stock',
  DISPATCH: 'Send to Camp',
  TRANSFER: 'Move Between Camps',
  RETURN: 'Return to Warehouse',
  FAULTY: 'Mark Faulty',
  ADJUSTMENT: 'Fix Count',
};

export const LOCATION_TYPE_LABELS: Record<LocationType, string> = {
  WAREHOUSE: 'In Warehouse',
  CAMP: 'In Camps',
  FAULTY: 'Faulty',
};

export interface LocationDTO {
  id: string;
  name: string;
  type: LocationType;
  status: LocationStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
  counts?: CategoryCounts;
}

export interface CategoryCounts {
  MIKROTIK: number;
  AP: number;
  SWITCH: number;
  OTHER: number;
  total: number;
}

export interface ItemDTO {
  id: string;
  category: ItemCategory;
  brand: string;
  model: string;
  sku?: string;
  minStockAlert: number;
  createdAt: string;
  updatedAt: string;
  totals?: {
    warehouse: number;
    camps: number;
    faulty: number;
    total: number;
  };
}

export interface MovementDTO {
  id: string;
  type: MovementType;
  itemId: string;
  itemName: string;
  itemCategory: ItemCategory;
  quantity: number;
  adjustmentDirection?: 'IN' | 'OUT';
  fromLocationId: string | null;
  fromLocationName: string | null;
  toLocationId: string | null;
  toLocationName: string | null;
  serialOrMacs: string[];
  referenceNote: string;
  handledBy: string;
  performedBy: string;
  idempotencyKey?: string;
  createdAt: string;
}
