import React from 'react';
import { Link } from 'react-router-dom';
import { Scale, ShoppingBag, Star, Trash2 } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { getFallbackProductImage } from '../../../utils/api.js';

export default function ComparePage() {
  const { compareItems, toggleCompare, clearCompare, addToCart, formatPrice, lang } = useStorefront();
  const vi = lang === 'vi';

  return (
    <div className="shop-container py-8 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Scale className="text-brand-700" size={28} />
          <div>
            <h1 className="shop-title text-3xl sm:text-4xl">{vi ? 'So sánh sản phẩm' : 'Compare products'}</h1>
            <p className="text-sm text-slate-600">{compareItems.length} / 4 {vi ? 'sản phẩm' : 'items'}</p>
          </div>
        </div>
        {compareItems.length > 0 && (
          <button type="button" onClick={clearCompare} className="shop-button-outline !text-rose-700 !border-rose-300">
            <Trash2 size={15} /> {vi ? 'Xóa tất cả' : 'Clear all'}
          </button>
        )}
      </div>

      {compareItems.length === 0 ? (
        <div className="shop-panel p-12 text-center space-y-4">
          <p className="text-sm text-slate-600">
            {vi ? 'Chọn biểu tượng cân (So sánh) trên tối đa 4 sản phẩm để đối chiếu giá, mã HS, trọng lượng và đánh giá.' : 'Select Compare on up to 4 products to compare price, HS code, weight, and ratings side-by-side.'}
          </p>
          <Link to={`/${lang}/catalog`} className="shop-button">{vi ? 'Chọn sản phẩm để so sánh' : 'Browse products'}</Link>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-slate-600 md:hidden">
            {vi ? 'Cuộn ngang để xem các sản phẩm. Cột tiêu chí luôn ở bên trái.' : 'Scroll sideways to see products. The attribute column stays on the left.'}
          </p>
          <div role="region" aria-label={vi ? 'Bảng so sánh' : 'Comparison table'} tabIndex={0} className="shop-panel overflow-x-auto">
            <table className="shop-compare-table w-full min-w-[640px] text-left text-sm">
              <thead className="border-b bg-[#f7f8f4]">
                <tr>
                  <th scope="col" className="w-32 p-3 text-xs text-slate-600 md:w-44">{vi ? 'Tiêu chí' : 'Attribute'}</th>
                  {compareItems.map((p) => {
                    const fallback = getFallbackProductImage(p.category);
                    return (
                      <th key={p._id} scope="col" className="p-4 align-top">
                        <Link to={`/${lang}/products/${p.slug}`} className="block space-y-2">
                          <img
                            src={p.images?.[0] || fallback}
                            onError={(e) => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }}
                            alt=""
                            className="h-32 w-full rounded-lg object-cover bg-[#ebe9df]"
                          />
                          <div className="font-bold text-slate-900 line-clamp-2 hover:underline">{p.name[lang]}</div>
                        </Link>
                        <button type="button" onClick={() => toggleCompare(p)} className="mt-2 text-xs font-semibold text-rose-700 hover:underline">
                          {vi ? 'Bỏ chọn' : 'Remove'}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e3e4d9]">
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Giá bán lẻ' : 'Retail price'}</td>
                  {compareItems.map((p) => <td key={p._id} className="p-3.5 font-extrabold text-brand-800">{formatPrice(p.priceUSD)}</td>)}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Giá sỉ (bậc thấp nhất)' : 'Best tier price'}</td>
                  {compareItems.map((p) => {
                    const lowest = p.tierPricing?.length ? [...p.tierPricing].sort((a, b) => a.priceUSD - b.priceUSD)[0] : null;
                    return <td key={p._id} className="p-3.5">{lowest ? `${formatPrice(lowest.priceUSD)} (${lowest.minQty}+)` : '—'}</td>;
                  })}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Đánh giá' : 'Rating'}</td>
                  {compareItems.map((p) => (
                    <td key={p._id} className="p-3.5 tabular-nums">
                      {Number(p.reviewCount || 0) > 0 && Number(p.rating || 0) > 0 ? (
                        <>
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                            <Star size={14} className="fill-amber-400 text-amber-500" /> {Number(p.rating).toFixed(1)}
                          </span> ({p.reviewCount})
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Mã HS' : 'HS Code'}</td>
                  {compareItems.map((p) => <td key={p._id} className="p-3.5 font-mono">{p.hsCode}</td>)}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Trọng lượng thực / quy đổi' : 'Actual / DIM weight'}</td>
                  {compareItems.map((p) => {
                    const vol = p.dimensionsCm ? ((p.dimensionsCm.length * p.dimensionsCm.width * p.dimensionsCm.height) / 5000).toFixed(2) : '—';
                    return <td key={p._id} className="p-3.5 font-mono">{p.weightKg}kg / {vol}kg</td>;
                  })}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Kích thước đóng gói' : 'Dimensions'}</td>
                  {compareItems.map((p) => (
                    <td key={p._id} className="p-3.5 text-xs">
                      {p.dimensionsCm ? `${p.dimensionsCm.length}×${p.dimensionsCm.width}×${p.dimensionsCm.height} cm` : '—'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Xưởng / Tỉnh' : 'Workshop / Origin'}</td>
                  {compareItems.map((p) => <td key={p._id} className="p-3.5 text-xs">{p.sellerName} · {p.originProvince}</td>)}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Tồn kho' : 'Stock'}</td>
                  {compareItems.map((p) => <td key={p._id} className="p-3.5">{p.stock}</td>)}
                </tr>
                <tr>
                  <td className="p-3.5 font-semibold text-slate-600">{vi ? 'Thao tác' : 'Action'}</td>
                  {compareItems.map((p) => {
                    const soldOut = Number(p.stock || 0) <= 0;
                    return (
                      <td key={p._id} className="p-3.5">
                        <button
                          type="button"
                          disabled={soldOut}
                          onClick={() => addToCart(p, 1)}
                          className="shop-button !py-2 !px-3 text-xs disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <ShoppingBag size={14} /> {soldOut ? (vi ? 'Hết hàng' : 'Sold out') : (vi ? 'Thêm vào giỏ' : 'Add to cart')}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
