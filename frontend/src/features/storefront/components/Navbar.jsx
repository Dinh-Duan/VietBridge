import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, Globe2, Heart, LogOut, MessageCircle, Package, Scale, Search, ShoppingBag, UserRound } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, getFallbackProductImage } from '../../../utils/api.js';
import { BrandLogo } from '../../../components/BrandLogo.jsx';
import useRevealActiveLink from '../../../components/useRevealActiveLink.js';
import NotificationBell from './NotificationBell.jsx';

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

  const navClass = ({ isActive }) =>
    `whitespace-nowrap border-b-2 py-2.5 text-xs sm:text-sm ${isActive ? 'border-brand-700 font-bold text-brand-800' : 'border-transparent hover:text-brand-700'}`;

  return (
    <header className="border-b border-[#e3e4d9] bg-white">
      <div className="bg-[#234332] text-[#edf2e8]">
        <div className="shop-container flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="hidden md:inline">{vi ? 'Từ làng nghề Việt Nam đến nhà bạn' : 'From Vietnamese makers to your door'}</span>
            <Link to="/seller/login?mode=register" className="font-semibold underline-offset-2 hover:underline">
              {vi ? 'Bán hàng cùng VietBridge' : 'Sell on VietBridge'}
            </Link>
            <span className="text-white/40" aria-hidden="true">|</span>
            <Link to="/operator/login?mode=register" className="font-semibold underline-offset-2 hover:underline">
              {vi ? 'Đăng ký vận hành' : 'Join as Operator'}
            </Link>
          </div>
          <div className="ml-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-1">
            <label className="inline-flex min-w-0 items-center gap-1.5">
              <Globe2 size={14} className="shrink-0" aria-hidden="true" />
              <span>{t.common.shipTo}:</span>
              <select aria-label={t.common.shipTo} value={country} onChange={(e) => setCountry(e.target.value)} className="min-w-0 max-w-36 bg-[#234332] py-0.5 font-semibold">
                {countries.length === 0 && <option value={country}>{country}</option>}
                {countries.map((market) => <option key={market.code} value={market.code}>{market.name[lang]}</option>)}
              </select>
            </label>
            <select aria-label={vi ? 'Đơn vị tiền tệ' : 'Currency'} value={currency} onChange={(e) => setCurrency(e.target.value)} className="bg-[#234332] py-0.5 font-semibold">
              {currencies.map(({ code }) => <option key={code} value={code}>{code}</option>)}
            </select>
            <Link
              to={`/${vi ? 'en' : 'vi'}${pathname.slice(3)}${search}`}
              className="border-l border-white/30 pl-3 font-bold"
              aria-label={vi ? 'Đổi sang tiếng Anh' : 'Switch to Vietnamese'}
            >
              {vi ? 'EN' : 'VI'}
            </Link>
          </div>
        </div>
      </div>

      <div className="shop-container relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-2.5 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-4 lg:py-3.5">
        <Link to={prefix} className="inline-flex w-fit items-center" aria-label="VietBridge Export">
          <BrandLogo size={32} stacked />
        </Link>

        <div ref={searchBoxRef} className="relative order-last col-span-2 min-w-0 lg:order-none lg:col-span-1">
          <form
            onSubmit={submitSearch}
            className="flex min-w-0 items-center overflow-hidden rounded-lg border border-[#d9e0d5] bg-[#f7f8f4] transition focus-within:border-brand-700 focus-within:bg-white focus-within:ring-2 focus-within:ring-brand-700/20"
          >
            <Search size={18} className="ml-3 shrink-0 text-brand-700" aria-hidden="true" />
            <input
              aria-label={vi ? 'Tìm sản phẩm' : 'Search products'}
              value={keyword}
              onFocus={() => setSuggestOpen(true)}
              onChange={(e) => { setKeyword(e.target.value); setSuggestOpen(true); }}
              placeholder={vi ? 'Tìm gốm, mây tre, cà phê, mã HS…' : 'Search ceramics, rattan, coffee, HS code…'}
              className="shop-composite-input h-10 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
            />
            <button type="submit" aria-label={vi ? 'Tìm kiếm' : 'Search'} className="p-2.5 text-brand-800 hover:bg-brand-50"><ArrowRight size={17} /></button>
          </form>

          {suggestOpen && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-xl border border-[#e3e4d9] bg-white shadow-xl">
              {suggestions.map((s) => {
                const fallback = getFallbackProductImage(s.category);
                return (
                  <Link
                    key={s._id}
                    to={`${prefix}/products/${s.slug}`}
                    onClick={() => { setSuggestOpen(false); setKeyword(''); }}
                    className="flex items-center gap-3 px-3 py-2 hover:bg-[#f4f7f1] border-b last:border-b-0 border-slate-100"
                  >
                    <img
                      src={s.images?.[0] || fallback}
                      onError={(e) => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }}
                      alt=""
                      className="h-10 w-10 rounded-md object-cover bg-[#ebe9df] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900">{s.name[lang]}</div>
                      <div className="text-[11px] text-slate-500">{s.originProvince}</div>
                    </div>
                    <strong className="text-xs font-bold text-brand-800 shrink-0">{formatPrice(s.priceUSD)}</strong>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex min-w-0 items-center gap-1 text-sm font-semibold lg:gap-2">
          {user && <NotificationBell lang={lang} />}
          <button
            type="button"
            ref={accountButton}
            aria-label={vi ? 'Tài khoản' : 'Account'}
            aria-expanded={accountOpen}
            aria-controls={accountId}
            onClick={() => setAccountOpen((open) => !open)}
            className="inline-grid size-10 shrink-0 place-items-center rounded-lg hover:bg-brand-50 lg:hidden"
          >
            <UserRound size={20} aria-hidden="true" />
          </button>
          <div ref={accountPanel} id={accountId} data-open={accountOpen} className="shop-account-actions">
            {user && (
              <Link to={`${prefix}/messages`} aria-label={vi ? 'Tin nhắn xưởng' : 'Messages'} className="shop-account-action" title={vi ? 'Tin nhắn xưởng' : 'Messages'}>
                <MessageCircle size={19} aria-hidden="true" />
                <span className="lg:hidden">{vi ? 'Tin nhắn xưởng' : 'Messages'}</span>
                {unreadMessages > 0 && (
                  <span className="shop-account-count bg-[#234332]">
                    {unreadMessages}
                  </span>
                )}
              </Link>
            )}
            <Link to={`${prefix}/wishlist`} aria-label={vi ? 'Yêu thích' : 'Wishlist'} className="shop-account-action" title={vi ? 'Yêu thích' : 'Wishlist'}>
              <Heart size={19} aria-hidden="true" />
              <span className="lg:hidden">{vi ? 'Yêu thích' : 'Wishlist'}</span>
              {wishlistIds.length > 0 && (
                <span className="shop-account-count bg-rose-600">
                  {wishlistIds.length}
                </span>
              )}
            </Link>
            {compareItems.length > 0 && (
              <Link to={`${prefix}/compare`} aria-label={vi ? 'So sánh' : 'Compare'} className="shop-account-action" title={vi ? 'So sánh' : 'Compare'}>
                <Scale size={19} aria-hidden="true" />
                <span className="lg:hidden">{vi ? 'So sánh' : 'Compare'}</span>
                <span className="shop-account-count bg-[#234332]">
                  {compareItems.length}
                </span>
              </Link>
            )}
            {user ? (
              <>
                <Link to={`${prefix}/orders`} aria-label={t.nav.orders} className="shop-account-action" title={t.nav.orders}>
                  <Package size={18} strokeWidth={1.6} aria-hidden="true" /><span className="lg:hidden xl:inline">{t.nav.orders}</span>
                </Link>
                <Link to={`${prefix}/profile`} aria-label={vi ? 'Hồ sơ' : 'Profile'} className="shop-account-action" title={vi ? 'Hồ sơ' : 'Profile'}>
                  <UserRound size={18} strokeWidth={1.6} aria-hidden="true" /><span className="lg:hidden xl:inline">{vi ? 'Hồ sơ' : 'Profile'}</span>
                </Link>
                <button type="button" aria-label={t.nav.logout} onClick={() => logout().catch((err) => showToast(err.message, 'error'))} className="shop-account-action">
                  <LogOut size={18} strokeWidth={1.6} aria-hidden="true" /><span className="lg:hidden">{t.nav.logout}</span>
                </button>
              </>
            ) : (
              <Link to={`${prefix}/auth`} aria-label={t.nav.login} className="shop-account-action">
                <UserRound size={18} strokeWidth={1.6} aria-hidden="true" /><span>{t.nav.login}</span>
              </Link>
            )}
          </div>
          <Link to={`${prefix}/cart`} aria-label={`${t.nav.cart} (${cartCount})`} className="flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-1.5 hover:bg-brand-50">
            <ShoppingBag size={19} aria-hidden="true" />
            <span className="rounded-full bg-[#e9efe5] px-1.5 py-0.5 text-xs tabular-nums">{cartCount}</span>
          </Link>
        </div>
      </div>

      <nav ref={navigation} aria-label={vi ? 'Điều hướng cửa hàng' : 'Shop navigation'} className="overflow-x-auto border-t border-[#e9ede4] [scrollbar-width:thin]">
        <div className="shop-container flex gap-4 sm:gap-6 pr-4">
          <NavLink to={prefix} end className={navClass}>{t.nav.home}</NavLink>
          <NavLink to={`${prefix}/catalog`} end className={navClass}>{vi ? 'Tất cả sản phẩm' : 'All products'}</NavLink>
          <NavLink to={`${prefix}/workshops`} className={navClass}>{vi ? 'Xưởng & Làng nghề' : 'Workshops'}</NavLink>
          <NavLink to={`${prefix}/vouchers`} className={navClass}>{vi ? 'Kho ưu đãi' : 'Vouchers'}</NavLink>
          <NavLink to={`${prefix}/track`} className={navClass}>{vi ? 'Tra cứu đơn' : 'Track order'}</NavLink>
          <NavLink to={`${prefix}/compare`} className={navClass}>{vi ? 'So sánh' : 'Compare'}</NavLink>
          <NavLink to={`${prefix}/protection`} className={navClass}>{vi ? 'Bảo vệ người mua' : 'Buyer protection'}</NavLink>
        </div>
      </nav>
    </header>
  );
}
