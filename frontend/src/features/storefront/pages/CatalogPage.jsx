import React, { useEffect, useId, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ChevronDown, SlidersHorizontal, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import useRevealActiveLink from '../../../components/useRevealActiveLink.js';
import ProductCard from '../components/ProductCard.jsx';

const categories = ['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles'];

export default function CatalogPage() {
  const { lang, t, currency, fx, formatPrice, trackEvent, syncSeoHead } = useStorefront();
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
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = useId();
  const categoryNav = useRef(null);
  const [minPriceDraft, setMinPriceDraft] = useState(minPrice);
  const [maxPriceDraft, setMaxPriceDraft] = useState(maxPrice);
  const [provinces, setProvinces] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const vi = lang === 'vi';
  const rate = Number(fx?.rates?.[currency] || 1);
  useRevealActiveLink(categoryNav, category);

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
      .then((data) => {
        setProvinces(data.facets?.provinces || []);
        setResult(data);
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(true); });
    return () => controller.abort();
  }, [query, attempt]);

  const nextParams = (changes) => {
    const next = new URLSearchParams(query);
    if (!Object.hasOwn(changes, 'page')) next.delete('page');
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, String(value));
      else next.delete(key);
    }
    return next;
  };

  const update = (changes) => {
    setParams(nextParams(changes));
    if (changes.page) window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const reset = () => {
    setMinPriceDraft('');
    setMaxPriceDraft('');
    setParams({});
  };
  const page = result?.pagination?.page || 1;
  const pages = result?.pagination?.totalPages || 0;
  const advancedFilters = [
    originProvince && { label: originProvince, changes: { originProvince: '' } },
    minRating && { label: vi ? `Từ ${minRating} sao` : `${minRating}+ stars`, changes: { minRating: '' } },
    (minPrice || maxPrice) && {
      label: minPrice && maxPrice
        ? `${formatPrice(Number(minPrice))} – ${formatPrice(Number(maxPrice))}`
        : minPrice
          ? `${vi ? 'Từ' : 'From'} ${formatPrice(Number(minPrice))}`
          : `${vi ? 'Đến' : 'Up to'} ${formatPrice(Number(maxPrice))}`,
      changes: { minPrice: '', maxPrice: '' }
    },
    inStock && { label: vi ? 'Còn hàng' : 'In stock', changes: { inStock: '' } }
  ].filter(Boolean);
  const activeFilters = search ? [{ label: `“${search}”`, changes: { search: '' } }, ...advancedFilters] : advancedFilters;

  return (
    <div className="shop-container shop-page">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 sm:mb-4">
        <h1 className="shop-page-title">
          {category ? t.categories[category] : (vi ? 'Tất cả sản phẩm' : 'Shop all products')}
        </h1>
        <p className="text-sm font-medium tabular-nums text-[#526056] empty:hidden" role="status">
          {result && `${result.pagination.total.toLocaleString(lang)} ${vi ? 'kết quả' : (result.pagination.total === 1 ? 'result' : 'results')}`}
        </p>
      </div>

      <div className="mb-4 sm:mb-5">
        <div className="shop-panel grid !rounded-xl xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center xl:p-1.5">
          <nav
            ref={categoryNav}
            aria-label={vi ? 'Danh mục sản phẩm' : 'Product categories'}
            className="flex min-w-0 gap-1 overflow-x-auto px-1.5 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden xl:py-0 xl:pl-0 xl:pr-3"
          >
            {['', ...categories].map((key) => {
              const current = key === category;
              return (
                <Link
                  key={key}
                  to={{ search: nextParams({ category: key }).toString() }}
                  aria-current={current ? 'page' : undefined}
                  className={`inline-flex min-h-10 shrink-0 items-center whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors focus-visible:-outline-offset-2 focus-visible:outline-current sm:px-3.5 sm:text-sm ${
                    current ? 'bg-[#234332] text-white' : 'text-[#43574a] hover:bg-[#eef2e9]'
                  }`}
                >
                  {key ? t.categories[key] : (vi ? 'Tất cả' : 'All')}
                </Link>
              );
            })}
          </nav>
          <div className="flex min-w-0 items-center justify-between gap-2 border-t border-[#e6e9e0] p-1.5 sm:justify-end xl:border-l xl:border-t-0 xl:py-0 xl:pl-3 xl:pr-0">
            <button
              type="button"
              aria-expanded={filtersOpen}
              aria-controls={filtersId}
              onClick={() => setFiltersOpen((open) => !open)}
              className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-[13px] font-semibold text-[#234332] transition-colors sm:px-3 ${
                filtersOpen || advancedFilters.length ? 'border-[#a0b59f] bg-[#eaf0e6]' : 'border-[#d6dcce] bg-white hover:bg-[#eef2e9]'
              }`}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              {vi ? 'Bộ lọc' : 'Filters'}
              {advancedFilters.length > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-[#234332] px-1 text-[11px] text-white">{advancedFilters.length}</span>}
              <ChevronDown size={13} className={`hidden transition-transform sm:block ${filtersOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <label className="flex min-w-0 items-center gap-2">
              <span className="sr-only text-xs font-medium text-[#526056] sm:not-sr-only sm:whitespace-nowrap">{vi ? 'Sắp xếp' : 'Sort by'}</span>
              <select value={sort} onChange={(e) => update({ sort: e.target.value === 'featured' ? '' : e.target.value })} className="shop-field !min-h-10 min-w-0 truncate !rounded-lg !border-[#d6dcce] !py-1.5 text-[13px] sm:w-40">
                <option value="featured">{vi ? 'Nổi bật' : 'Featured'}</option>
                <option value="rating_desc">{vi ? 'Đánh giá cao nhất' : 'Highest rated'}</option>
                <option value="newest">{vi ? 'Mới nhất' : 'Newest'}</option>
                <option value="price_asc">{vi ? 'Giá thấp đến cao' : 'Price low to high'}</option>
                <option value="price_desc">{vi ? 'Giá cao đến thấp' : 'Price high to low'}</option>
                <option value="weight_asc">{vi ? 'Trọng lượng nhẹ nhất' : 'Lightest first'}</option>
              </select>
            </label>
          </div>
        </div>

        <div id={filtersId} hidden={!filtersOpen} className="shop-panel mt-3 p-3.5 sm:p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.35fr] lg:gap-4">
            <label className="min-w-0 space-y-1.5">
              <span className="block text-xs font-semibold">{vi ? 'Tỉnh xuất xứ' : 'Origin province'}</span>
              <select value={originProvince} onChange={(e) => update({ originProvince: e.target.value })} className="shop-field">
                <option value="">{vi ? 'Tất cả tỉnh' : 'All provinces'}</option>
                {provinces.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-xs font-semibold">{vi ? 'Đánh giá tối thiểu' : 'Minimum rating'}</span>
              <select value={minRating} onChange={(e) => update({ minRating: e.target.value })} className="shop-field">
                <option value="">{vi ? 'Mọi mức sao' : 'Any rating'}</option>
                <option value="4.5">★ 4.5+</option>
                <option value="4">★ 4.0+</option>
              </select>
            </label>
            <fieldset className="min-w-0 sm:col-span-2 lg:col-span-1">
              <legend className="mb-1.5 text-xs font-semibold">{vi ? `Khoảng giá (${currency})` : `Price range (${currency})`}</legend>
              <div className="grid grid-cols-2 gap-2">
                <input type="number" min="0" step="any" aria-label={vi ? `Giá tối thiểu (${currency})` : `Minimum price (${currency})`} placeholder={vi ? 'Từ' : 'Min'} value={minPriceDraft} onChange={(e) => setMinPriceDraft(e.target.value)} className="shop-field" />
                <input type="number" min="0" step="any" aria-label={vi ? `Giá tối đa (${currency})` : `Maximum price (${currency})`} placeholder={vi ? 'Đến' : 'Max'} value={maxPriceDraft} onChange={(e) => setMaxPriceDraft(e.target.value)} className="shop-field" />
              </div>
            </fieldset>
          </div>
          {minPriceDraft !== '' && maxPriceDraft !== '' && Number(minPriceDraft) > Number(maxPriceDraft) && (
            <p role="alert" className="mt-2 text-xs font-medium text-amber-800">
              {vi ? 'Giá tối thiểu đang lớn hơn giá tối đa.' : 'Minimum price is greater than maximum price.'}
            </p>
          )}
        </div>

        {activeFilters.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            {activeFilters.map(({ label, changes }) => (
              <button
                key={Object.keys(changes)[0]}
                type="button"
                onClick={() => update(changes)}
                aria-label={vi ? `Bỏ ${label}` : `Remove ${label}`}
                className="inline-flex min-h-8 min-w-0 max-w-full items-center gap-1.5 rounded-full border border-[#dfe4d8] bg-[#e9efe5] px-2.5 font-semibold text-[#234332] hover:bg-[#dce9db]"
              >
                <span className="truncate">{label}</span>
                <X className="shrink-0" size={13} aria-hidden="true" />
              </button>
            ))}
            <button type="button" onClick={reset} className="min-h-8 px-1 font-semibold text-brand-800 underline-offset-4 hover:underline">
              {vi ? 'Xóa tất cả bộ lọc' : 'Clear all filters'}
            </button>
          </div>
        )}
      </div>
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
