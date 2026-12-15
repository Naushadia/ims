import { ClientSession, Db, MongoServerError, ObjectId } from 'mongodb';
import type { ItemDoc, LocationDoc, MovementDoc, StockBalanceDoc } from './mongodb';
import { normalizeLocationName, parseSerialsOrMacs } from './normalize';
import type { MovementDTO, MovementType } from './types';

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface ExecuteMovementInput {
  type: MovementType;
  itemId: string;
  quantity: number;
  adjustmentDirection?: 'IN' | 'OUT';
  fromLocationId?: string | null;
  toLocationId?: string | null;
  newCampName?: string | null;
  serialOrMacs?: string | string[];
  referenceNote?: string;
  handledBy?: string;
  idempotencyKey?: string;
  performedBy: string;
}

export interface ExecuteMovementResult {
  movement: MovementDTO;
  deduplicated: boolean;
  createdCamp?: { id: string; name: string };
}

function parseObjectId(id: string | null | undefined, label: string): ObjectId {
  if (!id || !ObjectId.isValid(id)) {
    throw new AppError(`Invalid ${label}.`, 400);
  }
  return new ObjectId(id);
}

async function resolveOrCreateCampByName(
  db: Db,
  session: ClientSession,
  rawName: string
): Promise<{ location: LocationDoc; created: boolean }> {
  const trimmed = rawName.trim();
  if (trimmed.length < 2) {
    throw new AppError('Camp name must be at least 2 characters.', 400);
  }
  const normalizedName = normalizeLocationName(trimmed);
  const locationsCol = db.collection<LocationDoc>('locations');
  const existing = await locationsCol.findOne({ normalizedName }, { session });
  if (existing) {
    if (existing.type !== 'CAMP') {
      throw new AppError(`"${existing.name}" is not a camp location.`, 400);
    }
    if (existing.status !== 'ACTIVE') {
      throw new AppError(`Camp "${existing.name}" is inactive.`, 400);
    }
    return { location: existing, created: false };
  }

  const now = new Date();
  const doc: Omit<LocationDoc, '_id'> = {
    name: trimmed,
    normalizedName,
    type: 'CAMP',
    status: 'ACTIVE',
    notes: '',
    createdAt: now,
    updatedAt: now,
  };
  const inserted = await locationsCol.insertOne(doc as LocationDoc, { session });
  return {
    location: { _id: inserted.insertedId, ...doc },
    created: true,
  };
}

async function decrementBalanceOrThrow(
  db: Db,
  session: ClientSession,
  location: LocationDoc,
  itemId: ObjectId,
  qty: number,
  now: Date
): Promise<void> {
  const balancesCol = db.collection<StockBalanceDoc>('stock_balances');
  const updated = await balancesCol.findOneAndUpdate(
    {
      locationId: location._id,
      itemId,
      quantity: { $gte: qty },
    },
    {
      $inc: { quantity: -qty },
      $set: { updatedAt: now },
    },
    { session, returnDocument: 'after' }
  );

  if (!updated) {
    const current = await balancesCol.findOne({ locationId: location._id, itemId }, { session });
    const available = current?.quantity ?? 0;
    throw new AppError(
      `Not enough stock in ${location.name} (available: ${available}, needed: ${qty}).`,
      400
    );
  }
}

async function incrementBalance(
  db: Db,
  session: ClientSession,
  locationId: ObjectId,
  itemId: ObjectId,
  qty: number,
  now: Date
): Promise<void> {
  await db.collection<StockBalanceDoc>('stock_balances').updateOne(
    { locationId, itemId },
    {
      $inc: { quantity: qty },
      $set: { updatedAt: now },
    },
    { upsert: true, session }
  );
}

