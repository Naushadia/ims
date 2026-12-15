'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import AppShell from '@/components/AppShell';
import {
  CATEGORY_LABELS,
  MOVEMENT_LABELS,
  type CategoryCounts,
  type ItemCategory,
  type MovementDTO,
} from '@/lib/types';

interface LowStockRow {
  id: string;
  category: ItemCategory;
  brand: string;
  model: string;
  warehouseQty: number;
  minStockAlert: number;
}

interface DashboardData {
  buckets: {
    warehouse: CategoryCounts;
    camps: CategoryCounts;
    faulty: CategoryCounts;
  };
  activeCampsCount: number;
  equipmentCount: number;
  lowStockAlerts: LowStockRow[];
  recentMovements: MovementDTO[];
}

function BucketCard({
  title,
  counts,
  subtitle,
  variant,
}: {
  title: string;
  counts: CategoryCounts;
  subtitle: string;
  variant: 'warehouse' | 'camps' | 'faulty';
}) {
  return (
    <div className={`kpi-card kpi-card-${variant}`}>
      <span className="label-caps" style={variant === 'faulty' ? { color: 'var(--error)' } : undefined}>
        {title}
      </span>
      <div className={`kpi-number${variant === 'faulty' && counts.total > 0 ? ' error' : ''}`}>
        {counts.total}
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{subtitle}</div>

      <div className="kpi-breakdown">
        <div className="kpi-break-item">
          <span className="kpi-break-label">MikroTik</span>
          <span className="kpi-break-val">{counts.MIKROTIK}</span>
        </div>
        <div className="kpi-break-item">
          <span className="kpi-break-label">AP</span>
          <span className="kpi-break-val">{counts.AP}</span>
        </div>
        <div className="kpi-break-item">
          <span className="kpi-break-label">Switch</span>
          <span className="kpi-break-val">{counts.SWITCH}</span>
        </div>
        <div className="kpi-break-item">
          <span className="kpi-break-label">Other</span>
          <span className="kpi-break-val">{counts.OTHER}</span>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Could not load dashboard.');
      setData(json);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  return (
    <AppShell title="Dashboard" onDataChanged={loadDashboard}>
      {error && <div className="alert alert-error">{error}</div>}

      {loading || !data ? (
        <div className="card">
          <div className="empty-state">Loading inventory summary...</div>
        </div>
      ) : (
        <>
          <div className="kpi-grid-3">
            <BucketCard
              title="In Warehouse"
              counts={data.buckets.warehouse}
              subtitle="Ready in Central Warehouse"
              variant="warehouse"
            />
            <BucketCard
              title="In Camps"
              counts={data.buckets.camps}
              subtitle={`Deployed across ${data.activeCampsCount} active camp${data.activeCampsCount === 1 ? '' : 's'}`}
              variant="camps"
            />
            <BucketCard
              title="Faulty"
              counts={data.buckets.faulty}
              subtitle="Units waiting for repair or RMA"
              variant="faulty"
            />
          </div>

          <div className="dashboard-split">
            <div className="card">
              <div className="card-header">
                <span className="card-title" style={{ color: 'var(--error)' }}>
                  Low Warehouse Stock
                </span>
                <Link href="/equipment" className="btn-ghost">
                  Equipment →
                </Link>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Equipment</th>
                      <th>Type</th>
                      <th style={{ textAlign: 'right' }}>In WH</th>
                      <th style={{ textAlign: 'right' }}>Min</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.equipmentCount === 0 ? (
                      <tr>
                        <td colSpan={4} className="empty-state">
                          No equipment added yet. Go to Equipment to add models.
                        </td>
                      </tr>
                    ) : data.lowStockAlerts.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="empty-state text-success">
                          Warehouse stock is healthy for all equipment.
                        </td>
                      </tr>
                    ) : (
                      data.lowStockAlerts.slice(0, 8).map((row) => (
                        <tr key={row.id}>
                          <td style={{ fontWeight: 500 }}>
                            {row.brand} {row.model}
                          </td>
                          <td className="text-secondary">{CATEGORY_LABELS[row.category]}</td>
                          <td
                            className="td-num"
                            style={{
                              color: row.warehouseQty === 0 ? 'var(--error)' : 'var(--warning)',
                              fontWeight: 600,
                            }}
                          >
                            {row.warehouseQty}
                          </td>
                          <td className="td-num text-meta">{row.minStockAlert}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <span className="card-title">Recent History</span>
                <Link href="/history" className="btn-ghost">
                  View all →
                </Link>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Equipment</th>
                      <th style={{ textAlign: 'right' }}>Qty</th>
                      <th>Route</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentMovements.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="empty-state">
                          No stock movements yet. Click + Move Stock above to begin.
                        </td>
                      </tr>
                    ) : (
                      data.recentMovements.map((m) => (
                        <tr key={m.id}>
                          <td style={{ fontWeight: 500 }}>
                            {MOVEMENT_LABELS[m.type]}
                            {m.handledBy && (
                              <div className="text-meta" style={{ fontSize: 11 }}>
                                by {m.handledBy}
                              </div>
                            )}
                          </td>
                          <td>
                            <div>{m.itemName}</div>
                            <div className="text-meta" style={{ fontSize: 11 }}>
                              {new Date(m.createdAt).toLocaleString()}
                            </div>
                          </td>
                          <td className="td-num" style={{ fontWeight: 600 }}>
                            {m.type === 'ADJUSTMENT' && m.adjustmentDirection === 'OUT' ? '-' : ''}
                            {m.quantity}
                          </td>
                          <td className="text-secondary" style={{ fontSize: 12 }}>
                            {m.fromLocationName || 'New'} → {m.toLocationName || 'Adjusted'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}
