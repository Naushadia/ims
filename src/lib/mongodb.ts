import { Db, MongoClient, ObjectId } from 'mongodb';
import { normalizeLocationName } from './normalize';
import type { ItemCategory, LocationStatus, LocationType, MovementType } from './types';

export interface LocationDoc {
  _id: ObjectId;
  name: string;
  normalizedName: string;
  type: LocationType;
  status: LocationStatus;
  notes: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ItemDoc {
  _id: ObjectId;
  category: ItemCategory;
  brand: string;
  model: string;
  normalizedBrand: string;
  normalizedModel: string;
  sku?: string;
  minStockAlert: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface StockBalanceDoc {
  _id: ObjectId;
  locationId: ObjectId;
  itemId: ObjectId;
  quantity: number;
  updatedAt: Date;
}

export interface MovementDoc {
  _id: ObjectId;
  type: MovementType;
  itemId: ObjectId;
  quantity: number;
  adjustmentDirection?: 'IN' | 'OUT';
  fromLocationId: ObjectId | null;
  toLocationId: ObjectId | null;
  serialOrMacs: string[];
  referenceNote: string;
  handledBy: string;
  performedBy: string;
  idempotencyKey?: string;
  createdAt: Date;
}

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
  var _campImsInitPromise: Promise<void> | undefined;
}

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('Missing MONGODB_URI environment variable.');
  }
  return uri;
}

export async function getMongoClient(): Promise<MongoClient> {
  if (!globalThis._mongoClientPromise) {
    const client = new MongoClient(getMongoUri(), {
      maxPoolSize: 5,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 8000,
      connectTimeoutMS: 8000,
    });
    globalThis._mongoClientPromise = client.connect().catch((err) => {
      globalThis._mongoClientPromise = undefined;
      throw err;
    });
  }
  return globalThis._mongoClientPromise;
}

export async function ensureDbReady(db: Db): Promise<void> {
  if (!globalThis._campImsInitPromise) {
    globalThis._campImsInitPromise = (async () => {
      await Promise.all([
        db.collection<LocationDoc>('locations').createIndex({ normalizedName: 1 }, { unique: true }),
        db.collection<LocationDoc>('locations').createIndex({ type: 1, status: 1 }),
        db
          .collection<ItemDoc>('items')
          .createIndex({ category: 1, normalizedBrand: 1, normalizedModel: 1 }, { unique: true }),
        db.collection<ItemDoc>('items').createIndex({ sku: 1 }, { sparse: true }),
        db
          .collection<StockBalanceDoc>('stock_balances')
          .createIndex({ locationId: 1, itemId: 1 }, { unique: true }),
        db.collection<StockBalanceDoc>('stock_balances').createIndex({ itemId: 1 }),
        db
          .collection<MovementDoc>('movements')
          .createIndex({ idempotencyKey: 1 }, { unique: true, sparse: true }),
        db.collection<MovementDoc>('movements').createIndex({ createdAt: -1 }),
        db.collection<MovementDoc>('movements').createIndex({ fromLocationId: 1, createdAt: -1 }),
        db.collection<MovementDoc>('movements').createIndex({ toLocationId: 1, createdAt: -1 }),
        db.collection<MovementDoc>('movements').createIndex({ itemId: 1, createdAt: -1 }),
        db.collection<MovementDoc>('movements').createIndex({ type: 1, createdAt: -1 }),
      ]);

      const now = new Date();
      const coreLocations: Array<{ name: string; type: LocationType; notes: string }> = [
        {
          name: 'Central Warehouse',
          type: 'WAREHOUSE',
          notes: 'Main hardware storage & dispatch hub',
        },
        {
          name: 'Faulty',
          type: 'FAULTY',
          notes: 'Damaged, defective, or RMA network units',
        },
      ];

      for (const loc of coreLocations) {
        const normalizedName = normalizeLocationName(loc.name);
        await db.collection<LocationDoc>('locations').updateOne(
          { normalizedName },
          {
            $setOnInsert: {
              name: loc.name,
              normalizedName,
              type: loc.type,
              status: 'ACTIVE',
              notes: loc.notes,
              createdAt: now,
              updatedAt: now,
            },
          },
          { upsert: true }
        );
      }
    })().catch((err) => {
      globalThis._campImsInitPromise = undefined;
      throw err;
    });
  }
  return globalThis._campImsInitPromise;
}

export async function getDb(): Promise<Db> {
  const client = await getMongoClient();
  const dbName = process.env.MONGODB_DB_NAME || 'camp_ims';
  const db = client.db(dbName);
  await ensureDbReady(db);
  return db;
}
