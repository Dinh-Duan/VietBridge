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
  Tag,
  Truck,
  UserRound,
  X
} from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, getFallbackProductImage } from '../../../utils/api.js';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import useRevealActiveLink from '../../../components/useRevealActiveLink.js';
import NotificationBell from './NotificationBell.jsx';

const CATEGORY_LINKS = [
  { key: 'handicrafts', vi: 'Mây tre & Thủ công', en: 'Handicrafts' },
  { key: 'ceramics', vi: 'Gốm sứ mỹ nghệ', en: 'Ceramics' },
  { key: 'coffee_tea', vi: 'Cà phê & Trà', en: 'Coffee & Tea' },
  { key: 'silk_textiles', vi: 'Lụa & Thổ cẩm', en: 'Silk & Textiles' }
];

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
  const activeCategory = pathname === `${prefix}/catalog`
    ? new URLSearchParams(search).get('category') || ''
    : null;
  useRevealActiveLink(navigation, `${pathname}${search}`);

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

  const tabClass = (active) =>
    `relative whitespace-nowrap py-2.5 text-[13.5px] transition-colors border-b-2 ${
      active
        ? 'border-[#234332] font-semibold text-[#1d3026]'
        : 'border-transparent font-medium text-[#526056] hover:text-[#1d3026]'
    }`;

  return (
    <>
      {/* 1. Quiet Utility Bar */}
      <div className="bg-[#1d3528] text-[#dce6da] text-xs">
        <div className="shop-container flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5">
          <div className="flex items-center gap-3">
            <span className="hidden md:inline text-[#b7c9b8]">
              {vi ? 'Thủ công & đặc sản từ làng nghề Việt Nam' : 'Vietnamese crafts & specialties, direct from makers'}
            </span>
            {!user && (
              <>
                <span className="hidden md:inline text-white/25" aria-hidden="true">·</span>
                <Link to={`${prefix}/become-seller`} className="font-medium text-white/90 hover:text-white hover:underline underline-offset-2">
                  {vi ? 'Bán hàng cùng VietBridge' : 'Sell on VietBridge'}
                </Link>
              </>
            )}
          </div>

          <div className="ml-auto flex items-center gap-x-3 gap-y-1">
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
                className="min-w-0 max-w-32 cursor-pointer bg-[#1d3528] py-0.5 font-medium text-white outline-none"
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
              className="cursor-pointer bg-[#1d3528] py-0.5 font-medium text-white outline-none"
            >
              {currencies.map(({ code }) => <option key={code} value={code}>{code}</option>)}
            </select>
            <Link
              to={`/${vi ? 'en' : 'vi'}${pathname.slice(3)}${search}`}
              className="border-l border-white/20 pl-2.5 font-semibold text-white hover:text-[#e5c278]"
              aria-label={vi ? 'Đổi sang tiếng Anh' : 'Switch to Vietnamese'}
            >
              {vi ? 'EN' : 'VI'}
            </Link>
          </div>
        </div>
      </div>

      {/* 2. Sticky Main Header + Category Navigation */}
      <header className="sticky top-0 z-40 border-b border-[#e4e6db] bg-white/95 backdrop-blur-md">
        <div className="shop-container grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 py-3 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-x-6 lg:py-3.5">
          {/* Brand */}
          <Link to={prefix} className="inline-flex w-fit items-center shrink-0" aria-label="VietBridge Export">
            <BrandLogo size={32} stacked />
          </Link>

          {/* Search */}
          <div ref={searchBoxRef} className="relative order-last col-span-2 min-w-0 lg:order-none lg:col-span-1 lg:w-full">
            <form
              onSubmit={submitSearch}
              className="flex h-[42px] min-w-0 items-center rounded-full border border-[#d6ddd1] bg-[#f6f7f2] pl-4 pr-1.5 transition focus-within:border-[#234332] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#234332]/15"
            >
              <Search size={17} strokeWidth={1.75} className="shrink-0 text-[#526056]" aria-hidden="true" />
              <input
                aria-label={vi ? 'Tìm sản phẩm' : 'Search products'}
                value={keyword}
                onFocus={() => setSuggestOpen(true)}
                onChange={(e) => { setKeyword(e.target.value); setSuggestOpen(true); }}
                placeholder={vi ? 'Tìm gốm Bát Tràng, mây tre, cà phê, lụa…' : 'Search ceramics, rattan, coffee, silk…'}
                className="shop-composite-input h-full min-w-0 flex-1 bg-transparent px-2.5 text-sm text-[#1d3026] placeholder:text-[#7a877d] outline-none"
              />
              {keyword && (
                <button
                  type="button"
                  onClick={() => { setKeyword(''); setSuggestions([]); }}
                  aria-label={vi ? 'Xóa từ khóa' : 'Clear search'}
                  className="grid size-7 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X size={14} />
                </button>
              )}
              <button
                type="submit"
                aria-label={vi ? 'Tìm kiếm' : 'Search'}
                className="ml-1 grid size-8 shrink-0 place-items-center rounded-full bg-[#234332] text-white transition hover:bg-[#173123]"
              >
                <ArrowRight size={15} strokeWidth={2} />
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

          {/* Right Action Cluster */}
          <div className="ml-auto flex items-center gap-1 sm:gap-1.5">
            {user && <NotificationBell lang={lang} />}

            {user && (
              <Link
                to={`${prefix}/messages`}
                aria-label={`${vi ? 'Tin nhắn xưởng' : 'Workshop messages'}${unreadMessages > 0 ? ` (${unreadMessages})` : ''}`}
                title={vi ? 'Tin nhắn xưởng' : 'Workshop messages'}
                className="relative grid size-10 place-items-center rounded-lg text-[#1d3026] transition hover:bg-[#edf2ea]"
              >
                <MessageCircle size={19} strokeWidth={1.75} aria-hidden="true" />
                {unreadMessages > 0 && (
                  <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#234332] px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
                    {unreadMessages}
                  </span>
                )}
              </Link>
            )}

            {compareItems.length > 0 && (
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

            <Link
              to={`${prefix}/wishlist`}
              aria-label={`${vi ? 'Yêu thích' : 'Wishlist'} (${wishlistIds.length})`}
              title={vi ? 'Sản phẩm yêu thích' : 'Wishlist'}
              className="relative grid size-10 place-items-center rounded-lg text-[#1d3026] transition hover:bg-[#edf2ea]"
            >
              <Heart size={19} strokeWidth={1.75} aria-hidden="true" />
              {wishlistIds.length > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
                  {wishlistIds.length}
                </span>
              )}
            </Link>

            {/* Cart */}
            <Link
              to={`${prefix}/cart`}
              aria-label={`${t.nav.cart} (${cartCount})`}
              className="inline-flex h-10 items-center gap-2 rounded-full px-2.5 text-sm font-semibold text-[#1d3026] transition hover:bg-[#edf2ea]"
            >
              <ShoppingBag size={19} strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden xl:inline font-medium">{t.nav.cart}</span>
              <span
                className={`flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold tabular-nums ${
                  cartCount > 0 ? 'bg-[#234332] text-white' : 'bg-[#ecefe6] text-[#1d3026]'
                }`}
              >
                {cartCount}
              </span>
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
                  className={`relative inline-flex h-10 items-center gap-2 rounded-full border pl-1.5 pr-2.5 text-sm font-medium text-[#1d3026] transition ${
                    accountOpen
                      ? 'border-[#234332] bg-[#edf2ea]'
                      : 'border-[#dce0d5] bg-[#f8f9f5] hover:border-[#b9c4b5] hover:bg-[#edf2ea]'
                  }`}
                >
                  <span className="grid size-7 place-items-center rounded-full bg-[#234332] text-[11px] font-semibold text-white">
                    {getInitials(user.name)}
                  </span>
                  <span className="hidden max-w-24 truncate sm:inline">{getShortName(user.name)}</span>
                  <ChevronDown size={14} strokeWidth={2} className={`text-[#526056] transition-transform ${accountOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>

                {accountOpen && (
                  <div
                    ref={accountPanel}
                    id={accountId}
                    role="menu"
                    className="absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-2xl border border-[#e3e4d9] bg-white p-1.5 shadow-xl"
                  >
                    <div className="border-b border-[#eceee4] px-3 py-2.5">
                      <div className="truncate text-sm font-semibold text-[#1d3026]">{user.name}</div>
                      <div className="truncate text-xs text-slate-500">{user.email}</div>
                    </div>

                    <div className="py-1">
                      <Link to={`${prefix}/orders`} role="menuitem" className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-[#1d3026] hover:bg-[#f2f5ee]">
                        <Package size={16} strokeWidth={1.75} className="text-[#526056]" aria-hidden="true" />
                        <span>{t.nav.orders}</span>
                      </Link>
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
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#dce0d5] px-3.5 text-sm font-medium text-[#1d3026] transition hover:border-[#234332] hover:bg-[#edf2ea]"
              >
                <UserRound size={17} strokeWidth={1.75} aria-hidden="true" />
                <span>{t.nav.login}</span>
              </Link>
            )}
          </div>
        </div>

        {/* 3. Balanced Shopping & Category Navigation */}
        <nav
          ref={navigation}
          aria-label={vi ? 'Danh mục mua sắm' : 'Shop navigation'}
          className="overflow-x-auto border-t border-[#eef0e7] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div className="shop-container flex items-center justify-between gap-6">
            <div className="flex items-center gap-5 sm:gap-6">
              <Link to={`${prefix}/catalog`} className={tabClass(activeCategory === '')}>
                {vi ? 'Tất cả sản phẩm' : 'All products'}
              </Link>
              {CATEGORY_LINKS.map((cat) => (
                <Link
                  key={cat.key}
                  to={`${prefix}/catalog?category=${cat.key}`}
                  className={tabClass(activeCategory === cat.key)}
                >
                  {vi ? cat.vi : cat.en}
                </Link>
              ))}
              <span className="h-3.5 w-px shrink-0 bg-[#d9ddd2]" aria-hidden="true" />
              <NavLink to={`${prefix}/workshops`} className={({ isActive }) => tabClass(isActive)}>
                {vi ? 'Xưởng & Làng nghề' : 'Workshops'}
              </NavLink>
            </div>

            <div className="flex shrink-0 items-center gap-5">
              <NavLink
                to={`${prefix}/vouchers`}
                className={({ isActive }) => `inline-flex items-center gap-1.5 ${tabClass(isActive)}`}
              >
                <Tag size={14} strokeWidth={1.75} className="text-[#A36C12]" aria-hidden="true" />
                <span>{vi ? 'Kho ưu đãi' : 'Vouchers'}</span>
              </NavLink>
              <NavLink
                to={`${prefix}/track`}
                className={({ isActive }) => `inline-flex items-center gap-1.5 ${tabClass(isActive)}`}
              >
                <Truck size={14} strokeWidth={1.75} className="text-[#526056]" aria-hidden="true" />
                <span>{vi ? 'Tra cứu đơn' : 'Track order'}</span>
              </NavLink>
            </div>
          </div>
        </nav>
      </header>
    </>
  );
}
