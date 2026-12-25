import React from 'react';
import { ArrowRight, ChevronLeft, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useStorefront } from '../StorefrontContext.jsx';
import { quantityLimit, unitPrice } from '../cartPricing.js';
import { getFallbackProductImage } from '../../../utils/api.js';
import FreeShippingBar from '../components/FreeShippingBar.jsx';

export default function CartPage() {
  const { cart, cartCount, removeFromCart, updateCartQty, formatPrice, lang } = useStorefront();
  const vi = lang === 'vi';
  const prefix = `/${lang}`;
  const subtotal = cart.reduce((sum, item) => sum + unitPrice(item, item.qty) * item.qty, 0);

  return (
    <div className="shop-container py-8 sm:py-12">
      <Link to={`${prefix}/catalog`} className="mb-5 inline-flex items-center gap-1 text-sm font-bold text-brand-800 hover:underline">
        <ChevronLeft size={16} aria-hidden="true" /> {vi ? 'Tiếp tục mua sắm' : 'Continue shopping'}
      </Link>
      <h1 className="shop-title mb-6 text-4xl sm:text-5xl">{vi ? 'Giỏ hàng' : 'Shopping cart'}</h1>
      {!cart.length ? (
        <div className="shop-panel grid justify-items-center gap-3 px-4 py-14 text-center">
          <ShoppingBag size={32} className="text-brand-600" aria-hidden="true" />
          <p className="font-semibold">{vi ? 'Giỏ hàng của bạn đang trống.' : 'Your cart is empty.'}</p>
          <Link to={`${prefix}/catalog`} className="shop-button">{vi ? 'Xem sản phẩm' : 'Browse products'}</Link>
        </div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <ul className="shop-panel divide-y divide-[#e3e4d9]">
            {cart.map((item) => {
              const name = item.name[lang];
              const fallback = getFallbackProductImage(item.category);
              const price = unitPrice(item, item.qty);
              return (
                <li key={item.productId} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 p-3 sm:p-5 md:grid-cols-[auto_minmax(0,1fr)_auto]">
                  <Link to={`${prefix}/products/${item.slug}`} tabIndex={-1} aria-hidden="true">
                    <img src={item.image || fallback} onError={(e) => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }} alt="" className="h-20 w-20 rounded-lg bg-[#ebe9df] object-cover" />
                  </Link>
                  <div>
                    <Link to={`${prefix}/products/${item.slug}`} className="text-sm font-bold hover:underline sm:text-base">{name}</Link>
                    <p className="mt-1 text-xs text-slate-600">{item.sellerName} · {formatPrice(price)} {vi ? '/ món' : '/ item'}</p>
                  </div>
                  <div className="col-span-2 flex items-center justify-between gap-3 md:col-span-1">
                    <div className="inline-flex items-center rounded-lg border border-[#d9e0d5]">
                      <button type="button" disabled={item.qty <= 1} onClick={() => updateCartQty(item.productId, item.qty - 1)} className="p-2.5 disabled:opacity-35" aria-label={`${vi ? 'Giảm số lượng' : 'Decrease quantity'}: ${name}`}><Minus size={15} /></button>
                      <span className="min-w-7 text-center text-sm tabular-nums">{item.qty}</span>
                      <button type="button" disabled={item.qty >= quantityLimit(item.stock)} onClick={() => updateCartQty(item.productId, item.qty + 1)} className="p-2.5 disabled:opacity-35" aria-label={`${vi ? 'Tăng số lượng' : 'Increase quantity'}: ${name}`}><Plus size={15} /></button>
                    </div>
                    <strong className="text-sm tabular-nums">{formatPrice(price * item.qty)}</strong>
                    <button type="button" onClick={() => removeFromCart(item.productId)} className="p-2 text-slate-500 hover:text-rose-700" aria-label={`${vi ? 'Xóa khỏi giỏ' : 'Remove from cart'}: ${name}`}><Trash2 size={17} /></button>
                  </div>
                </li>
              );
            })}
          </ul>
          <aside className="shop-panel space-y-4 p-5 lg:sticky lg:top-5">
            <h2 className="text-lg font-bold">{vi ? 'Tóm tắt giỏ hàng' : 'Cart summary'}</h2>
            <FreeShippingBar subtotalUSD={subtotal} />
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{vi ? 'Tạm tính' : 'Subtotal'} ({cartCount})</span>
              <strong className="text-xl tabular-nums">{formatPrice(subtotal)}</strong>
            </div>
            <p className="mb-5 mt-3 text-sm text-slate-600">{vi ? 'Phí giao hàng, thuế và ưu đãi sẽ được tính ở bước thanh toán.' : 'Shipping, taxes and discounts are calculated at checkout.'}</p>
            <Link to={`${prefix}/checkout`} className="shop-button w-full">
              {vi ? 'Tiếp tục thanh toán' : 'Continue to checkout'} <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
