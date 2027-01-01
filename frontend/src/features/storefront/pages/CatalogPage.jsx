import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import ProductCard from '../components/ProductCard.jsx';

const categories = ['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles'];

export default function CatalogPage() {
  const { lang, t, currency, fx, trackEvent, syncSeoHead } = useStorefront();
  const [params, setParams] = useSearchParams();
  const query = params.toString();
  const category = categories.includes(params.get('category')) ? params.get('category') : '';
  const search = params.get('search') || '';
  const sort = params.get('sort') || 'featured';
  const originProvince = params.get('originProvince') || '';
  const minRating = params.get('minRating') || '';
  const minPrice = params.get('minPrice') || '';
  const maxPrice = params.get('maxPrice') || '';
  const inStock = params.get('inStock') === 'true';
  const [term, setTerm] = useState(search);
  const [minPriceDraft, setMinPriceDraft] = useState(minPrice);
  const [maxPriceDraft, setMaxPriceDraft] = useState(maxPrice);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const vi = lang === 'vi';
  const rate = Number(fx?.rates?.[currency] || 1);

  useEffect(() => setTerm(search), [search]);
  useEffect(() => {
    setMinPriceDraft(minPrice ? String(Math.round(Number(minPrice) * rate * 100) / 100) : '');
    setMaxPriceDraft(maxPrice ? String(Math.round(Number(maxPrice) * rate * 100) / 100) : '');
  }, [minPrice, maxPrice, rate]);

  // Debounce price range inputs & convert from display currency to base USD for API filtering
  useEffect(() => {
    const timer = setTimeout(() => {
      const toUsd = (raw) => {
        if (raw === '' || raw === null || raw === undefined) return '';
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0) return '';
        return String(Number((n / (rate || 1)).toFixed(2)));
      };
      const nextMin = toUsd(minPriceDraft);
      const nextMax = toUsd(maxPriceDraft);
      if (nextMin !== minPrice || nextMax !== maxPrice) {
        const next = new URLSearchParams(query);
        next.delete('page');
        if (nextMin) next.set('minPrice', nextMin); else next.delete('minPrice');
        if (nextMax) next.set('maxPrice', nextMax); else next.delete('maxPrice');
        setParams(next, { replace: true });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [minPriceDraft, maxPriceDraft, rate, minPrice, maxPrice, query, setParams]);

  useEffect(() => {
    syncSeoHead({ title: `${vi ? 'Sản phẩm Việt' : 'Shop Vietnamese products'} | VietBridge Export` });
    trackEvent('page_view', { category });
  }, [vi, category, syncSeoHead, trackEvent]);

  useEffect(() => {
    const controller = new AbortController();
    const request = new URLSearchParams(query);
    request.set('limit', '16');
    setResult(null);
    setError(false);
    apiRequest(`/api/products?${request}`, { signal: controller.signal })
      .then(setResult)
      .catch((err) => { if (err.name !== 'AbortError') setError(true); });
    return () => controller.abort();
  }, [query, attempt]);

  const update = (changes) => {
    const next = new URLSearchParams(query);
    if (!Object.hasOwn(changes, 'page')) next.delete('page');
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, String(value));
      else next.delete(key);
    }
    setParams(next);
    if (changes.page) window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const reset = () => { setTerm(''); setParams({}); };
  const page = result?.pagination?.page || 1;
  const pages = result?.pagination?.totalPages || 0;
  const provinces = result?.facets?.provinces || [];
  const categoryCounts = result?.facets?.categoryCounts || {};
  const hasFilters = Boolean(category || search || sort !== 'featured' || originProvince || minRating || minPrice || maxPrice || inStock);

  return (
    <div className="shop-container py-7 sm:py-10">
      <nav aria-label={vi ? 'Đường dẫn trang' : 'Breadcrumb'} className="mb-4 text-sm text-slate-600">
        <Link to={`/${lang}`} className="hover:underline">{t.nav.home}</Link><span className="px-2">/</span>{t.nav.catalog}
      </nav>
      <h1 className="shop-title mb-6 text-4xl sm:text-5xl">{category ? t.categories[category] : (vi ? 'Tất cả sản phẩm' : 'Shop all products')}</h1>

      <div className="shop-panel mb-6 space-y-3 p-3.5 sm:p-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_12rem_12rem] sm:gap-3">
          <form onSubmit={(e) => { e.preventDefault(); update({ search: term.trim() }); }} className="col-span-2 flex min-w-0 gap-2 sm:col-span-1">
            <input type="search" aria-label={vi ? 'Tìm trong danh mục' : 'Search the catalog'} value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t.common.searchPlaceholder} className="shop-field" />
            <button type="submit" aria-label={vi ? 'Tìm kiếm' : 'Search'} className="shop-button shrink-0"><Search size={17} aria-hidden="true" /></button>
          </form>
          <select aria-label={vi ? 'Danh mục' : 'Category'} value={category} onChange={(e) => update({ category: e.target.value })} className="shop-field truncate">
            <option value="">{t.categories.all}</option>
            {categories.map((key) => (
              <option key={key} value={key}>
                {t.categories[key]}{categoryCounts[key] ? ` (${categoryCounts[key]})` : ''}
              </option>
            ))}
          </select>
          <select aria-label={vi ? 'Sắp xếp' : 'Sort by'} value={sort} onChange={(e) => update({ sort: e.target.value === 'featured' ? '' : e.target.value })} className="shop-field truncate">
            <option value="featured">{vi ? 'Nổi bật' : 'Featured'}</option>
            <option value="rating_desc">{vi ? 'Đánh giá cao nhất' : 'Highest rated'}</option>
            <option value="newest">{vi ? 'Mới nhất' : 'Newest'}</option>
            <option value="price_asc">{vi ? 'Giá thấp → cao' : 'Price low to high'}</option>
            <option value="price_desc">{vi ? 'Giá cao → thấp' : 'Price high to low'}</option>
            <option value="weight_asc">{vi ? 'Trọng lượng nhẹ nhất' : 'Lightest first'}</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5 sm:items-center text-xs">
          <select aria-label={vi ? 'Tỉnh xuất xứ' : 'Origin province'} value={originProvince} onChange={(e) => update({ originProvince: e.target.value })} className="shop-field !min-h-9">
            <option value="">{vi ? 'Mọi tỉnh / làng nghề' : 'All provinces'}</option>
            {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select aria-label={vi ? 'Đánh giá tối thiểu' : 'Minimum rating'} value={minRating} onChange={(e) => update({ minRating: e.target.value })} className="shop-field !min-h-9">
            <option value="">{vi ? 'Mọi mức sao' : 'Any rating'}</option>
            <option value="4.5">★ 4.5+</option>
            <option value="4">★ 4.0+</option>
          </select>
          <input type="number" min="0" aria-label={vi ? `Giá tối thiểu (${currency})` : `Minimum price (${currency})`} placeholder={vi ? `Giá từ (${currency})` : `Min (${currency})`} value={minPriceDraft} onChange={(e) => setMinPriceDraft(e.target.value)} className="shop-field !min-h-9" />
          <input type="number" min="0" aria-label={vi ? `Giá tối đa (${currency})` : `Maximum price (${currency})`} placeholder={vi ? `Giá đến (${currency})` : `Max (${currency})`} value={maxPriceDraft} onChange={(e) => setMaxPriceDraft(e.target.value)} className="shop-field !min-h-9" />
          <label className="col-span-2 sm:col-span-1 inline-flex items-center gap-2 font-semibold text-slate-700 px-1">
            <input type="checkbox" checked={inStock} onChange={(e) => update({ inStock: e.target.checked ? 'true' : '' })} className="h-4 w-4 accent-[#234c38]" />
            {vi ? 'Chỉ còn hàng' : 'In stock only'}
          </label>
        </div>
        {minPriceDraft !== '' && maxPriceDraft !== '' && Number(minPriceDraft) > Number(maxPriceDraft) && (
          <p role="alert" className="text-xs font-medium text-amber-800">
            {vi ? 'Giá tối thiểu đang lớn hơn giá tối đa.' : 'Minimum price is greater than maximum price.'}
          </p>
        )}
      </div>

      {result && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600" aria-live="polite">
          <p>{result.pagination.total} {vi ? 'sản phẩm' : 'products'}{search && ` · “${search}”`}</p>
          {hasFilters && <button type="button" onClick={reset} className="font-bold text-brand-800 hover:underline">{vi ? 'Xóa tất cả bộ lọc' : 'Clear all filters'}</button>}
        </div>
      )}
      {error ? (
        <div role="alert" className="shop-panel grid justify-items-center gap-4 p-8 text-center">
          <p>{vi ? 'Chưa tải được sản phẩm. Vui lòng thử lại.' : 'Products could not be loaded. Please try again.'}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="shop-button">{vi ? 'Thử lại' : 'Retry'}</button>
        </div>
      ) : !result ? (
        <div role="status" aria-label={t.common.loading} className="shop-product-grid">
          {Array.from({ length: 8 }, (_, index) => <div key={index} className="aspect-[4/5] rounded-xl bg-[#e8ebdf] motion-safe:animate-pulse" />)}
        </div>
      ) : result.products.length ? (
        <div className="shop-product-grid">{result.products.map((product) => <ProductCard key={product._id} product={product} />)}</div>
      ) : (
        <div className="shop-panel grid justify-items-center gap-4 p-8 text-center">
          <p>{vi ? 'Không có sản phẩm phù hợp.' : 'No products match this selection.'}</p>
          <button type="button" onClick={reset} className="shop-button-outline">{vi ? 'Xem tất cả sản phẩm' : 'View all products'}</button>
        </div>
      )}
      {pages > 1 && (
        <nav aria-label={vi ? 'Phân trang' : 'Pagination'} className="mt-7 flex items-center justify-center gap-4 text-sm">
          <button type="button" className="shop-button-outline" disabled={page <= 1} onClick={() => update({ page: Math.max(1, Math.min(pages, page - 1)) })} aria-label={vi ? 'Trang trước' : 'Previous page'}><ArrowLeft size={16} /></button>
          <span>{page} / {pages}</span>
          <button type="button" className="shop-button-outline" disabled={page >= pages} onClick={() => update({ page: page + 1 })} aria-label={vi ? 'Trang tiếp theo' : 'Next page'}><ArrowRight size={16} /></button>
        </nav>
      )}
    </div>
  );
}
