import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, CreditCard, FileDown, QrCode, Truck } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import { formatLocalAmount, quantityLimit } from '../cartPricing.js';
import FreeShippingBar from '../components/FreeShippingBar.jsx';

const RouteMap = lazy(() => import('../components/RouteMap.jsx'));

const addressFields = [
  ['fullName', 'Họ và tên', 'Full name', 'name', 'text'],
  ['phone', 'Số điện thoại', 'Phone number', 'tel', 'tel'],
  ['street', 'Địa chỉ nhận hàng', 'Street address', 'street-address', 'text'],
  ['city', 'Tỉnh / thành phố', 'City', 'address-level2', 'text'],
  ['postalCode', 'Mã bưu chính', 'Postal code', 'postal-code', 'text']
];

function checkoutPreferences() {
  try {
    return JSON.parse(sessionStorage.getItem('vb_checkout_preferences') || '{}') || {};
  } catch {
    return {};
  }
}

function defaultDeliveryAddress(user, market = '') {
  const saved = user?.savedAddresses?.filter((address) => !market || address.country === market) || [];
  const profile = user?.shippingAddress;
  return saved.find((address) => address.isDefault) || saved[0] ||
    ((!market || (profile?.country || user?.country) === market) ? profile : undefined);
}

export default function CheckoutPage() {
  const [searchParams] = useSearchParams();
  if (searchParams.has('buyNow')) {
    const slug = searchParams.get('buyNow');
    const quantity = searchParams.get('qty');
    return <BuyNowCheckout key={JSON.stringify([slug, quantity])} slug={slug} quantity={quantity} />;
  }
  if (searchParams.has('inquiryId')) {
    const id = searchParams.get('inquiryId');
    return <InquiryCheckout key={id} id={id} />;
  }
  return <CheckoutForm />;
}

function InquiryCheckout({id}) {
  const {user,lang,t} = useStorefront();
  const [inquiry,setInquiry] = useState(null);
  const [failed,setFailed] = useState(false);
  const vi = lang === 'vi';
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    apiRequest('/api/inquiries/mine', {signal:controller.signal}).then(({inquiries}) => {
      if (controller.signal.aborted) return;
      const match = inquiries.find(i => i._id === id && i.status === 'accepted' && ['DDP','DAP'].includes(i.incoterms));
      if (match) setInquiry(match);
      else setFailed(true);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id,user?.id]);
  if (!user || failed) return (
    <div className="shop-container py-12">
      <p role="alert">{vi ? 'Vui lòng kiểm tra lại báo giá trong Đơn hàng.' : 'Check this quote in My orders.'}</p>
      <Link className="shop-button mt-4" to={'/'+lang+'/orders'}>{t.nav.orders}</Link>
    </div>
  );
  return inquiry ? <CheckoutForm inquiry={inquiry} /> : <p role="status" className="shop-container py-12">{t.common.loading}</p>;
}

