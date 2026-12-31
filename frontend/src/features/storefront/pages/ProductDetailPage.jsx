import React, { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  ShieldCheck,
  Scale,
  Box,
  Store,
  Calculator,
  Truck,
  ShoppingBag,
  ArrowRight,
  CheckCircle2,
  Heart,
  MessageCircle,
  MessageSquareQuote,
  X,
  ZoomIn
} from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, getFallbackProductImage } from '../../../utils/api.js';
import ProductCard from '../components/ProductCard.jsx';
import ProductReviews from '../components/ProductReviews.jsx';
import ProductQA from '../components/ProductQA.jsx';
import ImageLightbox from '../components/ImageLightbox.jsx';
import { quantityLimit, unitPrice } from '../cartPricing.js';

export default function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const {
    user, requireBuyerAuth, lang, t, country, setCountry, countries, currency, formatPrice, cart,
    addToCart, trackEvent, syncSeoHead, wishlistIds, toggleWishlist, compareItems,
    toggleCompare, recentlyViewed, recordRecentlyViewed, showToast
  } = useStorefront();

  const [rfqOpen, setRfqOpen] = useState(false);
  const [rfqForm, setRfqForm] = useState({ requestedQty: 20, targetUnitPriceUSD: '', incoterms: 'DDP', notes: '' });
  const [rfqSending, setRfqSending] = useState(false);

  const [product, setProduct] = useState(null);
  const [related, setRelated] = useState([]);
  const [qty, setQty] = useState(1);
  const [carrierCode, setCarrierCode] = useState('DHL');
  const [estimate, setEstimate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [estimateStatus, setEstimateStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [imageIndex, setImageIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const stock = quantityLimit(product?.stock);
  const available = Math.max(0, stock - (cart.find((item) => item.productId === product?._id)?.qty || 0));
  const orderQty = Math.max(1, Math.min(qty, available || stock));

  useEffect(() => {
    setLoading(true);
    const controller = new AbortController();
    setError(null);
    setQty(1);
    setImageIndex(0);
    apiRequest(`/api/products/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then((d) => {
        setProduct(d.product);
        setRelated(d.related || []);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setProduct(null);
          setError(err.status === 404 ? 'missing' : 'failed');
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [slug, attempt]);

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
      showToast(lang === 'vi' ? 'Đã gửi yêu cầu báo giá sỉ (RFQ) tới xưởng.' : 'Wholesale RFQ sent to the workshop.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRfqSending(false);
    }
  };

  // Live Landed Cost Estimation whenever qty / country / carrier / currency changes!
  useEffect(() => {
    if (loading || !product || !available) return;
    const controller = new AbortController();
    setEstimate(null);
    setEstimateStatus('loading');
    apiRequest('/api/pricing/estimate', {
      method: 'POST',
      signal: controller.signal,
      body: {
        items: [{ productId: product._id, qty: orderQty }],
        countryCode: country,
        carrierCode,
        currency
      }
    })
      .then((q) => {
        setEstimate(q);
        setEstimateStatus('ready');
        trackEvent('shipping_estimated', {
          productId: product._id,
          category: product.category,
          cartValueUSD: q.pricing.subtotalUSD,
          shippingFeeUSD: q.pricing.shippingFeeUSD,
          shippingRatio: q.pricing.shippingToOrderRatio
        });
      })
      .catch((err) => { if (err.name !== 'AbortError') setEstimateStatus('error'); });
    return () => controller.abort();
  }, [product, loading, available, orderQty, country, carrierCode, currency, trackEvent]);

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
  const desc = lang === 'vi' ? product.description.vi : product.description.en;
  const volWeight = Number(
    ((product.dimensionsCm.length * product.dimensionsCm.width * product.dimensionsCm.height) / 5000).toFixed(2)
  );

  const handleBuyNow = () => {
    if (addToCart(product, orderQty)) navigate(`/${lang}/checkout`);
  };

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

      <div className="grid lg:grid-cols-12 gap-8">
        {/* Left: Image & Specs */}
        <div className="lg:col-span-6 space-y-4">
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

          <div className="card-glass p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-slate-400">{t.product.hsCode}</div>
              <div className="font-mono font-bold text-slate-900 mt-0.5">{product.hsCode}</div>
            </div>
            <div>
              <div className="text-slate-400">{t.product.weight}</div>
              <div className="font-bold text-slate-900 mt-0.5 inline-flex items-center gap-1">
                <Scale className="w-3.5 h-3.5 text-brand-600" /> {product.weightKg} kg
              </div>
            </div>
            <div>
              <div className="text-slate-400">{t.product.volumetric}</div>
              <div className="font-bold text-slate-900 mt-0.5 inline-flex items-center gap-1">
                <Box className="w-3.5 h-3.5 text-amber-600" /> {volWeight} kg
              </div>
            </div>
            <div>
              <div className="text-slate-400">{t.product.dimensions}</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {product.dimensionsCm.length}×{product.dimensionsCm.width}×{product.dimensionsCm.height} cm
              </div>
            </div>
          </div>

          <div className="card-glass p-5 space-y-2">
            <h3 className="font-bold text-slate-900 text-sm">
              {lang === 'vi' ? 'Mô tả sản phẩm & Tiêu chuẩn đóng gói xuất khẩu' : 'Product Specification & Export Packing'}
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">{desc}</p>
          </div>
        </div>

        {/* Right: Pricing, Micro-B2B Tiers & Live Landed Cost Estimator */}
        <div className="lg:col-span-6 space-y-5">
          <div>
            <Link
              to={`/${lang}/workshops/${product.sellerId}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 bg-brand-50 px-2.5 py-1 rounded-full mb-2 hover:bg-brand-100"
            >
              <Store className="w-3.5 h-3.5" />
              {product.sellerName} • {product.originProvince}, Vietnam
            </Link>
            <h1 className="shop-title text-4xl sm:text-5xl">{title}</h1>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="text-3xl font-extrabold text-brand-700">
                {formatPrice(unitPrice(product, orderQty))}
              </span>
              {currency !== 'USD' && (
                <span className="text-sm text-slate-400">
                  (${unitPrice(product, orderQty).toFixed(2)} USD)
                </span>
              )}
              <span className="ml-auto text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                {t.product.stock}: {product.stock}
              </span>
            </div>
          </div>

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
                  disabled={tier.minQty > available}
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
                  min={1}
                  max={available || 1}
                  value={orderQty}
                  disabled={!available}
                  aria-label={lang === 'vi' ? 'Số lượng' : 'Quantity'}
                  onChange={(e) => setQty(Math.max(1, Math.min(available, Math.floor(Number(e.target.value) || 1))))}
                  className="shop-composite-input w-14 text-center text-sm font-bold focus:outline-none"
                />
                <button type="button" aria-label={lang === 'vi' ? 'Tăng số lượng' : 'Increase quantity'} disabled={orderQty >= available} onClick={() => setQty(orderQty + 1)} className="px-3 py-2 font-bold hover:bg-slate-100 disabled:opacity-40">+</button>
              </div>
              <button
                disabled={!available}
                onClick={() => addToCart(product, orderQty)}
                className="shop-button-outline flex-1"
              >
                <ShoppingBag className="w-4 h-4" />
                {t.product.addToCart}
              </button>
              <button
                onClick={handleBuyNow}
                disabled={!available}
                className="shop-button flex-1"
              >
                {t.product.buyNow}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
            {!available && <p className="mt-3 text-sm text-slate-600">{stock ? (lang === 'vi' ? 'Bạn đã thêm hết số lượng có thể mua.' : 'You have the available quantity in your cart.') : (lang === 'vi' ? 'Sản phẩm đã hết hàng.' : 'This item has sold out.')}</p>}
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
                onClick={() => {
                  if (!requireBuyerAuth('gửi yêu cầu báo giá sỉ (RFQ)', 'request a wholesale quote (RFQ)')) return;
                  setRfqOpen(true);
                }}
                className="shop-button-outline !min-h-9 !py-1.5 !px-3 text-xs !border-amber-600 !text-amber-800 hover:!bg-amber-50"
              >
                <MessageSquareQuote size={14} />
                {lang === 'vi' ? 'Yêu cầu báo giá sỉ (RFQ)' : 'Request Wholesale Quote'}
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

          {/* Live Landed Cost Estimator */}
          <div className="shop-panel p-5 bg-[#f7f9f5] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
                <Calculator className="w-4 h-4 text-[#234c38]" />
                {t.product.landedEstimator}
              </div>
              <select
                aria-label={t.common.shipTo}
                value={country}
                onChange={(e) => setCountry(e.target.value, true)}
                className="text-xs font-medium border border-[#cbd2c8] rounded-lg px-2.5 py-1.5 bg-white text-[#1d3026]"
              >
                {countries.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {lang === 'vi' ? c.name.vi : c.name.en}
                  </option>
                ))}
              </select>
            </div>

            {available > 0 && estimateStatus !== 'ready' && <p role="status" className="text-sm text-slate-600">{estimateStatus === 'loading' ? t.common.loading : (lang === 'vi' ? 'Chưa tính được phí giao hàng.' : 'A shipping estimate is unavailable.')}</p>}
            {available > 0 && estimate && (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {estimate.carriers.map((c) => (
                    <button
                      key={c.code}
                      onClick={() => setCarrierCode(c.code)}
                      className={`p-2.5 rounded-xl border text-left text-xs transition ${
                        carrierCode === c.code
                          ? 'border-[#234c38] bg-[#234c38] text-white'
                          : 'border-[#d9e0d5] bg-white hover:border-[#234c38]'
                      }`}
                    >
                      <div className="font-semibold">{c.code}</div>
                      <div className={`text-xs ${carrierCode === c.code ? 'text-[#d8e6dc]' : 'text-slate-500'}`}>
                        {c.minDays}–{c.maxDays} {lang === 'vi' ? 'ngày' : 'days'}
                      </div>
                      <div className="font-semibold tabular-nums mt-1">
                        {c.feeUSD === 0 ? (lang === 'vi' ? 'Miễn phí' : 'Free') : formatPrice(c.feeUSD)}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5 text-xs border-t border-[#dde3d7] pt-3">
                  <div className="flex flex-wrap justify-between gap-2 text-slate-600">
                    <span>
                      {lang === 'vi' ? 'Trọng lượng tính cước' : 'Chargeable weight'} (
                      {estimate.weight.isVolumetricApplied
                        ? (lang === 'vi' ? 'quy đổi' : 'volumetric')
                        : (lang === 'vi' ? 'thực tế' : 'actual')}):
                    </span>
                    <strong className="text-slate-900 tabular-nums">
                      {estimate.weight.billedWeightKg} kg ({lang === 'vi' ? 'thực' : 'actual'} {estimate.weight.actualWeightKg} kg / {lang === 'vi' ? 'quy đổi' : 'vol'} {estimate.weight.volumetricWeightKg} kg)
                    </strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>{lang === 'vi' ? 'Tiền hàng' : 'Merchandise Subtotal'} (×{orderQty}):</span>
                    <strong className="text-slate-900">{formatPrice(estimate.pricing.subtotalUSD)}</strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {lang === 'vi' ? 'Phí vận chuyển quốc tế' : 'International Freight'} ({estimate.selectedCarrier.name}):
                    </span>
                    <strong className="text-slate-900">{formatPrice(estimate.pricing.shippingFeeUSD)}</strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>
                      {lang === 'vi' ? 'Thuế nhập khẩu' : 'Import Duty'} (HS {product.hsCode}):
                    </span>
                    <span className={estimate.tax.aboveDeMinimis ? 'font-bold text-amber-700' : 'font-bold text-emerald-700'}>
                      {estimate.tax.aboveDeMinimis
                        ? formatPrice(estimate.pricing.importDutyUSD)
                        : `${formatPrice(0)} (${t.product.dutyFree} ≤ $${estimate.tax.deMinimisUSD})`}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>VAT / GST ({(estimate.tax.vatRate * 100).toFixed(1)}%):</span>
                    <strong className="text-slate-900">{formatPrice(estimate.pricing.vatUSD)}</strong>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t border-slate-200 text-sm">
                    <span className="font-extrabold text-slate-900">
                      {lang === 'vi' ? 'Tổng Landed Cost (DDP)' : 'Total Estimated Landed Cost (DDP)'}:
                    </span>
                    <span className="text-lg font-extrabold text-brand-700">
                      {formatPrice(estimate.pricing.totalUSD)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-white rounded-xl p-2.5 border border-slate-200 text-slate-600">
                  <span className="inline-flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-brand-600" />
                    {t.product.estDelivery}: <strong>{estimate.selectedCarrier.minDays}–{estimate.selectedCarrier.maxDays} days</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    {t.product.avgCustoms}: <strong>{estimate.selectedCarrier.avgCustomsHours}h</strong>
                  </span>
                  <span className="inline-flex items-center gap-1 text-brand-700 font-semibold">
                    <ShieldCheck className="w-3.5 h-3.5" /> RSA-2048 Invoice PDF
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Verified Global Buyer Reviews */}
      <ProductReviews productSlug={product.slug} />

      {/* Product Q&A with Workshop */}
      <ProductQA productSlug={product.slug} />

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
        <div role="dialog" aria-modal="true" aria-label={lang === 'vi' ? 'Yêu cầu báo giá sỉ' : 'Wholesale Quote Request'} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={submitRfq} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4 text-sm">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-lg font-extrabold text-slate-900">
                {lang === 'vi' ? 'Yêu cầu báo giá sỉ (RFQ)' : 'Wholesale Quote Request (RFQ)'}
              </h3>
              <button type="button" onClick={() => setRfqOpen(false)} className="p-1 text-slate-500 hover:text-slate-800"><X size={18} /></button>
            </div>
            {!user ? (
              <div className="space-y-3 text-slate-600">
                <p>{lang === 'vi' ? 'Vui lòng đăng nhập để gửi yêu cầu báo giá trực tiếp tới xưởng.' : 'Please sign in to send an RFQ directly to the workshop.'}</p>
                <Link to={`/${lang}/auth`} className="shop-button w-full">{lang === 'vi' ? 'Đăng nhập' : 'Sign in'}</Link>
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-500">{product.name[lang]} · {product.sellerName}</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold mb-1">{lang === 'vi' ? 'Số lượng (tối thiểu 5)' : 'Qty (min 5)'}</label>
                    <input type="number" min={5} required value={rfqForm.requestedQty} onChange={(e) => setRfqForm({ ...rfqForm, requestedQty: e.target.value })} className="shop-field" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">{lang === 'vi' ? 'Giá mong muốn ($/sp)' : 'Target $/unit'}</label>
                    <input type="number" step="0.5" min={0} value={rfqForm.targetUnitPriceUSD} onChange={(e) => setRfqForm({ ...rfqForm, targetUnitPriceUSD: e.target.value })} placeholder={String(Number((product.priceUSD * 0.8).toFixed(2)))} className="shop-field" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Incoterms</label>
                  <select value={rfqForm.incoterms} onChange={(e) => setRfqForm({ ...rfqForm, incoterms: e.target.value })} className="shop-field">
                    <option value="DDP">DDP (Delivered Duty Paid)</option>
                    <option value="DAP">DAP (Delivered At Place)</option>
                    <option value="FOB">FOB (Free On Board Vietnam)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">{lang === 'vi' ? 'Yêu cầu đóng gói / logo riêng' : 'Packing / customization notes'}</label>
                  <textarea rows={3} value={rfqForm.notes} onChange={(e) => setRfqForm({ ...rfqForm, notes: e.target.value })} className="shop-field min-h-[4.5rem] py-2" />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setRfqOpen(false)} className="shop-button-outline">{lang === 'vi' ? 'Hủy' : 'Cancel'}</button>
                  <button type="submit" disabled={rfqSending} className="shop-button">{rfqSending ? (lang === 'vi' ? 'Đang gửi…' : 'Sending…') : (lang === 'vi' ? 'Gửi RFQ' : 'Send RFQ')}</button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {/* Related products */}
      {related.length > 0 && (
        <section>
          <h2 className="text-xl font-extrabold text-slate-900 mb-4">
            {lang === 'vi' ? 'Sản phẩm cùng nhóm mã HS' : 'Related Export Products'}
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
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
