import React from 'react';
import { ArrowRight, Bookmark, ChevronLeft, Minus, Plus, ShoppingBag, ShoppingCart, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useStorefront } from '../StorefrontContext.jsx';
import { cartItemKey, quantityLimit, unitPrice } from '../cartPricing.js';
import { getFallbackProductImage } from '../../../utils/api.js';
import FreeShippingBar from '../components/FreeShippingBar.jsx';

export default function CartPage() {
  const {
    user,
    cart,
    selectedCartItems,
    selectedCartCount,
    savedForLater,
    removeFromCart,
    updateCartQty,
    toggleCartItemSelected,
    toggleSelectAllCart,
    saveForLater,
    moveSavedToCart,
    removeSavedForLater,
    formatPrice,
    lang
  } = useStorefront();
  const vi = lang === 'vi';
  const prefix = `/${lang}`;
  const allSelected = cart.length > 0 && selectedCartItems.length === cart.length;
  const subtotal = selectedCartItems.reduce((sum, item) => sum + unitPrice(item, item.qty) * item.qty, 0);

  return (
    <div className="shop-container shop-page space-y-4 sm:space-y-5">
      <header className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 className="shop-page-title">{vi ? 'Giỏ hàng' : 'Shopping cart'}</h1>
        <Link to={`${prefix}/catalog`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-800 hover:underline">
          <ChevronLeft size={16} aria-hidden="true" /> {vi ? 'Tiếp tục mua sắm' : 'Continue shopping'}
        </Link>
      </header>

      {!cart.length ? (
        <div className="shop-panel grid justify-items-center gap-3 px-4 py-14 text-center">
          <ShoppingBag size={32} className="text-brand-600" aria-hidden="true" />
          <p className="font-semibold">{vi ? 'Giỏ hàng của bạn đang trống.' : 'Your cart is empty.'}</p>
          <Link to={`${prefix}/catalog`} className="shop-button">{vi ? 'Xem sản phẩm' : 'Browse products'}</Link>
        </div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-3">
            <div className="shop-panel flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
              <label className="inline-flex cursor-pointer items-center gap-2.5 font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={(e) => toggleSelectAllCart(e.target.checked)}
                  className="h-4 w-4 accent-[#234c38]"
                />
                <span>
                  {vi
                    ? `Chọn tất cả (${selectedCartItems.length}/${cart.length} dòng sản phẩm)`
                    : `Select all (${selectedCartItems.length}/${cart.length} items)`}
                </span>
              </label>
              <span className="text-xs text-slate-500">
                {vi
                  ? 'Chỉ các sản phẩm được đánh dấu mới đưa sang thanh toán'
                  : 'Only checked items proceed to checkout'}
              </span>
            </div>

            <ul className="shop-panel divide-y divide-[#e3e4d9]">
              {cart.map((item) => {
                const name = item.name[lang];
                const fallback = getFallbackProductImage(item.category);
                const price = unitPrice(item, item.qty);
                const isSelected = item.selected !== false;
                return (
                  <li
                    key={cartItemKey(item)}
                    className={`grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-3 p-3 transition sm:p-5 md:grid-cols-[auto_auto_minmax(0,1fr)_auto] ${
                      isSelected ? '' : 'bg-slate-50/70 opacity-75'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleCartItemSelected(item.productId, item.variantSku)}
                      aria-label={`${vi ? 'Chọn thanh toán' : 'Select for checkout'}: ${name}`}
                      className="h-4 w-4 cursor-pointer accent-[#234c38]"
                    />
                    <Link to={`${prefix}/products/${item.slug}`} tabIndex={-1} aria-hidden="true">
                      <img
                        src={item.image || fallback}
                        onError={(e) => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }}
                        alt=""
                        className="h-20 w-20 rounded-lg bg-[#ebe9df] object-cover"
                      />
                    </Link>
                    <div className="min-w-0">
                      <Link to={`${prefix}/products/${item.slug}`} className="block text-sm font-bold hover:underline sm:text-base">{name}</Link>
                      {item.variantLabel && (
                        <span className="mt-1 inline-block rounded bg-[#e7ecdf] px-1.5 py-0.5 text-[11px] font-semibold text-[#1d3026]">
                          {item.variantLabel}
                        </span>
                      )}
                      <p className="mt-1 text-xs text-slate-600">{item.sellerName} · {formatPrice(price)} {vi ? '/ món' : '/ item'}</p>
                      <button
                        type="button"
                        onClick={() => saveForLater(item.productId, item.variantSku)}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-800 hover:underline"
                      >
                        <Bookmark size={13} aria-hidden="true" />
                        {vi ? 'Lưu mua sau' : 'Save for later'}
                      </button>
                    </div>
                    <div className="col-span-3 flex items-center justify-between gap-3 pl-7 md:col-span-1 md:pl-0">
                      <div className="inline-flex items-center rounded-lg border border-[#d9e0d5] bg-white">
                        <button type="button" disabled={item.qty <= 1} onClick={() => updateCartQty(item.productId, item.qty - 1, item.variantSku)} className="p-2.5 disabled:opacity-35" aria-label={`${vi ? 'Giảm số lượng' : 'Decrease quantity'}: ${name}`}><Minus size={15} /></button>
                        <span className="min-w-7 text-center text-sm tabular-nums">{item.qty}</span>
                        <button type="button" disabled={item.qty >= quantityLimit(item.stock)} onClick={() => updateCartQty(item.productId, item.qty + 1, item.variantSku)} className="p-2.5 disabled:opacity-35" aria-label={`${vi ? 'Tăng số lượng' : 'Increase quantity'}: ${name}`}><Plus size={15} /></button>
                      </div>
                      <strong className="text-sm tabular-nums">{formatPrice(price * item.qty)}</strong>
                      <button type="button" onClick={() => removeFromCart(item.productId, item.variantSku)} className="p-2 text-slate-500 hover:text-rose-700" aria-label={`${vi ? 'Xóa khỏi giỏ' : 'Remove from cart'}: ${name}`}><Trash2 size={17} /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <aside className="shop-panel space-y-4 p-5 lg:sticky lg:top-5">
            <h2 className="text-lg font-bold">{vi ? 'Tóm tắt đơn chọn mua' : 'Selected items summary'}</h2>
            <FreeShippingBar subtotalUSD={subtotal} />
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span>{vi ? 'Tạm tính' : 'Subtotal'} ({selectedCartCount})</span>
              <strong className="text-xl tabular-nums">{formatPrice(subtotal)}</strong>
            </div>
            <p className="text-sm text-slate-600">
              {selectedCartItems.length === 0
                ? (vi ? 'Hãy chọn ít nhất 1 sản phẩm để tiếp tục thanh toán.' : 'Select at least 1 item to proceed to checkout.')
                : (vi ? 'Phí giao hàng, thuế và ưu đãi sẽ được tính ở bước thanh toán.' : 'Shipping, taxes and discounts are calculated at checkout.')}
            </p>
            {selectedCartItems.length > 0 ? (
              user ? (
                <Link to={`${prefix}/checkout`} className="shop-button w-full">
                  {vi ? `Thanh toán (${selectedCartCount})` : `Checkout (${selectedCartCount})`} <ArrowRight size={17} aria-hidden="true" />
                </Link>
              ) : (
                <Link to={`${prefix}/auth`} state={{ from: `${prefix}/checkout` }} className="shop-button w-full">
                  {vi ? `Đăng nhập để thanh toán (${selectedCartCount})` : `Sign in to checkout (${selectedCartCount})`} <ArrowRight size={17} aria-hidden="true" />
                </Link>
              )
            ) : (
              <button type="button" disabled className="shop-button w-full opacity-50 cursor-not-allowed">
                {vi ? 'Chọn sản phẩm để thanh toán' : 'Select items to checkout'}
              </button>
            )}
          </aside>
        </div>
      )}

      {savedForLater.length > 0 && (
        <section className="space-y-3">
          <h2 className="shop-title text-2xl sm:text-3xl">
            {vi ? `Đã lưu để mua sau (${savedForLater.length})` : `Saved for later (${savedForLater.length})`}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {savedForLater.map((item) => {
              const name = item.name[lang];
              const fallback = getFallbackProductImage(item.category);
              return (
                <article key={cartItemKey(item)} className="shop-panel flex gap-3 p-4">
                  <Link to={`${prefix}/products/${item.slug}`} className="shrink-0">
                    <img
                      src={item.image || fallback}
                      onError={(e) => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }}
                      alt={name}
                      className="h-20 w-20 rounded-lg bg-[#ebe9df] object-cover"
                    />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                    <div>
                      <Link to={`${prefix}/products/${item.slug}`} className="line-clamp-2 text-sm font-bold hover:underline">{name}</Link>
                      {item.variantLabel && (
                        <span className="mt-1 inline-block rounded bg-[#e7ecdf] px-1.5 py-0.5 text-[11px] font-semibold text-[#1d3026]">
                          {item.variantLabel}
                        </span>
                      )}
                      <div className="mt-0.5 text-xs font-semibold text-brand-800">{formatPrice(item.priceUSD)}</div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={quantityLimit(item.stock) <= 0}
                        onClick={() => moveSavedToCart(item.productId, item.variantSku)}
                        className="shop-button-outline !min-h-8 !px-2.5 !py-1 text-xs disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <ShoppingCart size={13} aria-hidden="true" /> {quantityLimit(item.stock) <= 0 ? (vi ? 'Hết hàng' : 'Sold out') : (vi ? 'Chuyển vào giỏ' : 'Move to cart')}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeSavedForLater(item.productId, item.variantSku)}
                        className="text-xs font-semibold text-slate-500 hover:text-rose-700"
                      >
                        {vi ? 'Xóa' : 'Remove'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
