import React from 'react';
import { Link } from 'react-router-dom';
import { ShoppingBag } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { getFallbackProductImage } from '../../../utils/api.js';
import { quantityLimit } from '../cartPricing.js';

export default function ProductCard({ product }) {
  const { lang, formatPrice, addToCart, cart } = useStorefront();
  const title = product.name[lang];
  const to = `/${lang}/products/${product.slug}`;
  const fallback = getFallbackProductImage(product.category);
  const limit = quantityLimit(product.stock);
  const inCart = cart.find((item) => item.productId === product._id)?.qty || 0;
  const vi = lang === 'vi';
  const addLabel = vi ? 'Thêm vào giỏ' : 'Add to cart';

  return (
    <article className="shop-panel group flex min-w-0 flex-col overflow-hidden">
      <Link to={to} className="block aspect-square overflow-hidden bg-[#ebeadf]" tabIndex={-1} aria-hidden="true">
        <img
          src={product.images?.[0] || fallback}
          alt=""
          loading="lazy"
          onError={(event) => { if (event.currentTarget.src !== fallback) event.currentTarget.src = fallback; }}
          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
        />
      </Link>
      <div className="flex flex-1 flex-col p-3 sm:p-4">
        <p className="truncate text-xs text-slate-600">{product.originProvince} · {product.sellerName}</p>
        <h3 className="mb-3 mt-1 text-sm font-bold leading-snug sm:text-base">
          <Link to={to} className="line-clamp-2 hover:text-brand-700 hover:underline">{title}</Link>
        </h3>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-1.5">
          <strong className="text-sm tabular-nums text-brand-800 sm:text-lg">{formatPrice(product.priceUSD)}</strong>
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
