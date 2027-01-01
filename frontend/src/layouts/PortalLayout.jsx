import React, { useEffect } from 'react';
import { ExternalLink, LogOut } from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext.jsx';
import { useNotice } from '../context/NoticeContext.jsx';
import { usePortalLang } from '../context/PortalLangContext.jsx';
import NotificationBell from '../features/storefront/components/NotificationBell.jsx';
import { BrandMark } from '../components/BrandLogo.jsx';
import { portals, portalText } from './portals.js';

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function PortalLayout({ role }) {
  const { user, logout } = useAuth();
  const showToast = useNotice();
  const { lang, setLang, t } = usePortalLang();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const portal = portals[role];
  const portalTitle = portalText(portal.title, lang);
  const markTheme = role === 'seller' ? 'light' : 'dark';
  const profilePath = `${portal.home}/profile`;
  const onProfile = pathname === profilePath;
  const activeNav = portal.links.find((link) => pathname === link.to ||
    (link.to !== portal.home && pathname.startsWith(`${link.to}/`)));
  const activeLabel = onProfile
    ? t('Hồ sơ tài khoản', 'Account Profile')
    : activeNav ? portalText(activeNav.label, lang) : portalTitle;

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = `${activeLabel} · VietBridge Export`;
  }, [activeLabel, lang]);

  const signOut = async () => {
    try {
      await logout();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className={`portal-shell portal-${role}`}>
      <a className="sr-only focus:not-sr-only" href="#portal-content">{t('Đến nội dung chính', 'Skip to main content')}</a>
      <aside className="portal-chrome">
        <div className="portal-chrome-top">
          <NavLink to={portal.home} end className="portal-brand">
            <BrandMark size={34} theme={markTheme} />
            <span><strong>VietBridge</strong><small>{portalTitle}</small></span>
          </NavLink>
          <button type="button" onClick={signOut} className="portal-signout portal-signout-mobile" aria-label={t('Đăng xuất', 'Sign out')}>
            <LogOut size={15} aria-hidden="true" />
          </button>
        </div>
        <nav aria-label={portalTitle} className="portal-nav-mobile">
          <select
            aria-label={t(`Điều hướng ${portalTitle.toLowerCase()}`, `${portalTitle} navigation`)}
            value={activeNav?.to || portal.home}
            onChange={(event) => navigate(event.target.value)}
          >
            {portal.links.map(({ to, label }) => <option key={to} value={to}>{portalText(label, lang)}</option>)}
          </select>
        </nav>
        <nav aria-label={portalTitle} className="portal-nav">
          {portal.links.map(({ to, label, icon: NavIcon }) => (
            <NavLink key={to} to={to} end={to === portal.home} className="portal-nav-link">
              <NavIcon size={17} strokeWidth={1.6} aria-hidden="true" className="shrink-0 opacity-85" />
              <span>{portalText(label, lang)}</span>
            </NavLink>
          ))}
        </nav>
        {role === 'seller' && (user?._id || user?.id) && (
          <div className="mt-auto hidden pt-4 border-t border-[var(--chrome-border)] lg:block">
            <Link
              to={`/${lang}/workshops/${user._id || user.id}`}
              className="portal-nav-link text-xs text-[var(--chrome-muted)] hover:text-[var(--chrome-text)]"
            >
              <ExternalLink size={15} strokeWidth={1.6} aria-hidden="true" />
              <span>{t('Xem trước gian hàng', 'Preview storefront')}</span>
            </Link>
          </div>
        )}
      </aside>
      <div className="portal-workarea">
        <header className="portal-account">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900 lg:hidden">{user.shopName || user.name}</p>
            <p className="hidden truncate text-sm font-semibold text-slate-900 lg:block">{activeLabel}</p>
            <p className="hidden truncate text-xs text-slate-500 lg:block">{portalTitle}</p>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div
              role="group"
              aria-label={t('Chọn ngôn ngữ', 'Language')}
              className="inline-flex shrink-0 items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold"
            >
              {['vi', 'en'].map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  aria-pressed={lang === code}
                  className={`rounded-md px-2 py-1 uppercase transition ${
                    lang === code
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
            <NotificationBell lang={lang} />
            <Link
              to={profilePath}
              title={t('Hồ sơ & Đổi mật khẩu', 'Profile & Password')}
              aria-current={onProfile ? 'page' : undefined}
              className={`inline-flex min-w-0 items-center gap-2 rounded-xl border px-2 py-1 transition ${
                onProfile
                  ? 'border-[var(--portal-accent)] bg-slate-100'
                  : 'border-transparent hover:border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--portal-accent)] text-xs font-semibold text-white">
                {getInitials(user.name)}
              </span>
              <div className="min-w-0 text-left hidden lg:block">
                <p className="truncate text-sm font-medium text-slate-900 leading-tight">{user.name}</p>
                <p className="truncate text-xs text-slate-500 leading-tight">{user.shopName || user.email}</p>
              </div>
            </Link>
            <button type="button" onClick={signOut} className="portal-signout portal-signout-desktop">
              <LogOut size={15} strokeWidth={1.6} aria-hidden="true" /> {t('Đăng xuất', 'Sign out')}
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
