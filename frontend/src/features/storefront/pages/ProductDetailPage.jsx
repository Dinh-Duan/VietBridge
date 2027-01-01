import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useParams, useNavigate, Link } from 'react-router-dom';
import {
  Scale,
  Box,
  Store,
  ChevronDown,
  ShoppingBag,
  ArrowRight,
  Heart,
  MessageCircle,
  MessageSquareQuote,
  Star,
  X,
  ZoomIn
} from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, getFallbackProductImage } from '../../../utils/api.js';
import ProductCard from '../components/ProductCard.jsx';
import ProductReviews from '../components/ProductReviews.jsx';
import ImageLightbox from '../components/ImageLightbox.jsx';
import ModalDialog from '../../../components/ModalDialog.jsx';
import { formatLocalAmount, quantityLimit, unitPrice } from '../cartPricing.js';

export default function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { state } = useLocation();
  const {
    user, requireBuyerAuth, lang, t, country, setCountry, countries, currency, formatPrice, cart,
    addToCart, trackEvent, syncSeoHead, wishlistIds, toggleWishlist, compareItems,
    toggleCompare, recentlyViewed, recordRecentlyViewed, showToast
  } = useStorefront();
  const vi = lang === 'vi';
  const initialQty = Number.isInteger(state?.quantity) ? Math.max(1, quantityLimit(state.quantity)) : 1;

  const [rfqOpen, setRfqOpen] = useState(false);
  const [rfqForm, setRfqForm] = useState({ requestedQty: 20, targetUnitPriceUSD: '', incoterms: 'DDP', notes: '' });
  const [rfqSending, setRfqSending] = useState(false);
  const [rfqError, setRfqError] = useState('');

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [qty, setQty] = useState(initialQty);
  const [estimateResult, setEstimateResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [estimateAttempt, setEstimateAttempt] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [imageIndex, setImageIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [selectedVariantSku, setSelectedVariantSku] = useState('');
  const [questions, setQuestions] = useState([]);
  const [qaInput, setQaInput] = useState('');
  const [qaSending, setQaSending] = useState(false);
  const zoomTrigger = useRef(null);
  const selectedVariant = product?.variants?.find((v) => v.sku === selectedVariantSku) || (product?.variants?.[0] || null);
  const effectiveStockRaw = selectedVariant ? Number(selectedVariant.stock) : Number(product?.stock);
  const effectiveBasePrice = selectedVariant ? Number(selectedVariant.priceUSD) : Number(product?.priceUSD);
  const effectiveWeightKg = selectedVariant ? Number(selectedVariant.weightKg) : Number(product?.weightKg);
  const effectiveVariantSku = selectedVariant ? selectedVariant.sku : '';
  const stock = quantityLimit(effectiveStockRaw);
  const cartRemaining = Math.max(
    0,
    stock - (cart.find((item) => String(item.productId) === String(product?._id) && String(item.variantSku || '') === effectiveVariantSku)?.qty || 0)
  );
  const orderQty = Math.max(1, Math.min(qty, stock));
  const priceProxy = product ? { ...product, priceUSD: effectiveBasePrice, basePriceUSD: product.priceUSD, variantSku: effectiveVariantSku } : null;
  const activeUnitUSD = priceProxy ? unitPrice(priceProxy, orderQty) : 0;

  useEffect(() => {
    setLoading(true);
    const controller = new AbortController();
    setError(null);
    setQty(initialQty);
    setImageIndex(0);
    apiRequest(`/api/products/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then((d) => {
        setProduct(d.product);
        setSelectedVariantSku(d.product?.variants?.[0]?.sku || '');
        setRelated(d.related || []);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setProduct(null);
          setError(err.status === 404 ? 'missing' : 'failed');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    apiRequest(`/api/products/${encodeURIComponent(slug)}/questions`, { signal: controller.signal })
      .then((d) => { if (!controller.signal.aborted) setQuestions(d.questions || []); })
      .catch(() => { if (!controller.signal.aborted) setQuestions([]); });
    return () => controller.abort();
  }, [slug, attempt, initialQty]);

  useEffect(() => {
    if (!product || product.slug !== slug) return;
    syncSeoHead({ title: `${product.name[lang]} | VietBridge Export`, description: product.shortDesc[lang] });
    trackEvent('product_view', { productId: product._id, category: product.category });
    recordRecentlyViewed(product);
  }, [product, slug, lang, syncSeoHead, trackEvent, recordRecentlyViewed]);

  const submitRfq = async (e) => {
    e.preventDefault();
    if (!product) return;
    setRfqSending(true);
    setRfqError('');
    try {
      await apiRequest('/api/inquiries', {
        method: 'POST',
        body: {
          productId: product._id,
          requestedQty: Number(rfqForm.requestedQty),
          targetUnitPriceUSD: Number(rfqForm.targetUnitPriceUSD || 0),
          destinationCountry: country,
          incoterms: rfqForm.incoterms,
          notes: rfqForm.notes
        }
      });
      setRfqOpen(false);
      setRfqForm({ requestedQty: 20, targetUnitPriceUSD: '', incoterms: 'DDP', notes: '' });
      showToast(lang === 'vi' ? 'Đã gửi yêu cầu báo giá sỉ tới xưởng.' : 'Wholesale quote request sent to the workshop.');
    } catch (err) {
      setRfqError(err.message);
    } finally {
      setRfqSending(false);
    }
  };

  const estimateProductId = product?._id;
  const estimateCategory = product?.category;
  const submitQuestion = async (e) => {
    e.preventDefault();
    if (!requireBuyerAuth('đặt câu hỏi về sản phẩm', 'ask a question about this product')) return;
    if (qaInput.trim().length < 5) {
      showToast(vi ? 'Câu hỏi cần ít nhất 5 ký tự.' : 'Question must be at least 5 characters.', 'error');
      return;
    }
    setQaSending(true);
    try {
      const data = await apiRequest(`/api/products/${encodeURIComponent(product.slug)}/questions`, {
        method: 'POST',
        body: { question: qaInput.trim() }
      });
      setQuestions((prev) => [data.question, ...prev]);
      setQaInput('');
      showToast(vi ? 'Đã gửi câu hỏi tới xưởng.' : 'Question sent to the workshop.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setQaSending(false);
    }
  };

  const estimateRequest = !loading && product?.slug === slug && stock > 0 ? JSON.stringify({
    items: [{ productId: estimateProductId, ...(effectiveVariantSku ? { variantSku: effectiveVariantSku } : {}), qty: orderQty }],
    countryCode: country,
    carrierCode: 'DHL',
    currency,
    incoterms: 'DDP'
  }) : '';
  const estimateKey = JSON.stringify([estimateRequest, estimateAttempt]);
  const currentEstimate = estimateResult?.key === estimateKey ? estimateResult : null;
  const estimate = currentEstimate?.quote;

  useEffect(() => {
    if (!estimateRequest) return;
    const controller = new AbortController();
    apiRequest('/api/pricing/estimate', {
      method: 'POST',
      signal: controller.signal,
      body: estimateRequest
    })
      .then((q) => {
        if (controller.signal.aborted) return;
        setEstimateResult({ key: estimateKey, quote: q });
        trackEvent('shipping_estimated', {
          productId: estimateProductId,
          category: estimateCategory,
          cartValueUSD: q.pricing.subtotalUSD,
          shippingFeeUSD: q.pricing.shippingFeeUSD,
          shippingRatio: q.pricing.shippingToOrderRatio
        });
      })
      .catch(() => { if (!controller.signal.aborted) setEstimateResult({ key: estimateKey, error: true }); });
    return () => controller.abort();
  }, [estimateRequest, estimateKey, estimateProductId, estimateCategory, trackEvent]);

  if (loading || (product && product.slug !== slug)) {
    return <div className="max-w-7xl mx-auto px-4 py-12 text-center text-slate-500">{t.common.loading}</div>;
  }
  if (!product) {
    return (
      <div className="shop-container py-12 text-center">
        <h1 className="shop-title mb-4 text-3xl">
          {error === 'missing' ? (lang === 'vi' ? 'Không tìm thấy sản phẩm' : 'Product not found') : (lang === 'vi' ? 'Chưa tải được sản phẩm' : 'Could not load the product')}
        </h1>
        {error !== 'missing' && <button type="button" onClick={() => setAttempt((value) => value + 1)} className="shop-button-outline mr-2">{lang === 'vi' ? 'Thử lại' : 'Retry'}</button>}
        <Link to={`/${lang}/catalog`} className="shop-button">{t.nav.catalog}</Link>
      </div>
    );
  }

  const title = lang === 'vi' ? product.name.vi : product.name.en;
  // Remove the old catalog boilerplate from saved descriptions without changing seller copy.
  const legacyDescription = vi
    ? / Phân loại rõ mã HS [\d.]+ giúp tự động tính thuế nhập khẩu & phát hành bộ chứng từ Commercial Invoice \/ Packing List có chữ ký số RSA-2048\. Có giá sỉ ưu đãi cho tiểu thương quốc tế\.$/
    : / Classified under HS Code [\d.]+ for transparent international duty estimation and seamless customs declaration\. Micro-B2B tier pricing available for boutiques and global resellers\.$/;
  const desc = product.description[lang].trim().replace(legacyDescription, '');
  const volWeight = Number(
    ((product.dimensionsCm.length * product.dimensionsCm.width * product.dimensionsCm.height) / 5000).toFixed(2)
  );

  const handleBuyNow = () => {
    if (!stock) return;
    const query = new URLSearchParams({
      buyNow: product.slug,
      qty: orderQty,
      ...(effectiveVariantSku ? { variant: effectiveVariantSku } : {})
    });
    const checkoutPath = `/${lang}/checkout?${query}`;
    if (requireBuyerAuth('mua ngay', 'buy this item', checkoutPath)) navigate(checkoutPath);
  };
  const estimateAmount = (amountUSD) => formatLocalAmount(amountUSD * estimate.pricing.exchangeRate, estimate.pricing.currency, lang);

  return (
    <div className="shop-container space-y-9 py-8">
      {/* Breadcrumb */}
      <nav className="text-xs text-slate-500 flex items-center gap-2">
        <Link to={`/${lang}`} className="hover:text-brand-700">{t.nav.home}</Link>
        <span>/</span>
        <Link to={`/${lang}/catalog?category=${product.category}`} className="hover:text-brand-700">
          {t.categories[product.category]}
        </Link>
        <span>/</span>
        <span className="text-slate-900 font-medium truncate">{title}</span>
      </nav>

      <div className="grid min-w-0 gap-y-5 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:gap-x-8">
        <header className="min-w-0 lg:col-start-2 lg:row-start-1">
          <h1 className="shop-title break-words text-4xl sm:text-5xl">{title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              to={`/${lang}/workshops/${product.sellerId}`}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline"
            >
              <Store className="size-4 shrink-0" aria-hidden="true" />
              {product.sellerName} · {product.originProvince}
            </Link>
            {Number(product.reviewCount || 0) > 0 && Number(product.rating || 0) > 0 && (
              <span className="inline-flex items-center gap-1 text-sm font-semibold tabular-nums text-amber-700">
                <Star size={14} className="fill-amber-400 text-amber-500" aria-hidden="true" />
                {Number(product.rating).toFixed(1)}
                <span className="font-normal text-slate-500">
                  ({product.reviewCount} {lang === 'vi' ? 'đánh giá' : 'reviews'})
                </span>
              </span>
            )}
          </div>
        </header>
        {/* Left: Image & Specs */}
        <div className="min-w-0 space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <div className="group relative rounded-2xl overflow-hidden bg-white border border-slate-200 aspect-[4/3]">
            <img
              src={product.images?.[imageIndex] || getFallbackProductImage(product.category)}
              alt={title}
              onClick={() => setLightboxOpen(true)}
              onError={(e) => {
                const fallback = getFallbackProductImage(product.category);
                if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
              }}
              className="w-full h-full object-cover cursor-zoom-in transition duration-300 group-hover:scale-[1.02]"
            />
            <button
              type="button"
              ref={zoomTrigger}
              onClick={() => setLightboxOpen(true)}
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-slate-900/75 px-3 py-1.5 text-xs font-bold text-white backdrop-blur-sm hover:bg-slate-900"
              aria-label={lang === 'vi' ? 'Phóng to ảnh sản phẩm' : 'Zoom product image'}
            >
              <ZoomIn size={14} />
              {lang === 'vi' ? 'Phóng to' : 'Zoom'}
              {product.images?.length > 1 ? ` (${imageIndex + 1}/${product.images.length})` : ''}
            </button>
          </div>
          {product.images?.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {product.images.map((src, index) => (
                <button key={`${src}-${index}`} type="button" aria-pressed={index === imageIndex} aria-label={`${lang === 'vi' ? 'Xem ảnh' : 'View photo'} ${index + 1}`} onClick={() => setImageIndex(index)}
                  className={`h-16 w-16 overflow-hidden rounded-lg border bg-white ${index === imageIndex ? 'border-brand-700 ring-1 ring-brand-700' : 'border-[#e3e4d9]'}`}>
                  <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}

          <div className="card-glass p-5 space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">
              {vi ? 'Mô tả sản phẩm' : 'Product description'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">{desc}</p>
          </div>
          <details className="card-glass p-4">
            <summary className="cursor-pointer text-sm font-semibold text-brand-800">
              {vi ? 'Thông tin đóng gói và xuất khẩu' : 'Packing and export details'}
            </summary>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-600">{t.product.weight}</dt>
                <dd className="mt-0.5 inline-flex items-center gap-1 font-semibold text-slate-900">
                  <Scale className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" /> {effectiveWeightKg} kg
                </dd>
              </div>
              <div>
                <dt className="text-slate-600">{t.product.dimensions}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {product.dimensionsCm.length}×{product.dimensionsCm.width}×{product.dimensionsCm.height} cm
                </dd>
              </div>
              <div>
                <dt className="text-slate-600">{t.product.volumetric}</dt>
                <dd className="mt-0.5 inline-flex items-center gap-1 font-semibold text-slate-900">
                  <Box className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" /> {volWeight} kg
                </dd>
              </div>
              <div>
                <dt className="text-slate-600">{t.product.hsCode}</dt>
                <dd className="mt-0.5 font-mono font-semibold text-slate-900">{product.hsCode}</dd>
              </div>
            </dl>
          </details>
        </div>

        {/* Right: Pricing, Micro-B2B Tiers & Live Landed Cost Estimator */}
        <div className="min-w-0 space-y-5 lg:col-start-2 lg:row-start-2">
            <div className="flex flex-wrap items-baseline gap-2">
              <span className="text-3xl font-extrabold text-brand-700">
                {formatPrice(activeUnitUSD)}
              </span>
              {!selectedVariant && Number(product.compareAtPriceUSD || 0) > Number(product.priceUSD || 0) && (
                <>
                  <span className="text-base text-slate-400 line-through tabular-nums">{formatPrice(product.compareAtPriceUSD)}</span>
                  <span className="rounded-full bg-rose-700 px-2 py-0.5 text-xs font-bold text-white">
                    -{Math.round((1 - product.priceUSD / product.compareAtPriceUSD) * 100)}%
                  </span>
                </>
              )}
              {currency !== 'USD' && (
                <span className="text-sm text-slate-400">
                  (${activeUnitUSD.toFixed(2)} USD)
                </span>
              )}
              <span className="ml-auto text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                {t.product.stock}: {effectiveStockRaw}
              </span>
            </div>

            {Array.isArray(product.variants) && product.variants.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  {vi ? 'Phân loại:' : 'Variant:'} <strong>{selectedVariant ? (vi ? (selectedVariant.labelVi || selectedVariant.labelEn) : selectedVariant.labelEn) : ''}</strong>
                  <span className="ml-2 text-slate-400 font-normal">({effectiveWeightKg} kg)</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((v) => {
                    const active = selectedVariant?.sku === v.sku;
                    return (
                      <button
                        key={v.sku}
                        type="button"
                        onClick={() => { setSelectedVariantSku(v.sku); setQty(1); }}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          active
                            ? 'border-[#234c38] bg-[#234c38] text-white'
                            : 'border-slate-300 bg-white text-slate-800 hover:border-[#234c38]'
                        } ${v.stock <= 0 ? 'opacity-50 line-through' : ''}`}
                      >
                        {vi ? (v.labelVi || v.labelEn) : v.labelEn} · {formatPrice(v.priceUSD)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Micro-B2B Tier Pricing */}
          <div className="shop-panel p-4">
            <div className="text-sm font-semibold text-slate-900 mb-2.5">
              {t.product.microB2b}
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <button
                onClick={() => setQty(1)}
                className={`p-2.5 rounded-xl border text-xs transition ${
                  unitPrice(product, orderQty) === product.priceUSD ? 'border-[#234c38] bg-[#edf2ea]' : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-slate-500">{lang === 'vi' ? 'Giá lẻ' : 'Retail price'}</div>
                <div className="font-semibold tabular-nums text-slate-900 text-sm mt-0.5">{formatPrice(product.priceUSD)}</div>
              </button>
              {product.tierPricing?.map((tier) => (
                <button
                  key={tier.minQty}
                  disabled={tier.minQty > stock}
                  onClick={() => setQty(tier.minQty)}
                  className={`p-2.5 rounded-xl border text-xs transition ${
                    unitPrice(product, orderQty) === tier.priceUSD ? 'border-[#234c38] bg-[#edf2ea]' : 'border-slate-200 hover:bg-slate-50'
                  } disabled:opacity-45`}
                >
                  <div className="text-slate-500">{tier.minQty}+ {lang === 'vi' ? 'món' : 'items'}</div>
                  <div className="font-semibold tabular-nums text-[#234c38] text-sm mt-0.5">{formatPrice(tier.priceUSD)}</div>
                </button>
              ))}
            </div>

            {/* Qty + Action Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <div className="inline-flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white transition focus-within:border-brand-700 focus-within:ring-2 focus-within:ring-brand-700/20">
                <button type="button" aria-label={lang === 'vi' ? 'Giảm số lượng' : 'Decrease quantity'} disabled={orderQty <= 1} onClick={() => setQty(orderQty - 1)} className="px-3 py-2 font-bold hover:bg-slate-100 disabled:opacity-40">−</button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={stock || 1}
                  value={orderQty}
                  disabled={!stock}
                  aria-label={lang === 'vi' ? 'Số lượng' : 'Quantity'}
                  onChange={(e) => setQty(Math.max(1, Math.min(stock, Math.floor(Number(e.target.value) || 1))))}
                  className="shop-composite-input w-12 text-center text-sm font-bold tabular-nums focus:outline-none"
                />
                <button type="button" aria-label={lang === 'vi' ? 'Tăng số lượng' : 'Increase quantity'} disabled={orderQty >= stock} onClick={() => setQty(orderQty + 1)} className="px-3 py-2 font-bold hover:bg-slate-100 disabled:opacity-40">+</button>
              </div>
              <button
                disabled={orderQty > cartRemaining || stock <= 0}
                onClick={() => addToCart(product, orderQty, { variant: selectedVariant })}
                className="shop-button-outline flex-1"
              >
                <ShoppingBag className="w-4 h-4" />
                {t.product.addToCart}
              </button>
              <button
                onClick={handleBuyNow}
                disabled={!stock}
                className="shop-button flex-1"
              >
                {t.product.buyNow}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            {!stock ? (
              <p className="mt-3 text-sm text-slate-600">{vi ? 'Sản phẩm đã hết hàng.' : 'This item has sold out.'}</p>
            ) : orderQty > cartRemaining && (
              <p className="mt-3 text-sm text-slate-600">
                {cartRemaining
                  ? (vi ? `Bạn có thể thêm tối đa ${cartRemaining} món nữa vào giỏ.` : `You can add up to ${cartRemaining} more to your cart.`)
                  : (vi ? 'Giỏ đã có đủ số lượng hiện còn.' : 'Your cart already contains the available stock.')}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <button type="button" onClick={() => toggleWishlist(product._id)} className="shop-button-outline !min-h-9 !py-1.5 !px-3 text-xs">
                <Heart size={14} className={wishlistIds.includes(String(product._id)) ? 'fill-rose-600 text-rose-600' : ''} />
                {wishlistIds.includes(String(product._id)) ? (lang === 'vi' ? 'Đã lưu yêu thích' : 'Saved') : (lang === 'vi' ? 'Yêu thích' : 'Save')}
              </button>
              <button type="button" onClick={() => toggleCompare(product)} className="shop-button-outline !min-h-9 !py-1.5 !px-3 text-xs">
                <Scale size={14} />
                {compareItems.some((c) => c._id === product._id) ? (lang === 'vi' ? 'Đang so sánh' : 'Comparing') : (lang === 'vi' ? 'So sánh' : 'Compare')}
              </button>
              <button
                type="button"
                disabled={stock < 5}
                onClick={() => {
                  if (!requireBuyerAuth('gửi yêu cầu báo giá sỉ', 'request a wholesale quote')) return;
                  setRfqOpen(true);
                }}
                className="shop-button-outline !min-h-9 !py-1.5 !px-3 text-xs !border-amber-600 !text-amber-800 hover:!bg-amber-50 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <MessageSquareQuote size={14} />
                {vi ? 'Yêu cầu báo giá sỉ' : 'Request wholesale quote'}
              </button>
              <Link
                to={`/${lang}/messages?sellerId=${encodeURIComponent(product.sellerId)}&productId=${encodeURIComponent(product._id)}`}
                onClick={(e) => {
                  const target = `/${lang}/messages?sellerId=${encodeURIComponent(product.sellerId)}&productId=${encodeURIComponent(product._id)}`;
                  if (!requireBuyerAuth('nhắn tin trực tiếp với xưởng', 'chat with the workshop', target)) {
                    e.preventDefault();
                  }
                }}
                className="shop-button-outline !min-h-9 !py-1.5 !px-3 text-xs"
              >
                <MessageCircle size={14} />
                {lang === 'vi' ? 'Nhắn tin cho xưởng' : 'Chat with workshop'}
              </Link>
            </div>
          </div>

          {stock > 0 && (
            <section aria-labelledby="product-shipping-title" className="shop-panel space-y-3 p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="product-shipping-title" className="text-sm font-semibold text-slate-900">
                  {vi ? 'Ước tính giao hàng' : 'Delivery estimate'}
                </h2>
                <select
                  aria-label={t.common.shipTo}
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="shop-field w-auto max-w-full !min-h-9 !py-1 text-sm"
                >
                  {!countries.length && <option value={country}>{country}</option>}
                  {countries.map((market) => (
                    <option key={market.code} value={market.code}>{market.name[lang]}</option>
                  ))}
                </select>
              </div>

              {currentEstimate?.error ? (
                <div role="alert" className="space-y-1 text-sm text-slate-600">
                  <p>{vi ? 'Chưa tính được chi phí giao hàng.' : 'Delivery costs could not be estimated.'}</p>
                  <button type="button" onClick={() => setEstimateAttempt((value) => value + 1)} className="font-semibold text-brand-800 underline">
                    {vi ? 'Thử lại' : 'Retry'}
                  </button>
                </div>
              ) : estimate ? (
                <dl aria-live="polite" className="grid grid-cols-2 gap-3 border-t border-[#e3e4d9] pt-3 text-sm">
                  <div className="min-w-0">
                    <dt className="text-slate-600">{vi ? 'Phí vận chuyển' : 'Shipping'}</dt>
                    <dd className="mt-1 font-semibold tabular-nums text-slate-900">{estimateAmount(estimate.pricing.shippingFeeUSD)}</dd>
                    <dd className="mt-0.5 text-xs text-slate-600">
                      {estimate.selectedCarrier.minDays}–{estimate.selectedCarrier.maxDays} {vi ? 'ngày dự kiến' : 'estimated days'}
                    </dd>
                  </div>
                  <div className="min-w-0 text-right">
                    <dt className="text-slate-600">{vi ? 'Tổng ước tính' : 'Estimated total'}</dt>
                    <dd className="mt-1 break-words text-lg font-semibold tabular-nums text-brand-800">
                      {formatLocalAmount(estimate.pricing.totalLocal, estimate.pricing.currency)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p role="status" className="border-t border-[#e3e4d9] pt-3 text-sm text-slate-600">
                  {vi ? 'Đang ước tính chi phí…' : 'Estimating delivery…'}
                </p>
              )}

              <details className="group border-t border-[#e3e4d9] pt-2">
                <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 rounded text-sm font-semibold text-brand-800 [&::-webkit-details-marker]:hidden">
                  {vi ? 'Xem chi tiết ước tính' : 'View estimate details'}
                  <ChevronDown size={16} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
                </summary>
                {estimate && (
                  <dl className="mt-2 space-y-2 text-sm">
                    {[
                      [`${vi ? 'Tiền hàng' : 'Merchandise'} × ${orderQty}`, estimate.pricing.subtotalUSD],
                      [vi ? 'Thuế nhập khẩu ước tính' : 'Estimated import duty', estimate.pricing.importDutyUSD],
                      ['VAT / GST', estimate.pricing.vatUSD]
                    ].map(([label, amount]) => (
                      <div className="flex justify-between gap-3" key={label}>
                        <dt className="text-slate-600">{label}</dt>
                        <dd className="shrink-0 font-medium tabular-nums">{estimateAmount(amount)}</dd>
                      </div>
                    ))}
                    <div className="flex justify-between gap-3">
                      <dt className="text-slate-600">{vi ? 'Trọng lượng tính cước' : 'Chargeable weight'}</dt>
                      <dd className="shrink-0 font-medium tabular-nums">{estimate.weight.billedWeightKg} kg</dd>
                    </div>
                  </dl>
                )}
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {vi ? 'Ước tính theo cước DHL và đã gồm thuế dự kiến. Bạn có thể chọn hãng và thời điểm nộp thuế khi thanh toán.'
                    : 'This estimate uses DHL rates and includes estimated import charges. Choose your carrier and when to pay import charges at checkout.'}
                </p>
              </details>
            </section>
          )}
        </div>
      </div>

      {/* Verified Global Buyer Reviews */}
      <ProductReviews productSlug={product.slug} />

      {/* Public Product Q&A */}
      <section id="product-qa" className="shop-panel p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#1d3026]">
            {vi ? `Hỏi & Đáp về sản phẩm (${questions.length})` : `Product Q&A (${questions.length})`}
          </h2>
          <span className="text-xs text-slate-500">
            {vi ? 'Câu trả lời từ xưởng hiển thị công khai cho mọi người mua' : 'Workshop answers are visible to all buyers'}
          </span>
        </div>
        {(!user || user.role === 'customer') && (
          <form onSubmit={submitQuestion} className="flex flex-col gap-2 sm:flex-row">
            <input
              value={qaInput}
              onChange={(e) => setQaInput(e.target.value)}
              placeholder={vi ? 'Hỏi về chất liệu, đóng gói, số lượng đặt tối thiểu…' : 'Ask about materials, packaging, or minimum order quantities…'}
              className="shop-field flex-1"
            />
            <button type="submit" disabled={qaSending} className="shop-button whitespace-nowrap">
              {qaSending ? (vi ? 'Đang gửi…' : 'Posting…') : (vi ? 'Gửi câu hỏi' : 'Ask question')}
            </button>
          </form>
        )}
        {questions.length === 0 ? (
          <p className="text-sm text-slate-500">
            {vi ? 'Chưa có câu hỏi nào. Hãy là người đầu tiên hỏi xưởng!' : 'No questions yet. Be the first to ask the workshop!'}
          </p>
        ) : (
          <ul className="divide-y divide-[#e3e4d9]">
            {questions.map((q) => (
              <li key={q._id} className="py-3.5 space-y-2 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-slate-900">Q: {q.question}</p>
                  <span className="shrink-0 text-xs text-slate-400">{q.askerName}</span>
                </div>
                {q.answer ? (
                  <p className="rounded-lg border-l-2 border-[#234c38] bg-[#f7f8f4] px-3 py-2 text-xs text-slate-700">
                    <strong className="text-[#1d3026]">{q.answeredByName || product.sellerName}:</strong> {q.answer}
                  </p>
                ) : (
                  <p className="text-xs italic text-slate-400">
                    {vi ? 'Đang chờ xưởng phản hồi…' : 'Awaiting workshop response…'}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Recently Viewed Strip */}
      {recentlyViewed?.filter((p) => p._id !== product._id).length > 0 && (
        <section>
          <h2 className="shop-title text-2xl sm:text-3xl mb-4">
            {lang === 'vi' ? 'Sản phẩm vừa xem' : 'Recently viewed'}
          </h2>
          <div className="shop-product-grid">
            {recentlyViewed.filter((p) => p._id !== product._id).slice(0, 4).map((p) => (
              <ProductCard key={p._id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* RFQ Modal */}
      {rfqOpen && (
        <ModalDialog onClose={() => !rfqSending && setRfqOpen(false)} aria-labelledby="product-rfq-title" className="portal-modal max-w-md">
          <form onSubmit={submitRfq} className="space-y-4 p-4 text-sm sm:p-6">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 id="product-rfq-title" className="text-lg font-semibold text-slate-900">
                {vi ? 'Yêu cầu báo giá sỉ' : 'Request a wholesale quote'}
              </h2>
              <button type="button" data-initial-focus aria-label={lang === 'vi' ? 'Đóng' : 'Close'} disabled={rfqSending} onClick={() => setRfqOpen(false)} className="rounded-lg p-2 text-slate-500 hover:text-slate-800"><X size={18} aria-hidden="true" /></button>
            </div>
            {!user ? (
              <div className="space-y-3 text-slate-600">
                <p>{vi ? 'Vui lòng đăng nhập để gửi yêu cầu báo giá trực tiếp tới xưởng.' : 'Please sign in to request a quote directly from the workshop.'}</p>
                <Link to={`/${lang}/auth`} className="shop-button w-full">{lang === 'vi' ? 'Đăng nhập' : 'Sign in'}</Link>
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-500">{product.name[lang]} · {product.sellerName}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">{lang === 'vi' ? 'Số lượng (tối thiểu 5)' : 'Qty (min 5)'}</label>
                    <input type="number" min={5} max={200} required value={rfqForm.requestedQty} onChange={(e) => setRfqForm({ ...rfqForm, requestedQty: e.target.value })} className="shop-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">{lang === 'vi' ? 'Giá mong muốn ($/sp)' : 'Target $/unit'}</label>
                    <input type="number" step="0.5" min={0} value={rfqForm.targetUnitPriceUSD} onChange={(e) => setRfqForm({ ...rfqForm, targetUnitPriceUSD: e.target.value })} placeholder={String(Number((product.priceUSD * 0.8).toFixed(2)))} className="shop-field" />
                  </div>
                </div>
                <div>
                  <label htmlFor="quote-import-charges" className="block text-xs font-bold mb-1">{vi ? 'Thuế nhập khẩu' : 'Import charges'}</label>
                  <select id="quote-import-charges" value={rfqForm.incoterms} onChange={(e) => setRfqForm({ ...rfqForm, incoterms: e.target.value })} className="shop-field">
                    <option value="DDP">{t.shippingTerms.DDP}</option>
                    <option value="DAP">{t.shippingTerms.DAP}</option>
                  </select>
                  <span className="text-xs text-slate-600">{lang === 'vi' ? 'FOB cần thỏa thuận riêng với xưởng.' : 'Arrange FOB directly with the workshop.'}</span>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">{lang === 'vi' ? 'Yêu cầu đóng gói / logo riêng' : 'Packing / customization notes'}</label>
                  <textarea rows={3} value={rfqForm.notes} onChange={(e) => setRfqForm({ ...rfqForm, notes: e.target.value })} className="shop-field min-h-[4.5rem] py-2" />
                </div>
                {rfqError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">{rfqError}</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" disabled={rfqSending} onClick={() => setRfqOpen(false)} className="shop-button-outline">{lang === 'vi' ? 'Hủy' : 'Cancel'}</button>
                  <button type="submit" disabled={rfqSending} className="shop-button">{rfqSending ? (vi ? 'Đang gửi…' : 'Sending…') : (vi ? 'Gửi yêu cầu' : 'Send request')}</button>
                </div>
              </>
            )}
          </form>
        </ModalDialog>
      )}

      {/* Related products */}
      {related.length > 0 && (
        <section>
          <h2 className="text-xl font-extrabold text-slate-900 mb-4">
            {vi ? 'Sản phẩm liên quan' : 'Related products'}
          </h2>
          <div className="shop-product-grid">
            {related.map((p) => (
              <ProductCard key={p._id} product={p} />
            ))}
          </div>
        </section>
      )}

      {lightboxOpen && (
        <ImageLightbox
          images={product.images?.length ? product.images : [getFallbackProductImage(product.category)]}
          initialIndex={imageIndex}
          alt={title}
          lang={lang}
          returnFocusRef={zoomTrigger}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
