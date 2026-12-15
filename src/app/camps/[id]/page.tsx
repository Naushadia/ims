'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import Drawer from '@/components/Drawer';
import { useToast } from '@/components/ToastProvider';
import {
  CATEGORY_LABELS,
  MOVEMENT_LABELS,
  type ItemCategory,
  type LocationDTO,
  type MovementDTO,
} from '@/lib/types';

interface CampInventoryRow {
  itemId: string;
  category: ItemCategory;
  brand: string;
  model: string;
  sku?: string;
  quantity: number;
  updatedAt: string;
}

export default function CampDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { showToast } = useToast();

  const [location, setLocation] = useState<LocationDTO | null>(null);
  const [inventory, setInventory] = useState<CampInventoryRow[]>([]);
  const [movements, setMovements] = useState<MovementDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadDetail = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetch(`/api/locations/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load location.');
      setLocation(data.location);
      setInventory(data.inventory || []);
      setMovements(data.movements || []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load location.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const openEdit = () => {
    if (!location) return;
    setEditName(location.name);
    setEditStatus(location.status);
    setEditNotes(location.notes || '');
    setFormError('');
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!location) return;
    setFormError('');
    setSaving(true);
    try {
      const res = await fetch(`/api/locations/${location.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          status: editStatus,
          notes: editNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not update.');
        return;
      }
      showToast('Location updated');
      setEditOpen(false);
      await loadDetail();
    } catch {
      setFormError('Network error.');
    } finally {
      setSaving(false);
    }
  };

  const totalUnits = inventory.reduce((sum, row) => sum + row.quantity, 0);

  return (
    <AppShell
      title={location ? location.name : 'Camp Details'}
      onDataChanged={loadDetail}
      defaultMoveType={location?.type === 'CAMP' ? 'DISPATCH' : 'STOCK_IN'}
      defaultMoveLocationId={location?.id || ''}
    >
      <div className="breadcrumb">
        <Link href="/camps">Camps</Link>
        <span>/</span>
        <span style={{ color: 'var(--text-primary)' }}>{location?.name || 'Details'}</span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="card">
          <div className="empty-state">Loading camp details...</div>
        </div>
      ) : location ? (
        <>
          <div className="page-topbar">
            <div className="page-topbar-left">
              <h2 className="page-title">{location.name}</h2>
              <span className="page-topbar-count">
                ({totalUnits} unit{totalUnits === 1 ? '' : 's'})
              </span>
              <span
                className={location.status === 'ACTIVE' ? 'text-success' : 'text-meta'}
                style={{ fontSize: 12, fontWeight: 600 }}
              >
                {location.status === 'ACTIVE' ? 'Active' : 'Inactive'}
              </span>
            </div>

            <div className="page-topbar-right">
              <button type="button" className="btn btn-secondary" onClick={openEdit}>
                Edit Info
              </button>
            </div>
          </div>

          {location.notes && (
            <div className="card" style={{ marginBottom: 16 }}>
              <div className="card-body" style={{ padding: '12px 16px', fontSize: 13 }}>
                <span className="text-secondary">Notes: </span>
                {location.notes}
              </div>
            </div>
          )}

          <div className="card" style={{ marginBottom: 20 }}>
            <div className="card-header">
              <span className="card-title">Current Equipment at {location.name}</span>
              <span className="text-meta" style={{ fontSize: 12 }}>
                {inventory.length} model{inventory.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>Brand &amp; Model</th>
                    <th>SKU</th>
                    <th style={{ textAlign: 'right' }}>Quantity</th>
                    <th>Last Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {inventory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="empty-state">
                        No equipment currently at this location.
                      </td>
                    </tr>
                  ) : (
                    inventory.map((item) => (
                      <tr key={item.itemId}>
                        <td className="text-secondary">{CATEGORY_LABELS[item.category]}</td>
                        <td style={{ fontWeight: 600 }}>
                          {item.brand} {item.model}
                        </td>
                        <td className="td-mono">{item.sku || '—'}</td>
                        <td className="td-num" style={{ fontWeight: 600 }}>
                          {item.quantity}
                        </td>
                        <td className="text-meta" style={{ fontSize: 12 }}>
                          {new Date(item.updatedAt).toLocaleString()}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <span className="card-title">Stock History</span>
              <span className="text-meta" style={{ fontSize: 12 }}>
                Latest {movements.length} movements
              </span>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Action</th>
                    <th>Equipment</th>
                    <th style={{ textAlign: 'right' }}>Qty</th>
                    <th>From → To</th>
                    <th>Handled By</th>
                    <th>Note / Serials</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="empty-state">
                        No movements recorded for this location yet.
                      </td>
                    </tr>
                  ) : (
                    movements.map((m) => (
                      <tr key={m.id}>
                        <td className="text-meta" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                          {new Date(m.createdAt).toLocaleString()}
                        </td>
                        <td style={{ fontWeight: 500 }}>
                          {MOVEMENT_LABELS[m.type]}
                          {m.type === 'ADJUSTMENT' && m.adjustmentDirection
                            ? ` (${m.adjustmentDirection === 'IN' ? '+' : '-'})`
                            : ''}
                        </td>
                        <td>
                          {m.itemName}
                          <span className="text-meta" style={{ fontSize: 11, marginLeft: 6 }}>
                            {CATEGORY_LABELS[m.itemCategory]}
                          </span>
                        </td>
                        <td className="td-num" style={{ fontWeight: 600 }}>
                          {m.quantity}
                        </td>
                        <td className="text-secondary" style={{ fontSize: 12 }}>
                          {m.fromLocationName || 'New'} → {m.toLocationName || 'Adjusted'}
                        </td>
                        <td className="text-secondary">{m.handledBy || '—'}</td>
                        <td style={{ fontSize: 12 }}>
                          {m.referenceNote && <div>{m.referenceNote}</div>}
                          {m.serialOrMacs.length > 0 && (
                            <div className="td-mono" style={{ fontSize: 11 }}>
                              {m.serialOrMacs.join(', ')}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <Drawer
            open={editOpen}
            onClose={() => setEditOpen(false)}
            title={`Edit ${location.name}`}
            footer={
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveEdit}
                  disabled={saving}
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </>
            }
          >
            {formError && <div className="alert alert-error">{formError}</div>}
            <form onSubmit={handleSaveEdit}>
              <div className="form-group">
                <label className="form-label">Name</label>
                <input
                  type="text"
                  className="form-input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                />
              </div>

              {location.type === 'CAMP' && (
                <div className="form-group">
                  <label className="form-label">Status</label>
                  <select
                    className="form-select"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
              )}

              <div className="form-group">
                <label className="form-label">Notes</label>
                <textarea
                  className="form-textarea"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                />
              </div>
            </form>
          </Drawer>
        </>
      ) : null}
    </AppShell>
  );
}
