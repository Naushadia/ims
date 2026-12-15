'use client';

import { X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  MOVEMENT_LABELS,
  MOVEMENT_TYPES,
  type ItemDTO,
  type LocationDTO,
  type MovementType,
} from '@/lib/types';
import CampCombobox from './CampCombobox';
import { useToast } from './ToastProvider';

interface QuickMoveModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  defaultType?: MovementType;
  defaultLocationId?: string;
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function QuickMoveModal({
  open,
  onClose,
  onSuccess,
  defaultType = 'DISPATCH',
  defaultLocationId = '',
}: QuickMoveModalProps) {
  const { showToast } = useToast();

  const [locations, setLocations] = useState<LocationDTO[]>([]);
  const [items, setItems] = useState<ItemDTO[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  const [type, setType] = useState<MovementType>(defaultType);
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [adjustmentDirection, setAdjustmentDirection] = useState<'IN' | 'OUT'>('OUT');
  const [fromLocationId, setFromLocationId] = useState('');
  const [toLocationId, setToLocationId] = useState('');
  const [newCampName, setNewCampName] = useState('');
  const [serialOrMacs, setSerialOrMacs] = useState('');
  const [handledBy, setHandledBy] = useState('');
  const [referenceNote, setReferenceNote] = useState('');
  const [keepCamp, setKeepCamp] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(makeUuid);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [savedCount, setSavedCount] = useState(0);

  const warehouse = useMemo(
    () => locations.find((l) => l.type === 'WAREHOUSE') || null,
    [locations]
  );

  const fetchLookups = useCallback(async () => {
    setLoadingData(true);
    try {
      const [locRes, itemRes] = await Promise.all([fetch('/api/locations'), fetch('/api/items')]);
      const locData = await locRes.json();
      const itemData = await itemRes.json();
      setLocations(locData.locations || []);
      setItems(itemData.items || []);
    } catch {
      setError('Could not load camps and equipment.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError('');
    setSavedCount(0);
    setType(defaultType);
    setItemId('');
    setQuantity('1');
    setSerialOrMacs('');
    setReferenceNote('');
    setNewCampName('');
    setIdempotencyKey(makeUuid());

    if (defaultLocationId) {
      if (defaultType === 'RETURN' || defaultType === 'FAULTY' || defaultType === 'TRANSFER') {
        setFromLocationId(defaultLocationId);
        setToLocationId('');
      } else {
        setToLocationId(defaultLocationId);
        setFromLocationId('');
      }
    } else {
      setFromLocationId('');
      setToLocationId('');
    }
    fetchLookups();
  }, [open, defaultType, defaultLocationId, fetchLookups]);

  useEffect(() => {
    if (!open || !warehouse) return;
    if (type === 'STOCK_IN' && !toLocationId && !newCampName) {
      setToLocationId(warehouse.id);
    }
    if (type === 'DISPATCH') {
      setFromLocationId(warehouse.id);
    }
    if (type === 'RETURN') {
      setToLocationId(warehouse.id);
    }
  }, [open, type, warehouse, toLocationId, newCampName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, submitting, onClose]);

  if (!open) return null;

  const handleActionChange = (nextType: MovementType) => {
    setType(nextType);
    setError('');
    setNewCampName('');
    setFromLocationId(nextType === 'DISPATCH' && warehouse ? warehouse.id : '');
    setToLocationId(
      (nextType === 'STOCK_IN' || nextType === 'RETURN') && warehouse ? warehouse.id : ''
    );
    setIdempotencyKey(makeUuid());
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!itemId) return setError('Please select an equipment item.');
    const qtyNum = parseInt(quantity, 10);
    if (!qtyNum || qtyNum < 1) return setError('Quantity must be at least 1.');
    if (type === 'ADJUSTMENT' && referenceNote.trim().length < 3) {
      return setError('Please enter a short reason for fixing the count.');
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        type,
        itemId,
        quantity: qtyNum,
        serialOrMacs,
        handledBy: handledBy.trim(),
        referenceNote: referenceNote.trim(),
        idempotencyKey,
      };

      if (type === 'STOCK_IN') {
        payload.toLocationId = toLocationId || null;
        payload.newCampName = newCampName || null;
      } else if (type === 'DISPATCH') {
        payload.fromLocationId = fromLocationId || warehouse?.id || null;
        payload.toLocationId = toLocationId || null;
        payload.newCampName = newCampName || null;
      } else if (type === 'TRANSFER') {
        payload.fromLocationId = fromLocationId || null;
        payload.toLocationId = toLocationId || null;
        payload.newCampName = newCampName || null;
      } else if (type === 'RETURN') {
        payload.fromLocationId = fromLocationId || null;
        payload.toLocationId = toLocationId || warehouse?.id || null;
      } else if (type === 'FAULTY') {
        payload.fromLocationId = fromLocationId || null;
      } else if (type === 'ADJUSTMENT') {
        payload.adjustmentDirection = adjustmentDirection;
        if (adjustmentDirection === 'IN') {
          payload.toLocationId = toLocationId || fromLocationId || null;
        } else {
          payload.fromLocationId = fromLocationId || toLocationId || null;
        }
      }

      const res = await fetch('/api/movements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not save movement.');
        return;
      }

      const label = MOVEMENT_LABELS[type];
      showToast(
        data.createdCamp
          ? `${label} saved — created camp "${data.createdCamp.name}"`
          : `${label} saved`
      );
      onSuccess?.();

      if (keepCamp) {
        setSavedCount((c) => c + 1);
        setItemId('');
        setQuantity('1');
        setSerialOrMacs('');
        setReferenceNote('');
        setIdempotencyKey(makeUuid());
        if (data.createdCamp) {
          setToLocationId(data.createdCamp.id);
          setNewCampName('');
        }
        await fetchLookups();
      } else {
        onClose();
      }
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={() => !submitting && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="modal-title">Move Stock</div>
            {savedCount > 0 && (
              <div className="form-hint" style={{ color: 'var(--success)' }}>
                {savedCount} item{savedCount > 1 ? 's' : ''} saved — ready for next item
              </div>
            )}
          </div>
          <button
            type="button"
            className="close-btn"
            onClick={() => !submitting && onClose()}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div className="modal-body">
            {error && <div className="alert alert-error">{error}</div>}

            <div className="form-group">
              <label className="form-label">Action</label>
              <div className="action-grid">
                {MOVEMENT_TYPES.map((mType) => (
                  <button
                    key={mType}
                    type="button"
                    className={`action-chip${type === mType ? ' active' : ''}`}
                    onClick={() => handleActionChange(mType)}
                  >
                    {MOVEMENT_LABELS[mType]}
                  </button>
                ))}
              </div>
            </div>

            {type === 'STOCK_IN' && (
              <div className="form-group">
                <label className="form-label">Add Stock Into (Warehouse or Camp)</label>
                <CampCombobox
                  locations={locations}
                  selectedId={toLocationId}
                  newCampName={newCampName}
                  allowCreate
                  includeWarehouse
                  placeholder="Central Warehouse or type/pick a camp..."
                  onChange={({ locationId, newCampName: typed }) => {
                    setToLocationId(locationId);
                    setNewCampName(typed);
                  }}
                />
                <span className="form-hint">
                  Use Warehouse for new purchases, or pick/type a Camp for opening stock.
                </span>
              </div>
            )}

            {type === 'DISPATCH' && (
              <div className="form-group">
                <label className="form-label">Destination Camp</label>
                <CampCombobox
                  locations={locations}
                  selectedId={toLocationId}
                  newCampName={newCampName}
                  allowCreate
                  placeholder="Search camp or type a new camp name..."
                  onChange={({ locationId, newCampName: typed }) => {
                    setToLocationId(locationId);
                    setNewCampName(typed);
                  }}
                />
                <span className="form-hint">
                  Sending from {warehouse?.name || 'Central Warehouse'}. Type a new name to auto-create it.
                </span>
              </div>
            )}

            {type === 'TRANSFER' && (
              <div className="form-row-2">
                <div className="form-group">
                  <label className="form-label">From Camp</label>
                  <CampCombobox
                    locations={locations}
                    selectedId={fromLocationId}
                    newCampName=""
                    placeholder="Pick source camp..."
                    onChange={({ locationId }) => setFromLocationId(locationId)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">To Camp</label>
                  <CampCombobox
                    locations={locations}
                    selectedId={toLocationId}
                    newCampName={newCampName}
                    allowCreate
                    excludeId={fromLocationId}
                    placeholder="Pick or type new camp..."
                    onChange={({ locationId, newCampName: typed }) => {
                      setToLocationId(locationId);
                      setNewCampName(typed);
                    }}
                  />
                </div>
              </div>
            )}

            {type === 'RETURN' && (
              <div className="form-group">
                <label className="form-label">Returning From Camp</label>
                <CampCombobox
                  locations={locations}
                  selectedId={fromLocationId}
                  newCampName=""
                  placeholder="Pick camp returning equipment..."
                  onChange={({ locationId }) => setFromLocationId(locationId)}
                />
                <span className="form-hint">Will be added back to Central Warehouse.</span>
              </div>
            )}

            {type === 'FAULTY' && (
              <div className="form-group">
                <label className="form-label">Faulty Item Location</label>
                <CampCombobox
                  locations={locations}
                  selectedId={fromLocationId}
                  newCampName=""
                  includeWarehouse
                  placeholder="Pick Warehouse or Camp..."
                  onChange={({ locationId }) => setFromLocationId(locationId)}
                />
                <span className="form-hint">Moves unit out of active stock into Faulty.</span>
              </div>
            )}

            {type === 'ADJUSTMENT' && (
              <div className="form-row-2">
                <div className="form-group">
                  <label className="form-label">Location</label>
                  <CampCombobox
                    locations={locations}
                    selectedId={adjustmentDirection === 'IN' ? toLocationId : fromLocationId}
                    newCampName=""
                    includeWarehouse
                    placeholder="Pick Warehouse or Camp..."
                    onChange={({ locationId }) => {
                      if (adjustmentDirection === 'IN') setToLocationId(locationId);
                      else setFromLocationId(locationId);
                    }}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Count Change</label>
                  <select
                    className="form-select"
                    value={adjustmentDirection}
                    onChange={(e) => {
                      const dir = e.target.value as 'IN' | 'OUT';
                      const currentLoc = adjustmentDirection === 'IN' ? toLocationId : fromLocationId;
                      setAdjustmentDirection(dir);
                      if (dir === 'IN') {
                        setToLocationId(currentLoc);
                        setFromLocationId('');
                      } else {
                        setFromLocationId(currentLoc);
                        setToLocationId('');
                      }
                    }}
                  >
                    <option value="OUT">Subtract (-)</option>
                    <option value="IN">Add (+)</option>
                  </select>
                </div>
              </div>
            )}

            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Equipment</label>
                <select
                  className="form-select"
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value)}
                  disabled={loadingData}
                >
                  <option value="">
                    {loadingData ? 'Loading equipment...' : 'Select equipment...'}
                  </option>
                  {items.map((item) => (
                    <option key={item.id} value={item.id}>
                      [{CATEGORY_LABELS[item.category]}] {item.brand} {item.model} (WH:{' '}
                      {item.totals?.warehouse ?? 0})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Quantity</label>
                <input
                  type="number"
                  min={1}
                  className="form-input"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Handled By (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Technician or staff name"
                  value={handledBy}
                  onChange={(e) => setHandledBy(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label className="form-label">
                  Note {type === 'ADJUSTMENT' ? '(Required)' : '(Optional)'}
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={
                    type === 'ADJUSTMENT' ? 'Reason for count fix' : 'PO #, ticket, or remarks'
                  }
                  value={referenceNote}
                  onChange={(e) => setReferenceNote(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Serial / MAC Numbers (Optional)</label>
              <textarea
                className="form-textarea"
                placeholder="Paste serials or MACs separated by comma or new line"
                value={serialOrMacs}
                onChange={(e) => setSerialOrMacs(e.target.value)}
              />
            </div>

            <label className="keep-toggle">
              <input
                type="checkbox"
                checked={keepCamp}
                onChange={(e) => setKeepCamp(e.target.checked)}
              />
              <span>Keep same camp selected to add another item</span>
            </label>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              {savedCount > 0 ? 'Done' : 'Cancel'}
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : `Save ${MOVEMENT_LABELS[type]}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
