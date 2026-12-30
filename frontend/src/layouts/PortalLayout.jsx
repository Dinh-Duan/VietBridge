import React from 'react';
import { LogOut } from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { useNotice } from '../context/NoticeContext.jsx';
import NotificationBell from '../features/storefront/components/NotificationBell.jsx';
import { BrandMark } from '../components/BrandLogo.jsx';
import { portals } from './portals.js';

export default function PortalLayout({ role }) {
  const { user, logout } = useAuth();
  const showToast = useNotice();
  const portal = portals[role];
  const markTheme = role === 'seller' ? 'light' : 'dark';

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
      <div className="portal-chrome">
        <NavLink to={portal.home} end className="portal-brand">
          <BrandMark size={36} theme={markTheme} />
          <span><strong>VietBridge</strong><small>{portal.title}</small></span>
        </NavLink>
        <nav aria-label={portal.title} className="portal-nav">
          {portal.links.map(({ to, label, icon: NavIcon }) => (
            <NavLink key={to} to={to} end={to === portal.home} className="portal-nav-link">
              <NavIcon size={17} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>
      <div className="portal-workarea">
        <header className="portal-account">
          <NotificationBell lang="vi" />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{user.name}</p>
            <p className="truncate text-xs opacity-75">{user.shopName || user.email}</p>
          </div>
          <button type="button" onClick={signOut} className="portal-signout">
            <LogOut size={16} aria-hidden="true" /> Đăng xuất
          </button>
        </header>
        <main id="portal-content" className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
