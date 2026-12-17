import React, { useState } from 'react';
import { ArrowRight, Globe2, LogOut, Search, ShoppingBag, UserRound } from 'lucide-react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useStorefront } from '../StorefrontContext.jsx';

export default function Navbar() {
  const { user, logout, lang, t, country, setCountry, countries, currency, setCurrency, fx, cartCount, showToast } = useStorefront();
  const { pathname, search } = useLocation();
  const [keyword, setKeyword] = useState('');
  const navigate = useNavigate();
  const prefix = `/${lang}`;
  const vi = lang === 'vi';
  const currencies = fx?.currencies || [{ code: currency }];

  const submitSearch = (event) => {
    event.preventDefault();
    const term = keyword.trim();
    navigate(`${prefix}/catalog${term ? '?' + new URLSearchParams({ search: term }) : ''}`);
    setKeyword('');
  };

  const navClass = ({ isActive }) => `whitespace-nowrap border-b-2 py-2.5 ${isActive ? 'border-brand-700 font-bold text-brand-800' : 'border-transparent hover:text-brand-700'}`;

  return (
    <header className="border-b border-[#e3e4d9] bg-white">
      <div className="bg-[#234332] text-[#edf2e8]">
        <div className="shop-container flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5 text-xs">
          <span className="hidden sm:block">{vi ? 'Từ làng nghề Việt Nam đến nhà bạn' : 'From Vietnamese makers to your door'}</span>
          <div className="ml-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-1">
            <label className="inline-flex items-center gap-1">
              <Globe2 size={14} aria-hidden="true" />
              <span>{t.common.shipTo}</span>
              <select aria-label={t.common.shipTo} value={country} onChange={(e) => setCountry(e.target.value)} className="max-w-32 bg-[#234332] py-0.5 font-semibold">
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

      <div className="shop-container grid grid-cols-[1fr_auto] items-center gap-3 py-4 md:grid-cols-[auto_1fr_auto] md:gap-6">
        <Link to={prefix} className="inline-flex w-fit items-center gap-2.5" aria-label="VietBridge Export">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#234332] font-serif text-sm font-bold text-white">VB</span>
          <span className="font-serif text-xl font-bold tracking-tight text-[#234332]">VietBridge<span className="hidden sm:inline"> Export</span></span>
        </Link>
        <form onSubmit={submitSearch} className="order-last col-span-2 flex min-w-0 items-center rounded-lg border border-[#d9e0d5] bg-[#f7f8f4] md:order-none md:col-span-1">
          <Search size={18} className="ml-3 shrink-0 text-brand-700" aria-hidden="true" />
          <input
            aria-label={vi ? 'Tìm sản phẩm' : 'Search products'}
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={vi ? 'Tìm gốm, mây tre, cà phê…' : 'Search ceramics, rattan, coffee…'}
            className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm"
          />
          <button type="submit" aria-label={vi ? 'Tìm kiếm' : 'Search'} className="p-2.5 text-brand-800 hover:bg-brand-50"><ArrowRight size={17} /></button>
        </form>
        <div className="flex items-center gap-3 text-sm font-semibold">
          {user ? (
            <>
              <Link to={`${prefix}/orders`} aria-label={t.nav.orders} className="flex items-center gap-1.5 hover:text-brand-700">
                <UserRound size={20} aria-hidden="true" /><span className="hidden lg:inline">{t.nav.orders}</span>
              </Link>
              <button type="button" aria-label={t.nav.logout} onClick={() => logout().catch((err) => showToast(err.message, 'error'))} className="p-1 hover:text-brand-700"><LogOut size={18} /></button>
            </>
          ) : (
            <Link to={`${prefix}/auth`} aria-label={t.nav.login} className="flex items-center gap-1.5 hover:text-brand-700">
              <UserRound size={20} aria-hidden="true" /><span className="hidden lg:inline">{t.nav.login}</span>
            </Link>
          )}
          <Link to={`${prefix}/cart`} aria-label={`${t.nav.cart} (${cartCount})`} className="flex items-center gap-1.5 hover:text-brand-700">
            <ShoppingBag size={20} aria-hidden="true" />
            <span className="hidden lg:inline">{t.nav.cart}</span>
            <span className="rounded-full bg-[#e9efe5] px-1.5 py-0.5 text-xs tabular-nums">{cartCount}</span>
          </Link>
        </div>
      </div>

      <nav aria-label={vi ? 'Điều hướng cửa hàng' : 'Shop navigation'} className="border-t border-[#e9ede4]">
        <div className="shop-container flex gap-5 text-sm md:gap-7">
          <NavLink to={prefix} end className={navClass}>{t.nav.home}</NavLink>
          <NavLink to={`${prefix}/catalog`} end className={navClass}>{vi ? 'Tất cả sản phẩm' : 'All products'}</NavLink>
        </div>
      </nav>
    </header>
  );
}
