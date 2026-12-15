'use client';

import { Box, Building2, History, LayoutDashboard, Menu, Plus } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import type { MovementType } from '@/lib/types';
import QuickMoveModal from './QuickMoveModal';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/camps', label: 'Camps', icon: Building2 },
  { href: '/equipment', label: 'Equipment', icon: Box },
  { href: '/history', label: 'History', icon: History },
];

interface AppShellProps {
  title: string;
  children: React.ReactNode;
  onDataChanged?: () => void;
  defaultMoveType?: MovementType;
  defaultMoveLocationId?: string;
}

export default function AppShell({
  title,
  children,
  onDataChanged,
  defaultMoveType = 'DISPATCH',
  defaultMoveLocationId = '',
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  };

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)} />}

      <aside className={`sidebar${sidebarOpen ? ' mobile-open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-logo">
            <div className="sidebar-logo-mark">
              <Box size={18} />
            </div>
            <div>
              <div className="sidebar-wordmark">IMS</div>
              <div className="sidebar-tagline">Network Hardware</div>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setSidebarOpen(false)}
                className={`sidebar-nav-item${active ? ' active' : ''}`}
              >
                <Icon size={16} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <span className="sidebar-version">camp_ims</span>
          <button type="button" className="sidebar-signout" onClick={handleLogout}>
            Sign out
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="top-header">
          <div className="header-left">
            <button
              type="button"
              className="mobile-hamburger"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <h1 className="header-title">{title}</h1>
          </div>

          <div className="header-actions">
            <button type="button" className="btn btn-primary" onClick={() => setMoveOpen(true)}>
              <Plus size={15} />
              Move Stock
            </button>
          </div>
        </header>

        <main className="page-content">
          <div className="page-inner">{children}</div>
        </main>
      </div>

      <QuickMoveModal
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        onSuccess={onDataChanged}
        defaultType={defaultMoveType}
        defaultLocationId={defaultMoveLocationId}
      />
    </div>
  );
}
