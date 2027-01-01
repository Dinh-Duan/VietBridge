import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, Scale, ShoppingBag, Star } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { getFallbackProductImage } from '../../../utils/api.js';
import { quantityLimit } from '../cartPricing.js';

export default function ProductCard({ product }) {
  const { lang, formatPrice, addToCart, cart, wishlistIds, toggleWishlist, compareItems, toggleCompare } = useStorefront();
  const title = product.name[lang];
  const to = `/${lang}/products/${product.slug}`;
  const fallback = getFallbackProductImage(product.category);
  const limit = quantityLimit(product.stock);
  const inCart = cart.find((item) => item.productId === product._id)?.qty || 0;
  const wished = wishlistIds.includes(String(product._id));
  const compared = compareItems.some((p) => p._id === product._id);
  const vi = lang === 'vi';
  const addLabel = vi ? 'Thêm vào giỏ' : 'Add to cart';
  const hasSale = Number(product.compareAtPriceUSD || 0) > Number(product.priceUSD || 0);
  const salePct = hasSale ? Math.round((1 - product.priceUSD / product.compareAtPriceUSD) * 100) : 0;

  return (
    <article className="shop-panel group relative flex min-w-0 flex-col overflow-hidden">
      <div className="relative aspect-square overflow-hidden bg-[#ebeadf]">
        <Link to={to} className="block h-full w-full" tabIndex={-1} aria-hidden="true">
          <img
            src={product.images?.[0] || fallback}
            alt=""
            loading="lazy"
            onError={(event) => { if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback; }}
            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
          />
        </Link>
        {hasSale && salePct > 0 && (
          <span className="absolute left-2 top-2 rounded-full bg-rose-700 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm">
            -{salePct}%
          </span>
        )}
        <div className="absolute right-2 top-2 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => toggleWishlist(product._id)}
            aria-label={wished ? (vi ? 'Bỏ yêu thích' : 'Remove wishlist') : (vi ? 'Lưu yêu thích' : 'Add wishlist')}
            className={`grid h-8 w-8 place-items-center rounded-full bg-white/90 shadow-sm transition ${wished ? 'text-rose-600' : 'text-slate-600 hover:text-rose-600'}`}
          >
            <Heart size={15} className={wished ? 'fill-rose-600' : ''} />
          </button>
          <button
            type="button"
            onClick={() => toggleCompare(product)}
            aria-label={compared ? (vi ? 'Bỏ so sánh' : 'Remove compare') : (vi ? 'So sánh' : 'Compare')}
            className={`grid h-8 w-8 place-items-center rounded-full bg-white/90 shadow-sm transition ${compared ? 'bg-[#234332] text-white' : 'text-slate-600 hover:text-brand-800'}`}
          >
            <Scale size={14} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
          {product.sellerId ? (
            <Link to={`/${lang}/workshops/${product.sellerId}`} className="truncate hover:text-brand-800 hover:underline">
              {product.originProvince} · {product.sellerName}
            </Link>
          ) : (
            <span className="truncate">{product.originProvince} · {product.sellerName}</span>
          )}
          {Number(product.reviewCount || 0) > 0 && Number(product.rating || 0) > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-0.5 font-semibold tabular-nums text-amber-700">
              <Star size={12} className="fill-amber-400 text-amber-500" aria-hidden="true" />
              {Number(product.rating).toFixed(1)}
              <span className="font-normal text-slate-500">({product.reviewCount})</span>
            </span>
          ) : (
            <span className="shrink-0 text-xs text-slate-400">{vi ? 'Mới' : 'New'}</span>
          )}
        </div>
        <h3 className="mb-3 mt-1 text-sm font-bold leading-snug sm:text-base">
          <Link to={to} className="line-clamp-2 hover:text-brand-700 hover:underline">{title}</Link>
        </h3>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-col leading-tight">
            <strong className="text-sm tabular-nums text-brand-800 sm:text-lg">{formatPrice(product.priceUSD)}</strong>
            {hasSale && (
              <span className="text-[11px] text-slate-400 line-through tabular-nums">{formatPrice(product.compareAtPriceUSD)}</span>
            )}
          </div>
          <button
            type="button"
            disabled={inCart >= limit}
            onClick={() => addToCart(product)}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-md bg-[#e9efe5] px-2 py-1 text-xs font-bold text-brand-900 hover:bg-brand-100 disabled:bg-slate-100 disabled:text-slate-500"
            aria-label={inCart >= limit ? (vi ? 'Đã đạt số lượng có thể mua' : 'Quantity unavailable') : `${addLabel}: ${title}`}
          >
            {limit === 0 ? (vi ? 'Hết hàng' : 'Sold out') : (
              <><ShoppingBag size={14} aria-hidden="true" />{vi ? 'Thêm' : 'Add'}</>
            )}
          </button>
        </div>
      </div>
    </article>
  );
}
