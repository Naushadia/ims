'use client';

import { Download, Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import {
  CATEGORY_LABELS,
  ITEM_CATEGORIES,
  MOVEMENT_LABELS,
  MOVEMENT_TYPES,
  type ItemCategory,
  type LocationDTO,
  type MovementDTO,
  type MovementType,
} from '@/lib/types';

export default function HistoryPage() {
  const [movements, setMovements] = useState<MovementDTO[]>([]);
  const [locations, setLocations] = useState<LocationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [locationId, setLocationId] = useState('');
  const [category, setCategory] = useState<'' | ItemCategory>('');
  const [type, setType] = useState<'' | MovementType>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');

  const buildQueryString = useCallback(
    (extra?: Record<string, string>) => {
      const params = new URLSearchParams();
      if (locationId) params.set('locationId', locationId);
      if (category) params.set('category', category);
      if (type) params.set('type', type);
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      if (q.trim()) params.set('q', q.trim());
      if (extra) {
        for (const [k, v] of Object.entries(extra)) params.set(k, v);
      }
      return params.toString();
    },
    [locationId, category, type, from, to, q]
  );

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQueryString();
      const [movRes, locRes] = await Promise.all([
        fetch(`/api/movements${qs ? `?${qs}` : ''}`),
        fetch('/api/locations'),
      ]);
      const movData = await movRes.json();
      const locData = await locRes.json();
      if (!movRes.ok) throw new Error(movData.error || 'Could not load history.');
      setMovements(movData.movements || []);
      setLocations(locData.locations || []);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load history.');
    } finally {
      setLoading(false);
    }
  }, [buildQueryString]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const csvUrl = `/api/movements?${buildQueryString({ format: 'csv' })}`;

  return (
    <AppShell title="History" onDataChanged={loadHistory}>
      <div className="page-topbar">
        <div className="page-topbar-left">
          <h2 className="page-title">Stock History</h2>
          <span className="page-topbar-count">({movements.length} records)</span>
        </div>

        <div className="page-topbar-right">
          <a href={csvUrl} className="btn btn-secondary">
            <Download size={14} />
            Export CSV
          </a>
        </div>
      </div>

      <div className="filter-bar">
        <div className="search-input-wrap">
          <Search size={14} />
          <input
            type="text"
            placeholder="Search equipment, serial, staff..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>

        <select
          className="form-select"
          style={{ width: 180, height: 36 }}
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
        >
          <option value="">All Camps &amp; Locations</option>
          {locations.map((loc) => (
            <option key={loc.id} value={loc.id}>
              {loc.name}
            </option>
          ))}
        </select>

        <select
          className="form-select"
          style={{ width: 140, height: 36 }}
          value={category}
          onChange={(e) => setCategory(e.target.value as '' | ItemCategory)}
        >
          <option value="">All Types</option>
          {ITEM_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>

        <select
          className="form-select"
          style={{ width: 180, height: 36 }}
          value={type}
          onChange={(e) => setType(e.target.value as '' | MovementType)}
        >
          <option value="">All Actions</option>
          {MOVEMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {MOVEMENT_LABELS[t]}
            </option>
          ))}
        </select>

        <input
          type="date"
          className="form-input"
          style={{ width: 145, height: 36 }}
          value={from}
          onChange={(e) => setFrom(e.target.value)}
          title="From date"
        />

        <input
          type="date"
          className="form-input"
          style={{ width: 145, height: 36 }}
          value={to}
          onChange={(e) => setTo(e.target.value)}
          title="To date"
        />

        {(locationId || category || type || from || to || q) && (
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={() => {
              setLocationId('');
              setCategory('');
              setType('');
              setFrom('');
              setTo('');
              setQ('');
            }}
          >
            Clear
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Action</th>
                <th>Equipment</th>
                <th style={{ textAlign: 'right' }}>Qty</th>
                <th>From</th>
                <th>To</th>
                <th>Handled By</th>
                <th>Note / Serials</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="empty-state">
                    Loading history...
                  </td>
                </tr>
              ) : movements.length === 0 ? (
                <tr>
                  <td colSpan={8} className="empty-state">
                    No matching stock history found.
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
                      <div style={{ fontWeight: 500 }}>{m.itemName}</div>
                      <div className="text-meta" style={{ fontSize: 11 }}>
                        {CATEGORY_LABELS[m.itemCategory]}
                      </div>
                    </td>
                    <td className="td-num" style={{ fontWeight: 600 }}>
                      {m.quantity}
                    </td>
                    <td className="text-secondary">{m.fromLocationName || '—'}</td>
                    <td className="text-secondary">{m.toLocationName || '—'}</td>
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
    </AppShell>
  );
}
