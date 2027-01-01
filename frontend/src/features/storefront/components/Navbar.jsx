import React, { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Globe2,
  Heart,
  LogOut,
  MessageCircle,
  Package,
  Scale,
  Search,
  ShieldCheck,
  ShoppingBag,
  UserRound,
  X
} from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, getFallbackProductImage } from '../../../utils/api.js';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import useRevealActiveLink from '../../../components/useRevealActiveLink.js';
import NotificationBell from './NotificationBell.jsx';

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getShortName(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '';
  return parts[parts.length - 1];
}

export default function Navbar() {
  const {
    user,
    logout,
    lang,
    t,
    country,
    setCountry,
    countries,
    currency,
    setCurrency,
    fx,
    formatPrice,
    cartCount,
    wishlistIds,
    compareItems,
    showToast
  } = useStorefront();
  const { pathname, search } = useLocation();
  const [keyword, setKeyword] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [accountOpen, setAccountOpen] = useState(false);
  const searchBoxRef = useRef(null);
  const accountButton = useRef(null);
  const accountPanel = useRef(null);
  const navigation = useRef(null);
  const accountId = useId();
  const navigate = useNavigate();
  const prefix = `/${lang}`;
  const vi = lang === 'vi';
  const currencies = fx?.currencies || [{ code: currency }];
  useRevealActiveLink(navigation, pathname);

  useEffect(() => {
    const q = keyword.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      apiRequest(`/api/products/suggest?q=${encodeURIComponent(q)}`)
        .then((d) => setSuggestions(d.suggestions || []))
        .catch(() => setSuggestions([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [keyword]);

  useEffect(() => {
    if (!user) {
      setUnreadMessages(0);
      return;
    }
    const fetchUnread = () => {
      apiRequest('/api/messages/unread-count')
        .then((d) => setUnreadMessages(d.unreadCount || 0))
        .catch(() => {});
    };
    fetchUnread();
    window.addEventListener('vb:messages-read', fetchUnread);
    return () => window.removeEventListener('vb:messages-read', fetchUnread);
  }, [user, pathname]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target)) {
        setSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    setAccountOpen(false);
  }, [pathname, search]);

  useEffect(() => {
    if (!accountOpen) return;
    const outside = (event) => {
      if (!accountButton.current?.contains(event.target) && !accountPanel.current?.contains(event.target)) {
        setAccountOpen(false);
      }
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        setAccountOpen(false);
        accountButton.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [accountOpen]);

  const submitSearch = (event) => {
    event.preventDefault();
    const term = keyword.trim();
    setSuggestOpen(false);
    navigate(`${prefix}/catalog${term ? '?' + new URLSearchParams({ search: term }) : ''}`);
    setKeyword('');
  };

  const navLinks = [
    { to: `${prefix}/catalog`, label: vi ? 'Sản phẩm' : 'Products' },
    { to: `${prefix}/workshops`, label: vi ? 'Làng nghề' : 'Workshops' },
    { to: `${prefix}/vouchers`, label: vi ? 'Ưu đãi' : 'Vouchers' },
    { to: `${prefix}/track`, label: vi ? 'Tra cứu đơn' : 'Track order' }
  ];

  const navLinkClass = (active) =>
    `relative whitespace-nowrap py-3 text-sm transition-colors ${
      active
        ? 'font-semibold text-[#1d3026] after:absolute after:inset-x-0 after:bottom-1 after:h-0.5 after:rounded-full after:bg-[#234332]'
        : 'font-medium text-[#526056] hover:text-[#1d3026]'
    }`;

  const mobileTabClass = (active) =>
    `inline-flex min-h-10 items-center whitespace-nowrap border-b-2 text-[13px] transition-colors focus-visible:-outline-offset-2 ${
      active
        ? 'border-[#234332] font-semibold text-[#1d3026]'
        : 'border-transparent font-medium text-[#526056] hover:text-[#1d3026]'
    }`;

  return (
    <>
      <div className="bg-[#1d3528] text-[#dce6da] text-xs">
        <div className="shop-container flex min-h-8 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1 sm:gap-x-4">
          <div className="flex items-center gap-3">
            <span className="hidden md:inline text-[#b7c9b8]">
              {vi ? 'Thủ công & đặc sản từ làng nghề Việt Nam' : 'Vietnamese crafts & specialties, direct from makers'}
            </span>
            {!user && (
              <>
                <span className="hidden md:inline text-white/25" aria-hidden="true">·</span>
                <Link to={`${prefix}/become-seller`} className="font-medium text-white/90 hover:text-white hover:underline underline-offset-2">
                  <span className="sm:hidden">{vi ? 'Bán hàng' : 'Sell'}</span>
                  <span className="hidden sm:inline">{vi ? 'Bán hàng cùng VietBridge' : 'Sell on VietBridge'}</span>
                </Link>
              </>
            )}
          </div>

          <div className="ml-auto flex items-center gap-x-2 gap-y-1 sm:gap-x-3">
            <Link to={`${prefix}/protection`} className="hidden sm:inline-flex items-center gap-1 text-[#dce6da] hover:text-white">
              <ShieldCheck size={13} strokeWidth={1.75} aria-hidden="true" />
              <span>{vi ? 'Bảo vệ người mua' : 'Buyer protection'}</span>
            </Link>
            <span className="hidden sm:inline h-3 w-px bg-white/20" aria-hidden="true" />
            <label className="inline-flex min-w-0 items-center gap-1 text-white/95">
              <Globe2 size={13} strokeWidth={1.75} className="shrink-0 text-[#b7c9b8]" aria-hidden="true" />
              <span className="sr-only">{t.common.shipTo}</span>
              <select
                aria-label={t.common.shipTo}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="min-w-0 max-w-24 cursor-pointer bg-[#1d3528] py-0.5 font-medium text-white sm:max-w-32"
              >
                {countries.length === 0 && <option value={country}>{country}</option>}
                {countries.map((market) => (
                  <option key={market.code} value={market.code}>{market.name[lang]}</option>
                ))}
              </select>
            </label>
            <select
              aria-label={vi ? 'Đơn vị tiền tệ' : 'Currency'}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="cursor-pointer bg-[#1d3528] py-0.5 font-medium text-white"
            >
              {currencies.map(({ code }) => <option key={code} value={code}>{code}</option>)}
            </select>
            <Link
              to={`/${vi ? 'en' : 'vi'}${pathname.slice(3)}${search}`}
              className="border-l border-white/20 pl-2.5 font-semibold text-white hover:text-[#e5c278]"
              title={vi ? 'Đổi sang tiếng Anh' : 'Switch to Vietnamese'}
              aria-label={vi ? 'EN — Đổi sang tiếng Anh' : 'VI — Switch to Vietnamese'}
            >
              {vi ? 'EN' : 'VI'}
            </Link>
          </div>
        </div>
      </div>

      <header className="sticky top-0 z-40 border-b border-[#e4e6db] bg-white">
        <div className="shop-container grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:gap-x-4 lg:grid-cols-[auto_auto_minmax(0,1fr)_auto] lg:gap-x-5 lg:py-3 xl:gap-x-7">
          <Link to={prefix} className="inline-flex w-fit items-center shrink-0" title={vi ? 'VietBridge Export — Trang chủ' : 'VietBridge Export — Home'}>
            <BrandLogo size={30} stacked />
          </Link>

          <nav aria-label={vi ? 'Điều hướng chính' : 'Primary navigation'} className="hidden items-center gap-4 lg:flex xl:gap-6">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => navLinkClass(isActive)}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div ref={searchBoxRef} className="relative order-last col-span-2 min-w-0 sm:order-none sm:col-span-1">
            <form
              role="search"
              onSubmit={submitSearch}
              className="flex h-11 min-w-0 items-center gap-1 rounded-xl border border-[#d6ddd1] bg-[#f5f7f2] pl-3.5 pr-1 transition focus-within:border-[#234332] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#234332]/15"
            >
              <input
                aria-label={vi ? 'Tìm sản phẩm' : 'Search products'}
                value={keyword}
                onFocus={() => setSuggestOpen(true)}
                onChange={(e) => { setKeyword(e.target.value); setSuggestOpen(true); }}
                placeholder={vi ? 'Tìm sản phẩm…' : 'Search products…'}
                className="shop-composite-input h-full min-w-0 flex-1 bg-transparent text-sm text-[#1d3026] placeholder:text-[#627166] outline-none"
              />
              {keyword && (
                <button
                  type="button"
                  onClick={() => { setKeyword(''); setSuggestions([]); }}
                  aria-label={vi ? 'Xóa từ khóa' : 'Clear search'}
                  className="grid size-6 shrink-0 place-items-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X size={13} />
                </button>
              )}
              <button
                type="submit"
                aria-label={vi ? 'Tìm kiếm' : 'Search'}
                className="grid h-9 w-10 shrink-0 place-items-center rounded-lg bg-[#234332] text-white transition hover:bg-[#173123]"
              >
                <Search size={17} strokeWidth={2} aria-hidden="true" />
              </button>
            </form>

            {suggestOpen && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 z-50 mt-2 overflow-hidden rounded-2xl border border-[#e3e4d9] bg-white shadow-xl">
                {suggestions.map((s) => {
                  const fallback = getFallbackProductImage(s.category);
                  return (
                    <Link
                      key={s._id}
                      to={`${prefix}/products/${s.slug}`}
                      onClick={() => { setSuggestOpen(false); setKeyword(''); }}
                      className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-[#f5f7f2] border-b last:border-b-0 border-slate-100"
                    >
                      <img
                        src={s.images?.[0] || fallback}
                        onError={(e) => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }}
                        alt=""
                        className="h-10 w-10 rounded-lg object-cover bg-[#ebe9df] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-slate-900">{s.name[lang]}</div>
                        <div className="text-[11px] text-slate-500">{s.originProvince}</div>
                      </div>
                      <strong className="text-xs font-semibold tabular-nums text-[#234332] shrink-0">{formatPrice(s.priceUSD)}</strong>
                    </Link>
                  );
                })}
                {keyword.trim() && (
                  <button
                    type="button"
                    onClick={submitSearch}
                    className="flex w-full items-center justify-between bg-[#f7f8f4] px-3.5 py-2 text-xs font-semibold text-[#234332] hover:bg-[#edf2ea]"
                  >
                    <span>{vi ? `Xem tất cả kết quả cho “${keyword.trim()}”` : `View all results for “${keyword.trim()}”`}</span>
                    <ArrowRight size={13} />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-self-end gap-1 sm:gap-1.5">
            {user && <NotificationBell lang={lang} />}

            {/* Guest-only Compare shortcut (logged-in users access Compare in Avatar menu) */}
            {!user && compareItems.length > 0 && (
              <Link
                to={`${prefix}/compare`}
                aria-label={`${vi ? 'So sánh' : 'Compare'} (${compareItems.length})`}
                title={vi ? 'So sánh sản phẩm' : 'Compare products'}
                className="relative grid size-10 place-items-center rounded-lg text-[#1d3026] transition hover:bg-[#edf2ea]"
              >
                <Scale size={19} strokeWidth={1.75} aria-hidden="true" />
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#234332] px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
                  {compareItems.length}
                </span>
              </Link>
            )}

            {/* Compact Icon-Only Cart */}
            <Link
              to={`${prefix}/cart`}
              aria-label={`${t.nav.cart} (${cartCount})`}
              title={t.nav.cart}
              className="relative grid size-10 place-items-center rounded-lg text-[#1d3026] transition hover:bg-[#edf2ea]"
            >
              <ShoppingBag size={19} strokeWidth={1.75} aria-hidden="true" />
              {cartCount > 0 && (
                <span aria-hidden="true" className="absolute right-0.5 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#234332] px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
                  {cartCount > 99 ? '99+' : cartCount}
                </span>
              )}
            </Link>

            <span className="mx-0.5 hidden h-5 w-px bg-[#e3e4d9] sm:inline-block" aria-hidden="true" />

            {/* Account Menu / Sign In */}
            {user ? (
              <div className="relative">
                <button
                  type="button"
                  ref={accountButton}
                  aria-label={vi ? 'Tài khoản của tôi' : 'My account'}
                  aria-expanded={accountOpen}
                  aria-controls={accountId}
                  onClick={() => setAccountOpen((open) => !open)}
                  className={`relative inline-flex size-10 items-center justify-center gap-2 rounded-xl border text-sm font-medium text-[#1d3026] transition sm:w-auto sm:pl-1.5 sm:pr-2.5 ${
                    accountOpen
                      ? 'border-[#234332] bg-[#edf2ea]'
                      : 'border-[#dce0d5] bg-[#f8f9f5] hover:border-[#b9c4b5] hover:bg-[#edf2ea]'
                  }`}
                >
                  <span className="relative grid size-7 place-items-center rounded-full bg-[#234332] text-[11px] font-semibold text-white">
                    {getInitials(user.name)}
                    {unreadMessages > 0 && (
                      <span
                        className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-rose-500 ring-2 ring-white"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span className="hidden max-w-24 truncate sm:inline">{getShortName(user.name)}</span>
                  <ChevronDown size={14} strokeWidth={2} className={`hidden text-[#526056] transition-transform sm:block ${accountOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>

                {accountOpen && (
                  <div
                    ref={accountPanel}
                    id={accountId}
                    role="menu"
                    className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl border border-[#e3e4d9] bg-white p-1.5 shadow-xl"
                  >
                    <div className="border-b border-[#eceee4] px-3 py-2.5">
                      <div className="truncate text-sm font-semibold text-[#1d3026]">{user.name}</div>
                      <div className="truncate text-xs text-slate-500">{user.email}</div>
                    </div>

                    <div className="py-1">
                      <Link to={`${prefix}/orders`} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#1d3026] hover:bg-[#f2f5ee]">
                        <Package size={16} strokeWidth={1.75} className="text-[#526056]" aria-hidden="true" />
                        <span className="flex-1">{t.nav.orders}</span>
                      </Link>
                      <Link to={`${prefix}/messages`} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#1d3026] hover:bg-[#f2f5ee]">
                        <MessageCircle size={16} strokeWidth={1.75} className="text-[#526056]" aria-hidden="true" />
                        <span className="flex-1">{vi ? 'Tin nhắn xưởng' : 'Workshop messages'}</span>
                        {unreadMessages > 0 && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#234332] px-1.5 text-[11px] font-semibold text-white tabular-nums">
                            {unreadMessages}
                          </span>
                        )}
                      </Link>
                      <Link to={`${prefix}/wishlist`} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#1d3026] hover:bg-[#f2f5ee]">
                        <Heart size={16} strokeWidth={1.75} className="text-[#526056]" aria-hidden="true" />
                        <span className="flex-1">{vi ? 'Yêu thích' : 'Wishlist'}</span>
                        {wishlistIds.length > 0 && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ecefe6] px-1.5 text-[11px] font-semibold text-[#1d3026] tabular-nums">
                            {wishlistIds.length}
                          </span>
                        )}
                      </Link>
                      <Link to={`${prefix}/compare`} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#1d3026] hover:bg-[#f2f5ee]">
                        <Scale size={16} strokeWidth={1.75} className="text-[#526056]" aria-hidden="true" />
                        <span className="flex-1">{vi ? 'So sánh sản phẩm' : 'Compare products'}</span>
                        {compareItems.length > 0 && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#ecefe6] px-1.5 text-[11px] font-semibold text-[#1d3026] tabular-nums">
                            {compareItems.length}
                          </span>
                        )}
                      </Link>
                    </div>

                    <div className="border-t border-[#eceee4] py-1">
                      <Link to={`${prefix}/profile`} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#1d3026] hover:bg-[#f2f5ee]">
                        <UserRound size={16} strokeWidth={1.75} className="text-[#526056]" aria-hidden="true" />
                        <span>{vi ? 'Hồ sơ & Sổ địa chỉ' : 'Profile & addresses'}</span>
                      </Link>
                    </div>

                    <div className="border-t border-[#eceee4] pt-1">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setAccountOpen(false);
                          logout().catch((err) => showToast(err.message, 'error'));
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50"
                      >
                        <LogOut size={16} strokeWidth={1.75} aria-hidden="true" />
                        <span>{t.nav.logout}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <Link
                to={`${prefix}/auth`}
                aria-label={t.nav.login}
                className="inline-flex size-10 items-center justify-center gap-1.5 rounded-xl border border-[#dce0d5] text-sm font-medium text-[#1d3026] transition hover:border-[#234332] hover:bg-[#edf2ea] sm:w-auto sm:px-3.5"
              >
                <UserRound size={17} strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden sm:inline">{t.nav.login}</span>
              </Link>
            )}
          </div>
        </div>

        <nav
          ref={navigation}
          aria-label={vi ? 'Điều hướng chính' : 'Primary navigation'}
          className="overflow-x-auto border-t border-[#eef0e7] lg:hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="shop-container flex items-center justify-between gap-3 sm:justify-start sm:gap-7">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => mobileTabClass(isActive)}
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>
      </header>
    </>
  );
}