function BuyNowCheckout({ slug, quantity }) {
  const { lang, t } = useStorefront();
  const vi = lang === 'vi';
  const qty = Number(quantity);
  const validSlug = /^[a-z0-9-]+$/.test(slug || '');
  const valid = validSlug && /^[1-9]\d*$/.test(quantity || '') && qty <= quantityLimit();
  const [product, setProduct] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    setError('');
    apiRequest(`/api/products/${encodeURIComponent(slug)}`, { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setProduct(data.product); })
      .catch((err) => { if (!controller.signal.aborted) setError(err.status === 404 ? 'missing' : 'failed'); });
    return () => controller.abort();
  }, [slug, valid, attempt]);

  if (valid && product) return <CheckoutForm buyNowItem={{ productId: product._id, slug: product.slug, name: product.name, qty }} />;
  const productPath = validSlug && error !== 'missing' ? `/${lang}/products/${encodeURIComponent(slug)}` : '';

  return (
    <div className="shop-container space-y-4 py-12 text-center">
      <h1 className="shop-title text-4xl">{vi ? 'Thanh toán mua ngay' : 'Buy now checkout'}</h1>
      {valid && !error ? (
        <p role="status" className="text-sm text-slate-600">{t.common.loading}</p>
      ) : (
        <>
          <p role="alert" className="text-sm text-slate-600">
            {error === 'failed'
              ? (vi ? 'Chưa tải được sản phẩm. Vui lòng thử lại.' : 'The product could not be loaded. Please try again.')
              : (vi ? 'Sản phẩm hoặc số lượng mua ngay không còn hợp lệ.' : 'This product or quantity is no longer available for buy now.')}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {error === 'failed' && <button type="button" onClick={() => setAttempt((value) => value + 1)} className="shop-button-outline">{vi ? 'Thử lại' : 'Retry'}</button>}
            <Link to={productPath || `/${lang}/catalog`} className="shop-button">
              {productPath ? (vi ? 'Về trang sản phẩm' : 'Back to product') : (vi ? 'Xem danh mục' : 'Browse products')}
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

function CheckoutForm({ buyNowItem, inquiry }) {
  const { user, lang, t, country:market, setCountry, countries, currency, cart, selectedCartItems, removeCartItems, utm, affiliateCode, sessionId, trackEvent } = useStorefront();
  const vi = lang === 'vi';
  const prefix = `/${lang}`;
  const { search } = useLocation();
  const isBuyNow = Boolean(buyNowItem);
  const acceptedInquiryId = inquiry?._id;
  const country = inquiry?.destinationCountry || market;
  const checkoutItems = inquiry ? [{
    productId:inquiry.productId, qty:inquiry.requestedQty, name:{vi:inquiry.productName,en:inquiry.productName}
  }] : isBuyNow ? [buyNowItem] : selectedCartItems;
  const backPath = inquiry ? prefix + '/orders' : isBuyNow ? `${prefix}/products/${encodeURIComponent(buyNowItem.slug)}` : `${prefix}/cart`;
  const backState = isBuyNow ? { quantity: buyNowItem.qty } : undefined;

  const [preferences] = useState(checkoutPreferences);
  const [carrierCode, setCarrierCode] = useState(isBuyNow ? 'DHL' : preferences.carrierCode || 'DHL');
  const [incoterms, setIncoterms] = useState(inquiry?.incoterms || (!isBuyNow && preferences.incoterms === 'DAP' ? 'DAP' : 'DDP'));
  const [voucherInput, setVoucherInput] = useState(() => sessionStorage.getItem('vb_campaign_voucher') || preferences.voucherCode || '');
  const [voucherCode, setVoucherCode] = useState(voucherInput);
  const [availableVouchers, setAvailableVouchers] = useState([]);
  const [provider, setProvider] = useState(preferences.provider === 'vietqr_dynamic' ? 'vietqr_dynamic' : 'stripe_sandbox');
  const [attempt, setAttempt] = useState(0);
  const [pricing, setPricing] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [completed, setCompleted] = useState(null);
  const [retryingDoc, setRetryingDoc] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const submitLock = useRef(false);
  const checkoutTracked = useRef(false);
  const completedRef = useRef(false);
  const latestQuoteRef = useRef(null);
  const idempotencyKeyRef = useRef(`idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
  const [address, setAddress] = useState(() => addressFor(country));
  function addressFor(code, source = defaultDeliveryAddress(user, code)) {
    return {
      country:code, fullName:source?.fullName || user?.name || '', street:source?.street || '',
      city:source?.city || '', postalCode:source?.postalCode || '', phone:source?.phone || ''
    };
  }
  function selectAddress(src) {
    const code = src.country || user.country;
    if (!code || (inquiry && code !== country)) return;
    setAddress(addressFor(code, src));
    if (!inquiry && code !== country) setCountry(code);
  }
  // Changing market from either header or checkout must discard incompatible fields.
  if (address.country !== country) setAddress(addressFor(country));

  const request = JSON.stringify({
    items: checkoutItems.map(({ productId, qty }) => ({ productId, qty })),
    countryCode: country,
    carrierCode,
    currency,
    voucherCode: acceptedInquiryId ? '' : voucherCode,
    incoterms,
    provider,
    ...(acceptedInquiryId ? { acceptedInquiryId } : {})
  });
  const userId = user?.id;
  const requestKey = JSON.stringify([userId || null, request, attempt]);
  const currentPricing = pricing?.key === requestKey ? pricing : null;
  const quote = currentPricing?.quote;
  const stockIssue = currentPricing?.stockIssue || quote?.items.find((item) => item.qty > item.stock);

  useEffect(() => {
    if (inquiry) return;
    if (completed) {
      sessionStorage.removeItem('vb_checkout_preferences');
      return;
    }
    sessionStorage.setItem('vb_checkout_preferences', JSON.stringify({ carrierCode, incoterms, voucherCode, provider }));
  }, [carrierCode, incoterms, voucherCode, provider, completed]);

  useEffect(() => {
    if (completed || checkoutItems.length === 0) return;
    const controller = new AbortController();
    const path = userId ? '/api/orders/prepare-payment' : '/api/pricing/estimate';
    apiRequest(path, { method: 'POST', body: request, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setPricing({ key: requestKey, quote: userId ? data.quote : data, payment: userId ? data : null });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setPricing({ key: requestKey, error: err.message, stockIssue: err.stockIssue || null });
      });
    return () => controller.abort();
  }, [completed, checkoutItems.length, request, requestKey, userId]);

  useEffect(() => {
    completedRef.current = Boolean(completed);
    latestQuoteRef.current = quote || null;
  }, [completed, quote]);

  useEffect(() => {
    idempotencyKeyRef.current = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }, [request]);

  useEffect(() => {
    apiRequest('/api/pricing/vouchers')
      .then((d) => setAvailableVouchers(d.vouchers || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!quote || checkoutTracked.current) return;
    checkoutTracked.current = true;
    trackEvent('begin_checkout', {
      category: quote.items[0]?.category,
      cartValueUSD: quote.pricing.subtotalUSD,
      shippingFeeUSD: quote.pricing.shippingFeeUSD,
      shippingRatio: quote.pricing.shippingToOrderRatio,
      hasShippingQuote: true
    });
  }, [quote, trackEvent]);

  // Track real cart abandonment if shopper leaves checkout without placing order
  useEffect(() => {
    return () => {
      if (inquiry || isBuyNow || completedRef.current || !latestQuoteRef.current) return;
      const q = latestQuoteRef.current;
      try {
        fetch('/api/marketing/events', {
          method: 'POST',
          keepalive: true,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId,
            eventType: 'cart_abandoned',
            path: window.location.pathname,
            category: q.items[0]?.category || 'handicrafts',
            country,
            currency,
            cartValueUSD: q.pricing.subtotalUSD,
            shippingFeeUSD: q.pricing.shippingFeeUSD,
            shippingRatio: q.pricing.shippingToOrderRatio,
            hasShippingQuote: true,
            utmSource: utm.source,
            utmMedium: utm.medium,
            utmCampaign: utm.campaign
          })
        }).catch(() => {});
      } catch {
        // non-blocking
      }
    };
  }, [isBuyNow, country, currency, sessionId, utm.campaign, utm.medium, utm.source]);

  const placeOrder = async (event) => {
    event.preventDefault();
    if (submitLock.current || !currentPricing?.payment || stockIssue) return;
    if (address.country !== country) return;
    const shippingAddress = Object.fromEntries(Object.entries(address).map(([key, value]) => [key, value.trim()]));
    if (Object.values(shippingAddress).some((value) => !value)) {
      setOrderError(vi ? 'Vui lòng điền đầy đủ thông tin nhận hàng.' : 'Please fill in all delivery details.');
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setOrderError('');
    const { orderRef, timestamp, hmacSignature, serverTotalUSD } = currentPricing.payment;
    try {
      const response = await apiRequest('/api/orders/checkout', {
        method: 'POST',
        body: {
          ...JSON.parse(request),
          shippingAddress,
          orderRef,
          timestamp,
          hmacSignature,
          idempotencyKey: idempotencyKeyRef.current,
          affiliateCode,
          clientClaimedTotalUSD: serverTotalUSD,
          utm,
          sessionId,
          language: lang
        }
      });
      sessionStorage.removeItem('vb_campaign_voucher');
      setCompleted(response);
      if (!isBuyNow && !inquiry) removeCartItems(checkoutItems.map((i) => i.productId));
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (err) {
      if (err.code === 'PAYMENT_INTEGRITY_FAILED') {
        setAttempt((value) => value + 1);
        setOrderError(vi ? 'Chi phí đã thay đổi. Hãy kiểm tra tổng mới trước khi đặt hàng.' : 'Costs have changed. Review the refreshed total before placing the order.');
      } else {
        setOrderError(err.message);
      }
    } finally {
      setSubmitting(false);
      submitLock.current = false;
    }
  };

  const retryCompletedDocuments = async () => {
    if (!completed?.order?._id || retryingDoc) return;
    setRetryingDoc(true);
    try {
      const refreshed = await apiRequest(`/api/orders/${completed.order._id}/retry-post-actions`, { method: 'POST' });
      setCompleted((prev) => ({
        ...(prev || {}),
        ...refreshed
      }));
    } catch {
      // Keep pending state visible so buyer can retry again
    } finally {
      setRetryingDoc(false);
    }
  };

  if (completed) {
    const { order, customsDocument, postCheckoutStatus } = completed;
    const docNumber = customsDocument?.docNumber || (postCheckoutStatus?.documentStatus === 'ready' ? order.documentNumber : '');
    const docPending = !docNumber;
    return (
      <div className="shop-container py-10">
        <section className="shop-panel mx-auto max-w-2xl p-6 sm:p-10">
          <CheckCircle2 size={36} className="mb-4 text-brand-700" aria-hidden="true" />
          <h1 className="shop-title text-4xl">{vi ? 'Đặt hàng thành công' : 'Order placed'}</h1>
          <p className="mt-3 text-sm text-slate-600">{order.orderNumber} · {order.destinationCountry} · {order.carrierName}</p>
          <p className="mt-4 text-lg font-bold">{formatLocalAmount(order.totalLocal ?? order.totalUSD, order.currency, lang)}</p>
          {docPending && (
            <div role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950 space-y-2">
              <div className="font-bold">
                {vi ? 'Đơn hàng đã được ghi nhận — Đang tạo chứng từ hải quan' : 'Order received — Generating customs documents'}
              </div>
              <p className="text-xs text-amber-900">
                {vi
                  ? 'Bạn không cần đặt lại đơn. Hệ thống đang hoàn tất hóa đơn ký số RSA-2048 và lịch email xác nhận.'
                  : 'No need to reorder. Our server is finalizing your RSA-2048 customs invoice and confirmation email.'}
              </p>
              <button
                type="button"
                disabled={retryingDoc}
                onClick={retryCompletedDocuments}
                className="shop-button-outline !py-1.5 text-xs"
              >
                {retryingDoc
                  ? (vi ? 'Đang kiểm tra lại…' : 'Checking status…')
                  : (vi ? 'Tải lại trạng thái chứng từ' : 'Refresh document status')}
              </button>
            </div>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <Link to={`${prefix}/orders?order=${encodeURIComponent(order.orderNumber)}`} className="shop-button">{vi ? 'Theo dõi đơn' : 'Track order'}</Link>
            {docNumber && (
              <>
                <a href={`/api/documents/${docNumber}/pdf`} className="shop-button-outline"><FileDown size={16} /> {vi ? 'Tải chứng từ' : 'Download documents'}</a>
                <Link to={`${prefix}/verify/${docNumber}`} className="shop-button-outline">{t.nav.verify}</Link>
              </>
            )}
          </div>
        </section>
      </div>
    );
  }

  if (!checkoutItems.length) {
    return (
      <div className="shop-container py-12 text-center space-y-4">
        <h1 className="shop-title text-4xl">
          {cart.length > 0
            ? (vi ? 'Chưa có sản phẩm nào được chọn để thanh toán' : 'No items selected for checkout')
            : (vi ? 'Giỏ hàng đang trống' : 'Your cart is empty')}
        </h1>
        <Link to={cart.length > 0 ? `${prefix}/cart` : `${prefix}/catalog`} className="shop-button">
          {cart.length > 0 ? (vi ? 'Quay lại chọn sản phẩm trong giỏ' : 'Back to cart to select items') : (vi ? 'Xem sản phẩm' : 'Browse products')}
        </Link>
      </div>
    );
  }

  const voucherRejected = voucherCode && quote && !quote.appliedVoucher;
  const qr = currentPricing?.payment?.vietQr;
  const quotePrice = (amountUSD) => formatLocalAmount(amountUSD * quote.pricing.exchangeRate, quote.pricing.currency, lang);
  const summary = quote && [
    [vi ? 'Tiền hàng' : 'Merchandise', quote.pricing.subtotalUSD],
    [vi ? 'Phí vận chuyển' : 'Shipping', quote.pricing.shippingFeeUSD],
    ...(incoterms === 'DDP' ? [[vi ? 'Thuế nhập khẩu ước tính' : 'Estimated duty', quote.pricing.importDutyUSD], ['VAT / GST', quote.pricing.vatUSD]] : []),
    ...(quote.pricing.discountUSD ? [[vi ? 'Ưu đãi' : 'Discount', -quote.pricing.discountUSD]] : [])
  ];

  return (
    <div className="shop-container py-8 sm:py-12">
      <Link to={backPath} state={backState} className="mb-5 inline-flex items-center gap-1 text-sm font-bold text-brand-800 hover:underline">
        <ChevronLeft size={16} aria-hidden="true" /> {inquiry ? t.nav.orders : isBuyNow ? (vi ? 'Về trang sản phẩm' : 'Back to product') : (vi ? 'Về giỏ hàng' : 'Back to cart')}
      </Link>
      <h1 className="shop-title mb-6 text-4xl sm:text-5xl">
        {isBuyNow ? (vi ? 'Thanh toán mua ngay' : 'Buy now checkout') : (vi ? 'Thanh toán' : 'Checkout')}
      </h1>
      {acceptedInquiryId && (
        <div role="status" className="mb-5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <strong>{vi ? 'Đang áp dụng báo giá sỉ (RFQ) đã chốt.' : 'Negotiated wholesale RFQ quote active.'}</strong>{' '}
          {inquiry.requestedQty} × USD {inquiry.quotedUnitPriceUSD.toFixed(2)} · {country} · {incoterms}
        </div>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="space-y-5">
          <form id="delivery-form" onSubmit={placeOrder} className="shop-panel space-y-4 p-5 sm:p-6">
            <h2 className="text-lg font-bold">{vi ? 'Địa chỉ giao hàng' : 'Delivery address'}</h2>
            {user && (user.savedAddresses?.length > 0 || user.shippingAddress?.street) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {user.savedAddresses?.length > 0 ? user.savedAddresses.map((addr, idx) => (
                  <button
                    key={addr._id || idx}
                    type="button"
                    disabled={submitting || Boolean(inquiry && addr.country !== country)}
                    onClick={() => selectAddress(addr)}
                    className="rounded-full border border-[#cbd2c8] bg-[#f4f7f1] px-3 py-1 font-semibold text-[#1d3026] hover:border-brand-700 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {addr.label || (vi ? 'Địa chỉ' : 'Address')} · {addr.city} ({addr.country})
                  </button>
                )) : (
                  <button
                    type="button"
                    disabled={submitting || Boolean(inquiry && (user.shippingAddress.country || user.country) !== country)}
                    onClick={() => selectAddress(user.shippingAddress)}
                    className="rounded-full border border-[#cbd2c8] bg-[#f4f7f1] px-3 py-1 font-semibold text-[#1d3026] hover:border-brand-700 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {vi ? 'Địa chỉ hồ sơ' : 'Profile address'} · {user.shippingAddress.city} ({user.shippingAddress.country || user.country})
                  </button>
                )}
              </div>
            )}
            {!user && <p className="text-sm text-slate-600">{vi ? 'Đăng nhập để nhập địa chỉ. Bạn vẫn có thể xem trước phí giao hàng.' : 'Sign in to enter your address. You can still preview delivery costs.'}</p>}
            <fieldset disabled={submitting} className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-semibold">
                <span>{t.common.shipTo}</span>
                <select disabled={Boolean(inquiry)} className="shop-field disabled:opacity-60 disabled:cursor-not-allowed" value={country} onChange={(e) => setCountry(e.target.value)} autoComplete="country">
                  {!countries.length && <option value={country}>{country}</option>}
                  {countries.map((market) => <option key={market.code} value={market.code}>{market.name[lang]}</option>)}
                </select>
              </label>
              <label className="space-y-1 text-sm font-semibold">
                <span>{vi ? 'Thuế tại điểm đến' : 'Destination duties'}</span>
                <select disabled={Boolean(inquiry)} className="shop-field disabled:opacity-60 disabled:cursor-not-allowed" value={incoterms} onChange={(e) => setIncoterms(e.target.value)}>
                  <option value="DDP">{vi ? 'DDP · Thuế tính vào đơn' : 'DDP · Pay estimated duties now'}</option>
                  <option value="DAP">{vi ? 'DAP · Nộp thuế khi nhận' : 'DAP · Pay duties on arrival'}</option>
                </select>
              </label>
              {addressFields.map(([key, labelVi, labelEn, autocomplete, type]) => (
                <label key={key} className={`space-y-1 text-sm font-semibold ${key === 'street' ? 'sm:col-span-2' : ''}`}>
                  <span>{vi ? labelVi : labelEn}</span>
                  <input required disabled={!user} type={type} name={key} value={address[key]} autoComplete={autocomplete}
                    onChange={(e) => setAddress((value) => ({ ...value, [key]: e.target.value }))} className="shop-field" />
                </label>
              ))}
            </fieldset>
          </form>

          <section className="shop-panel space-y-4 p-5 sm:p-6">
            <h2 className="text-lg font-bold">{vi ? 'Hãng vận chuyển' : 'Shipping carrier'}</h2>
            {quote ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {quote.carriers.map((carrier) => (
                  <button type="button" key={carrier.code} disabled={submitting} aria-pressed={quote.selectedCarrier.code === carrier.code}
                    onClick={() => setCarrierCode(carrier.code)}
                    className={`rounded-lg border p-3 text-left ${quote.selectedCarrier.code === carrier.code ? 'border-brand-700 bg-[#edf2ea]' : 'border-[#e3e4d9]'}`}>
                    <span className="flex items-baseline justify-between gap-2 text-sm font-bold"><span>{carrier.name}</span><span>{quotePrice(carrier.feeUSD)}</span></span>
                    <span className="text-xs text-slate-600">{carrier.minDays}–{carrier.maxDays} {vi ? 'ngày dự kiến' : 'estimated days'}</span>
                  </button>
                ))}
              </div>
            ) : <p className="text-sm text-slate-600">{currentPricing?.error ? (vi ? 'Chưa có báo giá vận chuyển.' : 'No shipping quote available.') : t.common.loading}</p>}
            {quote && (
              <details onToggle={(event) => setMapOpen(event.currentTarget.open)}>
                <summary className="cursor-pointer text-sm font-semibold text-brand-800"><Truck size={16} className="mr-2 inline" />{vi ? 'Xem tuyến giao hàng' : 'View shipping route'}</summary>
                {mapOpen && (
                  <div className="mt-3">
                    <Suspense fallback={<p role="status" className="text-sm text-slate-600">{t.common.loading}</p>}>
                      <RouteMap destinationName={quote.country.name[lang]} destinationCoords={quote.country.coordinates}
                        hubName={quote.country.customsHubName} carrier={quote.selectedCarrier.code} height={210} />
                    </Suspense>
                  </div>
                )}
              </details>
            )}
          </section>
        </div>

        <aside className="shop-panel space-y-4 p-5 lg:sticky lg:top-5">
          <h2 className="text-lg font-bold">{vi ? 'Tóm tắt đơn hàng' : 'Order summary'}</h2>
          {quote?.pricing?.subtotalUSD !== undefined && (
            <FreeShippingBar subtotalUSD={quote.pricing.subtotalUSD} />
          )}
          <ul className="space-y-1 text-sm text-slate-700">
            {checkoutItems.map((item) => <li key={item.productId} className="flex justify-between gap-3"><span>{item.name[lang]}</span><span className="shrink-0">× {item.qty}</span></li>)}
          </ul>
          {acceptedInquiryId ? (
            <p className="rounded-lg border border-[#d9e0d5] bg-[#f7f8f4] p-3 text-xs text-slate-700">
              {vi
                ? 'Đơn báo giá sỉ RFQ đã áp dụng giá thương lượng riêng, không áp dụng cộng dồn mã ưu đãi.'
                : 'Wholesale RFQ orders use negotiated pricing and cannot be stacked with promo codes.'}
            </p>
          ) : (
          <form onSubmit={(e) => { e.preventDefault(); sessionStorage.removeItem('vb_campaign_voucher'); setVoucherCode(voucherInput.trim().toUpperCase()); }} className="space-y-2">
            <label htmlFor="voucher" className="text-sm font-semibold">{vi ? 'Mã ưu đãi' : 'Promo code'}</label>
            <div className="flex gap-2">
              <input
                id="voucher"
                value={voucherInput}
                disabled={submitting}
                placeholder={vi ? 'VD: FREESHIP120' : 'e.g. FREESHIP120'}
                onChange={(e) => setVoucherInput(e.target.value)}
                className="shop-field uppercase"
              />
              <button type="submit" disabled={submitting} className="shop-button-outline whitespace-nowrap">{t.checkout.apply}</button>
            </div>
            {(() => {
              const subtotal = Number(quote?.pricing?.subtotalUSD || 0);
              const eligible = availableVouchers.filter(
                (v) =>
                  (!v.applicableCountries?.length || v.applicableCountries.includes(country)) &&
                  (!v.minOrderUSD || subtotal >= v.minOrderUSD)
              );
              if (eligible.length === 0) return null;
              return (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {eligible.slice(0, 4).map((v) => (
                    <button
                      key={v.code}
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        sessionStorage.removeItem('vb_campaign_voucher');
                        setVoucherInput(v.code);
                        setVoucherCode(v.code);
                      }}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                        voucherCode === v.code
                          ? 'border-[#234c38] bg-[#234c38] text-white'
                          : 'border-[#cbd2c8] bg-[#f7f8f4] text-[#234c38] hover:border-[#234c38]'
                      }`}
                    >
                      {v.code}
                    </button>
                  ))}
                </div>
              );
            })()}
            {voucherRejected && <p role="status" className="text-xs text-amber-800">{vi ? 'Mã ưu đãi chưa đáp ứng điều kiện cho đơn này.' : 'This order does not qualify for the promo code.'}</p>}
            {quote?.appliedVoucher && <p role="status" className="text-xs font-semibold text-brand-800">{vi ? 'Đã áp dụng' : 'Applied'} · {quote.appliedVoucher.code}</p>}
          </form>
          )}
          {currentPricing?.error && (
            <div role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
              <p>{vi ? 'Chưa tính được chi phí.' : 'Could not calculate the total.'} {currentPricing.error}</p>
              <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-2 font-bold underline">{vi ? 'Thử lại' : 'Retry'}</button>
            </div>
          )}
          {summary && (
            <dl className="space-y-2 border-t border-[#e3e4d9] pt-3 text-sm">
              {summary.map(([label, amount]) => <div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd className="font-semibold tabular-nums">{quotePrice(amount)}</dd></div>)}
              <div className="flex items-baseline justify-between gap-3 border-t border-[#e3e4d9] pt-3">
                <dt className="font-bold">{vi ? 'Tổng thanh toán' : 'Total today'}</dt>
                <dd className="text-lg font-bold tabular-nums text-brand-800">{formatLocalAmount(quote.pricing.totalLocal, quote.pricing.currency, lang)}</dd>
              </div>
              {incoterms === 'DAP' && (
                <div className="flex justify-between gap-2 text-xs text-slate-600">
                  <dt>{vi ? 'Thuế dự kiến nộp khi nhận' : 'Estimated duties due on arrival'}</dt>
                  <dd>{quotePrice(quote.pricing.importDutyUSD + quote.pricing.vatUSD)}</dd>
                </div>
              )}
            </dl>
          )}
          {stockIssue && (
            <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              {vi ? 'Số lượng đã chọn vượt quá tồn kho. ' : 'The selected quantity exceeds available stock. '}
              <Link to={backPath} state={backState} className="font-bold underline">
                {isBuyNow ? (vi ? 'Chỉnh số lượng' : 'Change quantity') : (vi ? 'Chỉnh giỏ hàng' : 'Edit cart')}
              </Link>
            </p>
          )}
          {!user ? (
            <Link to={`${prefix}/auth`} state={{ from: `${prefix}/checkout${search}` }} className="shop-button w-full">
              {vi ? 'Đăng nhập để đặt hàng' : 'Sign in to order'}
            </Link>
          ) : (
            <div className="space-y-3 border-t border-[#e3e4d9] pt-3">
              <h3 className="text-sm font-bold">{vi ? 'Thanh toán mô phỏng' : 'Simulated payment'}</h3>
              <div className="grid grid-cols-2 gap-2">
                {[['stripe_sandbox', CreditCard, vi ? 'Thẻ thử nghiệm' : 'Test card'], ['vietqr_dynamic', QrCode, 'VietQR']].map(([value, Icon, label]) => (
                  <button key={value} type="button" disabled={submitting} aria-pressed={provider === value} onClick={() => setProvider(value)}
                    className={`flex items-center justify-center gap-2 rounded-lg border p-2 text-xs font-bold ${provider === value ? 'border-brand-700 bg-[#edf2ea]' : 'border-[#e3e4d9]'}`}><Icon size={16} />{label}</button>
                ))}
              </div>
              <p className="text-xs text-slate-600">{vi ? 'Đây là đơn thử nghiệm. Vui lòng không chuyển tiền thật.' : 'This is a test order. Do not transfer real money.'}</p>
              {provider === 'vietqr_dynamic' && qr && (
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">{vi ? 'Xem QR minh họa' : 'Preview demo QR'}</summary>
                  <img src={qr.qrImageUrl} alt={vi ? 'Mã VietQR minh họa' : 'Demo VietQR code'} className="mx-auto mt-2 h-36 w-36 object-contain" />
                </details>
              )}
              {orderError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{orderError}</p>}
              <button type="submit" form="delivery-form" disabled={submitting || !currentPricing?.payment || Boolean(stockIssue)} className="shop-button w-full">
                {submitting ? (vi ? 'Đang đặt hàng…' : 'Placing order…') : !currentPricing ? (vi ? 'Đang tính phí…' : 'Calculating…') : (vi ? 'Đặt hàng' : 'Place order')}
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
