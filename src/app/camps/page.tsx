'use client';

import { Plus, Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import AppShell from '@/components/AppShell';
import Drawer from '@/components/Drawer';
import { useToast } from '@/components/ToastProvider';
import type { LocationDTO } from '@/lib/types';

export default function CampsPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [locations, setLocations] = useState<LocationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<'ALL' | 'CAMP' | 'CORE'>('ALL');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadLocations = useCallback(async () => {
    try {
      const res = await fetch('/api/locations');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load camps.');
      setLocations(data.locations || []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load camps.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLocations();
  }, [loadLocations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return locations.filter((loc) => {
      if (tab === 'CAMP' && loc.type !== 'CAMP') return false;
      if (tab === 'CORE' && loc.type === 'CAMP') return false;
      if (q && !loc.name.toLowerCase().includes(q) && !loc.notes.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [locations, search, tab]);

  const campCount = locations.filter((l) => l.type === 'CAMP').length;

  const handleCreateCamp = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (name.trim().length < 2) return setFormError('Camp name must be at least 2 characters.');
    setSaving(true);
    try {
      const res = await fetch('/api/locations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), type: 'CAMP', notes: notes.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFormError(data.error || 'Could not create camp.');
        return;
      }
      showToast(`Camp "${data.location.name}" added`);
      setDrawerOpen(false);
      setName('');
      setNotes('');
      await loadLocations();
    } catch {
      setFormError('Network error.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title="Camps" onDataChanged={loadLocations}>
      <div className="page-topbar">
        <div className="page-topbar-left">
          <h2 className="page-title">Camps &amp; Locations</h2>
          <span className="page-topbar-count">({campCount} camps)</span>
        </div>

        <div className="page-topbar-right">
          <div className="search-input-wrap">
            <Search size={14} />
            <input
              type="text"
              placeholder="Search camps..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setFormError('');
              setDrawerOpen(true);
            }}
          >
            <Plus size={14} />
            Add Camp
          </button>
        </div>
      </div>

      <div className="filter-bar" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 6 }}>
          {(
            [
              ['ALL', 'All Locations'],
              ['CAMP', 'Camps Only'],
              ['CORE', 'Warehouse & Faulty'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn btn-sm ${tab === key ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-meta" style={{ fontSize: 12 }}>
          Click any row to view its equipment &amp; history
        </span>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Location</th>
                <th>Type</th>
                <th style={{ textAlign: 'right' }}>MikroTik</th>
                <th style={{ textAlign: 'right' }}>AP</th>
                <th style={{ textAlign: 'right' }}>Switch</th>
                <th style={{ textAlign: 'right' }}>Other</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="empty-state">
                    Loading camps...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-state">
                    No matching camps found. You can also auto-create a camp directly inside + Move Stock.
                  </td>
                </tr>
              ) : (
                filtered.map((loc) => (
                  <tr
                    key={loc.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => router.push(`/camps/${loc.id}`)}
                  >
                    <td>
                      <div style={{ fontWeight: 600 }}>{loc.name}</div>
                      {loc.notes && (
                        <div className="text-meta" style={{ fontSize: 11 }}>
                          {loc.notes}
                        </div>
                      )}
                    </td>
                    <td className="text-secondary" style={{ fontSize: 12 }}>
                      {loc.type === 'WAREHOUSE'
                        ? 'Warehouse'
                        : loc.type === 'FAULTY'
                          ? 'Faulty'
                          : 'Camp'}
                    </td>
                    <td className="td-num">{loc.counts?.MIKROTIK ?? 0}</td>
                    <td className="td-num">{loc.counts?.AP ?? 0}</td>
                    <td className="td-num">{loc.counts?.SWITCH ?? 0}</td>
                    <td className="td-num">{loc.counts?.OTHER ?? 0}</td>
                    <td className="td-num" style={{ fontWeight: 600 }}>
                      {loc.counts?.total ?? 0}
                    </td>
                    <td>
                      <span
                        className={loc.status === 'ACTIVE' ? 'text-success' : 'text-meta'}
                        style={{ fontSize: 12, fontWeight: 500 }}
                      >
                        {loc.status === 'ACTIVE' ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Add Camp"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setDrawerOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleCreateCamp}
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Camp'}
            </button>
          </>
        }
      >
        {formError && <div className="alert alert-error">{formError}</div>}
        <form onSubmit={handleCreateCamp}>
          <div className="form-group">
            <label className="form-label">Camp Name</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Camp 12 - Al Quoz"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
            <span className="form-hint">Duplicate names like &ldquo;Camp 12&rdquo; and &ldquo;camp-12&rdquo; are automatically blocked.</span>
          </div>

          <div className="form-group">
            <label className="form-label">Notes (Optional)</label>
            <textarea
              className="form-textarea"
              placeholder="Site contact, block, or remarks"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </form>
      </Drawer>
    </AppShell>
  );
}
