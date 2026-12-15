'use client';

import { Plus, Search } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import AppShell from '@/components/AppShell';
import Drawer from '@/components/Drawer';
import { useToast } from '@/components/ToastProvider';
import { CATEGORY_LABELS, ITEM_CATEGORIES, type ItemCategory, type ItemDTO } from '@/lib/types';

export default function EquipmentPage() {
  const { showToast } = useToast();

  const [items, setItems] = useState<ItemDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'ALL' | ItemCategory>('ALL');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<ItemDTO | null>(null);
  const [category, setCategory] = useState<ItemCategory>('MIKROTIK');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [sku, setSku] = useState('');
  const [minStockAlert, setMinStockAlert] = useState('5');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadItems = useCallback(async () => {
    try {
      const res = await fetch('/api/items');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load equipment.');
      setItems(data.items || []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load equipment.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (catFilter !== 'ALL' && item.category !== catFilter) return false;
      if (
        q &&
        !item.brand.toLowerCase().includes(q) &&
        !item.model.toLowerCase().includes(q) &&
        !(item.sku && item.sku.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });
  }, [items, search, catFilter]);

  const openCreate = () => {
    setEditing(null);
    setCategory('MIKROTIK');
    setBrand('');
    setModel('');
    setSku('');
    setMinStockAlert('5');
    setFormError('');
    setDrawerOpen(true);
  };

  const openEdit = (item: ItemDTO) => {
    setEditing(item);
    setCategory(item.category);
    setBrand(item.brand);
    setModel(item.model);
    setSku(item.sku || '');
    setMinStockAlert(String(item.minStockAlert));
    setFormError('');
    setDrawerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!brand.trim()) return setFormError('Brand is required.');
    if (!model.trim()) return setFormError('Model is required.');

    setSaving(true);
    try {
      const payload = {
        category,
        brand: brand.trim(),
        model: model.trim(),
        sku: sku.trim(),
        minStockAlert: parseInt(minStockAlert, 10) || 0,
      };
      const url = editing ? `/api/items/${editing.id}` : '/api/items';
      const method = editing ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not save equipment.');
        return;
      }
      showToast(editing ? 'Equipment updated' : 'Equipment added');
      setDrawerOpen(false);
      await loadItems();
    } catch {
      setFormError('Network error.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title="Equipment" onDataChanged={loadItems}>
      <div className="page-topbar">
        <div className="page-topbar-left">
          <h2 className="page-title">Equipment Catalog</h2>
          <span className="page-topbar-count">({items.length} models)</span>
        </div>

        <div className="page-topbar-right">
          <div className="search-input-wrap">
            <Search size={14} />
            <input
              type="text"
              placeholder="Search brand, model, SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button type="button" className="btn btn-secondary" onClick={openCreate}>
            <Plus size={14} />
            Add Equipment
          </button>
        </div>
      </div>

      <div className="filter-bar">
        <button
          type="button"
          className={`btn btn-sm ${catFilter === 'ALL' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setCatFilter('ALL')}
        >
          All Types
        </button>
        {ITEM_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            className={`btn btn-sm ${catFilter === cat ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setCatFilter(cat)}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Type</th>
                <th>Brand</th>
                <th>Model</th>
                <th>SKU</th>
                <th style={{ textAlign: 'right' }}>In Warehouse</th>
                <th style={{ textAlign: 'right' }}>In Camps</th>
                <th style={{ textAlign: 'right' }}>Faulty</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="empty-state">
                    Loading equipment...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="empty-state">
                    No equipment found. Click + Add Equipment to add MikroTik, APs, or Switches.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const wh = item.totals?.warehouse ?? 0;
                  const low = wh <= item.minStockAlert;
                  return (
                    <tr key={item.id}>
                      <td className="text-secondary">{CATEGORY_LABELS[item.category]}</td>
                      <td style={{ fontWeight: 500 }}>{item.brand}</td>
                      <td style={{ fontWeight: 600 }}>{item.model}</td>
                      <td className="td-mono">{item.sku || '—'}</td>
                      <td
                        className="td-num"
                        style={{
                          fontWeight: 600,
                          color: low ? (wh === 0 ? 'var(--error)' : 'var(--warning)') : undefined,
                        }}
                        title={`Alert when warehouse drops to ${item.minStockAlert} or less`}
                      >
                        {wh}
                      </td>
                      <td className="td-num">{item.totals?.camps ?? 0}</td>
                      <td
                        className="td-num"
                        style={{ color: (item.totals?.faulty ?? 0) > 0 ? 'var(--error)' : undefined }}
                      >
                        {item.totals?.faulty ?? 0}
                      </td>
                      <td className="td-num" style={{ fontWeight: 600 }}>
                        {item.totals?.total ?? 0}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="action-link"
                          onClick={() => openEdit(item)}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? 'Edit Equipment' : 'Add Equipment'}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Equipment'}
            </button>
          </>
        }
      >
        {formError && <div className="alert alert-error">{formError}</div>}
        <form onSubmit={handleSave}>
          <div className="form-group">
            <label className="form-label">Type</label>
            <select
              className="form-select"
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Brand</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. MikroTik, Ubiquiti, Cisco"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Model</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. RB5009UG+S+IN, UniFi U6+, Catalyst 2960X"
              value={model}
              onChange={(e) => setModel(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">SKU / Part Code (Optional)</label>
            <input
              type="text"
              className="form-input"
              placeholder="Optional code"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label">Low Warehouse Alert</label>
            <input
              type="number"
              min={0}
              className="form-input"
              value={minStockAlert}
              onChange={(e) => setMinStockAlert(e.target.value)}
            />
            <span className="form-hint">
              Show a warning on Dashboard when Central Warehouse has this many or fewer.
            </span>
          </div>
        </form>
      </Drawer>
    </AppShell>
  );
}
