import React, { useEffect } from 'react';
import { ExternalLink, LogOut } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { useNotice } from '../context/NoticeContext.jsx';
import NotificationBell from '../features/storefront/components/NotificationBell.jsx';
import { BrandMark } from '../components/BrandLogo.jsx';
import { portals } from './portals.js';

export default function PortalLayout({ role }) {
  const { user, logout } = useAuth();
  const showToast = useNotice();
  const { pathname } = useLocation();
  const portal = portals[role];
  const markTheme = role === 'seller' ? 'light' : 'dark';
  const activeNav = portal.links.find((l) => (l.to === portal.home ? pathname === l.to : pathname.startsWith(l.to)));

  useEffect(() => {
    document.title = `${activeNav?.label || portal.title} · VietBridge Export`;
  }, [activeNav?.label, portal.title]);

  const signOut = async () => {
    try {
      await logout();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className={`portal-shell portal-${role}`}>
      <a className="sr-only focus:not-sr-only" href="#portal-content">Đến nội dung chính</a>
      <aside className="portal-chrome">
        <div className="portal-chrome-top">
          <NavLink to={portal.home} end className="portal-brand">
            <BrandMark size={34} theme={markTheme} />
            <span><strong>VietBridge</strong><small>{portal.title}</small></span>
          </NavLink>
          <button type="button" onClick={signOut} className="portal-signout portal-signout-mobile" aria-label="Đăng xuất">
            <LogOut size={15} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label={portal.title} className="portal-nav">
          {portal.links.map(({ to, label, icon: NavIcon }) => (
            <NavLink key={to} to={to} end={to === portal.home} className="portal-nav-link">
              <NavIcon size={17} strokeWidth={1.6} aria-hidden="true" className="shrink-0 opacity-85" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        {role === 'seller' && (user?._id || user?.id) && (
          <div className="mt-auto hidden pt-4 border-t border-[var(--chrome-border)] lg:block">
            <Link
              to={`/vi/workshops/${user._id || user.id}`}
              className="portal-nav-link text-xs text-[var(--chrome-muted)] hover:text-[var(--chrome-text)]"
            >
              <ExternalLink size={15} strokeWidth={1.6} aria-hidden="true" />
              <span>Xem trước gian hàng</span>
            </Link>
          </div>
        )}
      </aside>
      <div className="portal-workarea">
        <header className="portal-account">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{activeNav?.label || portal.title}</p>
            <p className="hidden truncate text-xs text-slate-500 sm:block">{portal.title}</p>
          </div>
          <div className="flex items-center gap-3 min-w-0">
            <NotificationBell lang="vi" />
            <div className="min-w-0 text-right hidden sm:block">
              <p className="truncate text-sm font-medium text-slate-900">{user.name}</p>
              <p className="truncate text-xs text-slate-500">{user.shopName || user.email}</p>
            </div>
            <button type="button" onClick={signOut} className="portal-signout portal-signout-desktop">
              <LogOut size={15} strokeWidth={1.6} aria-hidden="true" /> Đăng xuất
            </button>
          </div>
        </header>
        <main id="portal-content" className="min-w-0 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