async function buildMovementDTO(
  db: Db,
  doc: MovementDoc,
  session?: ClientSession
): Promise<MovementDTO> {
  const [item, fromLoc, toLoc] = await Promise.all([
    db.collection<ItemDoc>('items').findOne({ _id: doc.itemId }, { session }),
    doc.fromLocationId
      ? db.collection<LocationDoc>('locations').findOne({ _id: doc.fromLocationId }, { session })
      : Promise.resolve(null),
    doc.toLocationId
      ? db.collection<LocationDoc>('locations').findOne({ _id: doc.toLocationId }, { session })
      : Promise.resolve(null),
  ]);

  return {
    id: doc._id.toHexString(),
    type: doc.type,
    itemId: doc.itemId.toHexString(),
    itemName: item ? `${item.brand} ${item.model}` : 'Unknown Equipment',
    itemCategory: item?.category ?? 'OTHER',
    quantity: doc.quantity,
    adjustmentDirection: doc.adjustmentDirection,
    fromLocationId: doc.fromLocationId ? doc.fromLocationId.toHexString() : null,
    fromLocationName: fromLoc?.name ?? null,
    toLocationId: doc.toLocationId ? doc.toLocationId.toHexString() : null,
    toLocationName: toLoc?.name ?? null,
    serialOrMacs: doc.serialOrMacs ?? [],
    referenceNote: doc.referenceNote ?? '',
    handledBy: doc.handledBy ?? '',
    performedBy: doc.performedBy,
    idempotencyKey: doc.idempotencyKey,
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function executeMovement(
  db: Db,
  client: import('mongodb').MongoClient,
  input: ExecuteMovementInput
): Promise<ExecuteMovementResult> {
  const itemObjectId = parseObjectId(input.itemId, 'equipment selection');
  const serialOrMacs = parseSerialsOrMacs(input.serialOrMacs);
  const referenceNote = (input.referenceNote ?? '').trim();
  const handledBy = (input.handledBy ?? '').trim();
  const idempotencyKey = input.idempotencyKey?.trim() || undefined;

  if (input.type === 'ADJUSTMENT' && referenceNote.length < 3) {
    throw new AppError('Please enter a reason when fixing stock count.', 400);
  }

  if (idempotencyKey) {
    const existing = await db.collection<MovementDoc>('movements').findOne({ idempotencyKey });
    if (existing) {
      return {
        movement: await buildMovementDTO(db, existing),
        deduplicated: true,
      };
    }
  }

  const session = client.startSession();
  let result: ExecuteMovementResult | null = null;

  try {
    await session.withTransaction(async () => {
      const now = new Date();
      const locationsCol = db.collection<LocationDoc>('locations');
      const itemsCol = db.collection<ItemDoc>('items');
      const movementsCol = db.collection<MovementDoc>('movements');

      if (idempotencyKey) {
        const existingInTx = await movementsCol.findOne({ idempotencyKey }, { session });
        if (existingInTx) {
          result = {
            movement: await buildMovementDTO(db, existingInTx, session),
            deduplicated: true,
          };
          return;
        }
      }

      const item = await itemsCol.findOne({ _id: itemObjectId }, { session });
      if (!item) {
        throw new AppError('Selected equipment item was not found.', 404);
      }

      const [warehouseLoc, faultyLoc] = await Promise.all([
        locationsCol.findOne({ type: 'WAREHOUSE' }, { session }),
        locationsCol.findOne({ type: 'FAULTY' }, { session }),
      ]);

      let fromLoc: LocationDoc | null = null;
      let toLoc: LocationDoc | null = null;
      let createdCamp: { id: string; name: string } | undefined;
      let adjustmentDirection: 'IN' | 'OUT' | undefined;

      const getLocById = async (id: string, label: string): Promise<LocationDoc> => {
        const oid = parseObjectId(id, label);
        const loc = await locationsCol.findOne({ _id: oid }, { session });
        if (!loc) throw new AppError(`${label} was not found.`, 404);
        if (loc.status !== 'ACTIVE') throw new AppError(`${loc.name} is inactive.`, 400);
        return loc;
      };

      switch (input.type) {
        case 'STOCK_IN': {
          if (input.newCampName?.trim()) {
            const resolved = await resolveOrCreateCampByName(db, session, input.newCampName);
            toLoc = resolved.location;
            if (resolved.created) {
              createdCamp = { id: toLoc._id.toHexString(), name: toLoc.name };
            }
          } else if (input.toLocationId) {
            toLoc = await getLocById(input.toLocationId, 'destination location');
            if (toLoc.type === 'FAULTY') {
              throw new AppError('Cannot add new stock directly into Faulty.', 400);
            }
          } else if (warehouseLoc) {
            toLoc = warehouseLoc;
          } else {
            throw new AppError('Select a destination for Add Stock.', 400);
          }
          await incrementBalance(db, session, toLoc._id, item._id, input.quantity, now);
          break;
        }

        case 'DISPATCH': {
          fromLoc = input.fromLocationId
            ? await getLocById(input.fromLocationId, 'source warehouse')
            : warehouseLoc;
          if (!fromLoc) throw new AppError('Central Warehouse not found.', 404);
          if (fromLoc.type !== 'WAREHOUSE') {
            throw new AppError('Send to Camp must come from Warehouse.', 400);
          }

          if (input.newCampName?.trim()) {
            const resolved = await resolveOrCreateCampByName(db, session, input.newCampName);
            toLoc = resolved.location;
            if (resolved.created) {
              createdCamp = { id: toLoc._id.toHexString(), name: toLoc.name };
            }
          } else if (input.toLocationId) {
            toLoc = await getLocById(input.toLocationId, 'destination camp');
            if (toLoc.type !== 'CAMP') {
              throw new AppError('Destination must be a Camp.', 400);
            }
          } else {
            throw new AppError('Select or type a Camp name.', 400);
          }

          await decrementBalanceOrThrow(db, session, fromLoc, item._id, input.quantity, now);
          await incrementBalance(db, session, toLoc._id, item._id, input.quantity, now);
          break;
        }

        case 'TRANSFER': {
          if (!input.fromLocationId) {
            throw new AppError('Select the source camp.', 400);
          }
          fromLoc = await getLocById(input.fromLocationId, 'source camp');
          if (fromLoc.type !== 'CAMP') {
            throw new AppError('Move Between Camps requires a Camp as the source.', 400);
          }

          if (input.newCampName?.trim()) {
            const resolved = await resolveOrCreateCampByName(db, session, input.newCampName);
            toLoc = resolved.location;
            if (resolved.created) {
              createdCamp = { id: toLoc._id.toHexString(), name: toLoc.name };
            }
          } else if (input.toLocationId) {
            toLoc = await getLocById(input.toLocationId, 'destination camp');
            if (toLoc.type !== 'CAMP') {
              throw new AppError('Destination must be a Camp.', 400);
            }
          } else {
            throw new AppError('Select or type the destination Camp.', 400);
          }

          if (fromLoc._id.equals(toLoc._id)) {
            throw new AppError('Source camp and destination camp cannot be the same.', 400);
          }

          await decrementBalanceOrThrow(db, session, fromLoc, item._id, input.quantity, now);
          await incrementBalance(db, session, toLoc._id, item._id, input.quantity, now);
          break;
        }

        case 'RETURN': {
          if (!input.fromLocationId) {
            throw new AppError('Select the camp returning this equipment.', 400);
          }
          fromLoc = await getLocById(input.fromLocationId, 'source location');
          if (fromLoc.type === 'WAREHOUSE') {
            throw new AppError('Equipment is already in Warehouse.', 400);
          }

          toLoc = input.toLocationId
            ? await getLocById(input.toLocationId, 'destination warehouse')
            : warehouseLoc;
          if (!toLoc || toLoc.type !== 'WAREHOUSE') {
            throw new AppError('Return destination must be Warehouse.', 400);
          }

          await decrementBalanceOrThrow(db, session, fromLoc, item._id, input.quantity, now);
          await incrementBalance(db, session, toLoc._id, item._id, input.quantity, now);
          break;
        }

        case 'FAULTY': {
          if (!input.fromLocationId) {
            throw new AppError('Select where the faulty unit is coming from.', 400);
          }
          fromLoc = await getLocById(input.fromLocationId, 'source location');
          if (fromLoc.type === 'FAULTY') {
            throw new AppError('Equipment is already marked Faulty.', 400);
          }

          toLoc = input.toLocationId
            ? await getLocById(input.toLocationId, 'Faulty location')
            : faultyLoc;
          if (!toLoc || toLoc.type !== 'FAULTY') {
            throw new AppError('Faulty location not found.', 404);
          }

          await decrementBalanceOrThrow(db, session, fromLoc, item._id, input.quantity, now);
          await incrementBalance(db, session, toLoc._id, item._id, input.quantity, now);
          break;
        }

        case 'ADJUSTMENT': {
          adjustmentDirection = input.adjustmentDirection ?? 'OUT';
          const targetId =
            adjustmentDirection === 'IN'
              ? input.toLocationId || input.fromLocationId
              : input.fromLocationId || input.toLocationId;

          if (!targetId) {
            throw new AppError('Select a location for Fix Count.', 400);
          }
          const loc = await getLocById(targetId, 'location');

          if (adjustmentDirection === 'IN') {
            toLoc = loc;
            await incrementBalance(db, session, loc._id, item._id, input.quantity, now);
          } else {
            fromLoc = loc;
            await decrementBalanceOrThrow(db, session, loc, item._id, input.quantity, now);
          }
          break;
        }
      }

      const movementDoc: Omit<MovementDoc, '_id'> = {
        type: input.type,
        itemId: item._id,
        quantity: input.quantity,
        ...(adjustmentDirection ? { adjustmentDirection } : {}),
        fromLocationId: fromLoc ? fromLoc._id : null,
        toLocationId: toLoc ? toLoc._id : null,
        serialOrMacs,
        referenceNote,
        handledBy,
        performedBy: input.performedBy,
        ...(idempotencyKey ? { idempotencyKey } : {}),
        createdAt: now,
      };

      const inserted = await movementsCol.insertOne(movementDoc as MovementDoc, { session });
      const saved: MovementDoc = { _id: inserted.insertedId, ...movementDoc };

      result = {
        movement: await buildMovementDTO(db, saved, session),
        deduplicated: false,
        createdCamp,
      };
    });
  } catch (err) {
    if (err instanceof MongoServerError && err.code === 11000 && idempotencyKey) {
      const existing = await db.collection<MovementDoc>('movements').findOne({ idempotencyKey });
      if (existing) {
        return {
          movement: await buildMovementDTO(db, existing),
          deduplicated: true,
        };
      }
    }
    throw err;
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new AppError('Could not complete stock movement.', 500);
  }
  return result;
}
