import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import ProductCard from '../components/ProductCard.jsx';

const categories = ['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles'];

export default function CatalogPage() {
  const { lang, t, trackEvent, syncSeoHead } = useStorefront();
  const [params, setParams] = useSearchParams();
  const catalogParams = new URLSearchParams(params);
  catalogParams.delete('inStock');
  const query = catalogParams.toString();
  const category = categories.includes(params.get('category')) ? params.get('category') : '';
  const search = params.get('search') || '';
  const sort = params.get('sort') || 'featured';
  const [term, setTerm] = useState(search);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const vi = lang === 'vi';

  useEffect(() => setTerm(search), [search]);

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
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
    if (changes.page) window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const reset = () => { setTerm(''); setParams({}); };
  const page = result?.pagination?.page || 1;
  const pages = result?.pagination?.totalPages || 0;

  return (
    <div className="shop-container py-7 sm:py-10">
      <nav aria-label={vi ? 'Đường dẫn trang' : 'Breadcrumb'} className="mb-4 text-sm text-slate-600">
        <Link to={`/${lang}`} className="hover:underline">{t.nav.home}</Link><span className="px-2">/</span>{t.nav.catalog}
      </nav>
      <h1 className="shop-title mb-6 text-4xl sm:text-5xl">{category ? t.categories[category] : (vi ? 'Tất cả sản phẩm' : 'Shop all products')}</h1>

      <div className="shop-panel mb-6 grid grid-cols-2 gap-2 p-3 sm:grid-cols-[minmax(0,1fr)_clamp(9rem,18vw,13rem)_clamp(9rem,17vw,12rem)] sm:items-center sm:gap-3 sm:p-4">
        <form onSubmit={(e) => { e.preventDefault(); update({ search: term.trim() }); }} className="col-span-2 flex min-w-0 gap-2 sm:col-span-1">
          <input type="search" aria-label={vi ? 'Tìm trong danh mục' : 'Search the catalog'} value={term} onChange={(e) => setTerm(e.target.value)} placeholder={t.common.searchPlaceholder} className="shop-field" />
          <button type="submit" aria-label={vi ? 'Tìm kiếm' : 'Search'} className="shop-button shrink-0"><Search size={17} aria-hidden="true" /></button>
        </form>
        <select aria-label={vi ? 'Danh mục' : 'Category'} value={category} onChange={(e) => update({ category: e.target.value })} className="shop-field truncate">
          <option value="">{t.categories.all}</option>
          {categories.map((key) => <option key={key} value={key}>{t.categories[key]}</option>)}
        </select>
        <select aria-label={vi ? 'Sắp xếp' : 'Sort by'} value={sort} onChange={(e) => update({ sort: e.target.value === 'featured' ? '' : e.target.value })} className="shop-field truncate">
          <option value="featured">{vi ? 'Nổi bật' : 'Featured'}</option>
          <option value="newest">{vi ? 'Mới nhất' : 'Newest'}</option>
          <option value="price_asc">{vi ? 'Giá từ thấp đến cao' : 'Price low to high'}</option>
          <option value="price_desc">{vi ? 'Giá từ cao đến thấp' : 'Price high to low'}</option>
          <option value="weight_asc">{vi ? 'Trọng lượng nhẹ nhất' : 'Lightest first'}</option>
        </select>
      </div>

      {result && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600" aria-live="polite">
          <p>{result.pagination.total} {vi ? 'sản phẩm' : 'products'}{search && ` · “${search}”`}</p>
          {(category || search || sort !== 'featured') && <button type="button" onClick={reset} className="font-bold text-brand-800 hover:underline">{vi ? 'Xóa bộ lọc' : 'Clear filters'}</button>}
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
