import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Check, CheckCircle2, ChevronLeft, Copy, CreditCard, FileDown, Gift, Lock, Plus, QrCode, Truck, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import { cartItemKey, formatLocalAmount, quantityLimit } from '../cartPricing.js';
import FreeShippingBar from '../components/FreeShippingBar.jsx';

const RouteMap = lazy(() => import('../components/RouteMap.jsx'));

function formatCardNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

function detectCardBrand(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('4')) return 'Visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^35/.test(digits)) return 'JCB';
  return '';
}

function formatCardExpiry(raw) {
  const digits = String(raw || '').replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

function validateCardInput(card, vi) {
  const digits = String(card.number || '').replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) {
    return vi ? 'Vui lòng nhập số thẻ hợp lệ (13–19 chữ số).' : 'Please enter a valid card number (13–19 digits).';
  }
  const expMatch = /^(\d{2})\/(\d{2})$/.exec(String(card.expiry || '').trim());
  if (!expMatch) {
    return vi ? 'Vui lòng nhập ngày hết hạn theo định dạng MM/YY.' : 'Please enter expiration date in MM/YY format.';
  }
  const month = Number(expMatch[1]);
  const year = 2000 + Number(expMatch[2]);
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  if (month < 1 || month > 12 || year < currentYear || (year === currentYear && month < currentMonth)) {
    return vi ? 'Thẻ đã hết hạn hoặc tháng/năm không hợp lệ.' : 'Card expiration date is invalid or expired.';
  }
  const cvc = String(card.cvc || '').replace(/\D/g, '');
  if (cvc.length < 3 || cvc.length > 4) {
    return vi ? 'Vui lòng nhập mã bảo mật CVC/CVV (3–4 chữ số).' : 'Please enter a valid 3–4 digit CVC/CVV.';
  }
  if (!String(card.holder || '').trim()) {
    return vi ? 'Vui lòng nhập tên chủ thẻ.' : 'Please enter the cardholder name.';
  }
  return '';
}

function isSameAddress(a, b) {
  if (!a || !b) return false;
  return (
    String(a.country || '') === String(b.country || '') &&
    String(a.street || '').trim() === String(b.street || '').trim() &&
    String(a.city || '').trim() === String(b.city || '').trim() &&
    String(a.postalCode || '').trim() === String(b.postalCode || '').trim() &&
    String(a.phone || '').trim() === String(b.phone || '').trim()
  );
}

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

function voucherReasonMessage(reason, vi) {
  const map = {
    EXHAUSTED: ['Mã ưu đãi đã hết lượt sử dụng.', 'This promo code has reached its usage limit.'],
    PER_USER_LIMIT: ['Bạn đã dùng hết lượt cho mã ưu đãi này.', 'You have already used this promo code.'],
    INVALID_OR_EXPIRED: ['Mã ưu đãi không hợp lệ hoặc đã hết hạn.', 'Promo code is invalid or expired.'],
    COUNTRY_NOT_ELIGIBLE: ['Mã ưu đãi không áp dụng cho quốc gia nhận hàng này.', 'Promo code is not valid for this shipping country.'],
    MIN_ORDER_NOT_MET: ['Đơn hàng chưa đạt giá trị tối thiểu cho mã này.', 'Order subtotal is below the minimum required for this code.'],
    ALREADY_FREE_SHIPPING: ['Đơn hàng đã được miễn phí vận chuyển VNPost EMS nên không cần dùng mã freeship.', 'This order already qualifies for free EMS shipping — promo code was not used.'],
    SHOP_NOT_IN_CART: ['Mã ưu đãi của xưởng chỉ áp dụng khi có sản phẩm từ xưởng đó trong đơn.', 'This shop voucher only applies when items from that workshop are in your order.'],
    RFQ_NO_STACK: ['Mã ưu đãi không áp dụng cho đơn dùng báo giá sỉ đã chốt.', 'Promo codes do not apply to orders using an agreed wholesale quote.']
  };
  return map[reason]?.[vi ? 0 : 1] || (vi ? 'Mã ưu đãi chưa đáp ứng điều kiện cho đơn này.' : 'This order does not qualify for the promo code.');
}

export default function CheckoutPage() {
  const [searchParams] = useSearchParams();
  if (searchParams.has('completed')) {
    const orderNumber = searchParams.get('completed');
    return <CompletedReceipt key={orderNumber} orderNumber={orderNumber} />;
  }
  if (searchParams.has('buyNow')) {
    const slug = searchParams.get('buyNow');
    const quantity = searchParams.get('qty');
    const variantSku = searchParams.get('variant') || '';
    return <BuyNowCheckout key={JSON.stringify([slug, quantity, variantSku])} slug={slug} quantity={quantity} variantSku={variantSku} />;
  }
  if (searchParams.has('inquiryId')) {
    const id = searchParams.get('inquiryId');
    return <InquiryCheckout key={id} id={id} />;
  }
  return <CheckoutForm />;
}

function CompletedReceipt({ orderNumber }) {
  const { lang, t } = useStorefront();
  const vi = lang === 'vi';
  const [cached, setCached] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(`vb_last_order:${orderNumber}`) || 'null');
    } catch {
      return null;
    }
  });
  const [retryingDoc, setRetryingDoc] = useState(false);

  const order = cached?.order;
  const docNumber =
    cached?.customsDocument?.docNumber ||
    (cached?.postCheckoutStatus?.documentStatus === 'ready' ? order?.documentNumber : '') ||
    (!cached?.postCheckoutStatus && order?.documentNumber ? order.documentNumber : '');
  const docPending = Boolean(order && !docNumber);

  const retryCompletedDocuments = async () => {
    if (!order?._id || retryingDoc) return;
    setRetryingDoc(true);
    try {
      const refreshed = await apiRequest(`/api/orders/${order._id}/retry-post-actions`, { method: 'POST' });
      const merged = { ...(cached || {}), ...refreshed };
      setCached(merged);
      try {
        sessionStorage.setItem(`vb_last_order:${orderNumber}`, JSON.stringify(merged));
      } catch {
        // ignore storage quota errors
      }
    } catch {
      // Keep pending state visible so buyer can retry again
    } finally {
      setRetryingDoc(false);
    }
  };

  return (
    <div className="shop-container max-w-2xl py-12 text-center space-y-5">
      <div className="shop-panel p-8 space-y-4">
        <CheckCircle2 className="mx-auto text-emerald-600" size={44} aria-hidden="true" />
        <h1 className="shop-title text-3xl">{vi ? 'Đã đặt hàng thành công!' : 'Order confirmed!'}</h1>
        <p className="font-mono text-sm font-bold text-[#1d3026]">
          {orderNumber}
          {order?.destinationCountry ? ` · ${order.destinationCountry}` : ''}
          {order?.carrierName ? ` · ${order.carrierName}` : ''}
        </p>
        {order && (
          <p className="text-sm text-slate-600">
            {vi ? 'Tổng thanh toán:' : 'Total paid:'}{' '}
            <strong>{formatLocalAmount(order.totalLocal ?? order.totalUSD, order.currency, lang)}</strong>
          </p>
        )}
        {docPending && (
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-left text-sm text-amber-950 space-y-2">
            <div className="font-bold">
              {vi ? 'Đơn hàng đã được ghi nhận — Đang tạo chứng từ hải quan' : 'Order received — Generating customs documents'}
            </div>
            <p className="text-xs text-amber-900">
              {vi
                ? 'Bạn có thể theo dõi tình trạng chứng từ trong mục Đơn hàng hoặc tải lại trạng thái ngay bên dưới.'
                : 'You can check document status in My Orders or refresh below.'}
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
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link to={`/${lang}/orders?order=${encodeURIComponent(orderNumber)}`} className="shop-button">
            {vi ? 'Xem đơn hàng' : 'View order'}
          </Link>
          {docNumber && (
            <>
              <a href={`/api/documents/${encodeURIComponent(docNumber)}/pdf`} className="shop-button-outline">
                <FileDown size={16} /> {vi ? 'Tải chứng từ PDF' : 'Download PDF'}
              </a>
              <Link to={`/${lang}/verify/${encodeURIComponent(docNumber)}`} className="shop-button-outline">
                {t.nav.verify}
              </Link>
            </>
          )}
          <Link to={`/${lang}/catalog`} className="shop-button-outline">
            {vi ? 'Tiếp tục mua sắm' : 'Continue shopping'}
          </Link>
        </div>
      </div>
    </div>
  );
}

function InquiryCheckout({id}) {
  const { user, lang, t } = useStorefront();
  const { loading: authLoading } = useAuth();
  const { search } = useLocation();
  const [inquiry, setInquiry] = useState(null);
  const [failed, setFailed] = useState(false);
  const vi = lang === 'vi';
  useEffect(() => {
    if (authLoading || !user || user.role !== 'customer') return;
    const controller = new AbortController();
    apiRequest('/api/inquiries/mine', { signal: controller.signal }).then(({ inquiries }) => {
      if (controller.signal.aborted) return;
      const match = inquiries.find(i => i._id === id && i.status === 'accepted' && ['DDP', 'DAP'].includes(i.incoterms));
      if (match) setInquiry(match);
      else setFailed(true);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [id, user?.id, user?.role, authLoading]);
  if (authLoading) return <p role="status" className="shop-container py-12">{t.common.loading}</p>;
  if (!user) return (
    <div className="shop-container py-12 text-center space-y-4">
      <p className="text-sm text-slate-600">{vi ? 'Vui lòng đăng nhập tài khoản người mua để thanh toán báo giá sỉ.' : 'Please sign in to your buyer account to complete wholesale quote checkout.'}</p>
      <Link className="shop-button" to={`/${lang}/auth`} state={{ from: `/${lang}/checkout${search}` }}>{vi ? 'Đăng nhập' : 'Sign in'}</Link>
    </div>
  );
  if (user.role !== 'customer' || failed) return (
    <div className="shop-container py-12">
      <p role="alert">{vi ? 'Báo giá đã hết hạn, đã sử dụng hoặc không hợp lệ. Vui lòng kiểm tra mục Báo giá sỉ.' : 'This quote has expired, been redeemed, or is unavailable. Please check your Wholesale RFQs.'}</p>
      <Link className="shop-button mt-4" to={'/' + lang + '/orders?tab=rfq'}>{vi ? 'Xem báo giá sỉ' : 'View wholesale quotes'}</Link>
    </div>
  );
  return inquiry ? <CheckoutForm inquiry={inquiry} /> : <p role="status" className="shop-container py-12">{t.common.loading}</p>;
}

function BuyNowCheckout({ slug, quantity, variantSku = '' }) {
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

  const matchedVariant = variantSku && product?.variants?.find((v) => String(v.sku).toUpperCase() === variantSku.toUpperCase());
  if (valid && product) {
    return (
      <CheckoutForm
        buyNowItem={{
          productId: product._id,
          variantSku: matchedVariant ? matchedVariant.sku : '',
          variantLabel: matchedVariant ? (vi ? (matchedVariant.labelVi || matchedVariant.labelEn) : matchedVariant.labelEn) : '',
          slug: product.slug,
          name: product.name,
          qty
        }}
      />
    );
  }
  const productPath = validSlug && error !== 'missing' ? `/${lang}/products/${encodeURIComponent(slug)}` : '';

  return (
    <div className="shop-container shop-page space-y-4 text-center">
      <h1 className="shop-page-title">{vi ? 'Thanh toán mua ngay' : 'Buy now checkout'}</h1>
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
  const { user, lang, t, country: market, setCountry, countries, currency, cart, selectedCartItems, removeCartItems, addToCart, utm, affiliateCode, sessionId, trackEvent } = useStorefront();
  const navigate = useNavigate();
  const vi = lang === 'vi';
  const prefix = `/${lang}`;
  const { search } = useLocation();
  const isBuyer = user?.role === 'customer';
  const isBuyNow = Boolean(buyNowItem);
  const acceptedInquiryId = inquiry?._id;
  const country = inquiry?.destinationCountry || market;
  const checkoutItems = inquiry ? [{
    productId: inquiry.productId, qty: inquiry.requestedQty, name: { vi: inquiry.productName, en: inquiry.productName }
  }] : isBuyNow ? [buyNowItem] : selectedCartItems;
  const backPath = inquiry ? prefix + '/orders?tab=rfq' : isBuyNow ? `${prefix}/products/${encodeURIComponent(buyNowItem.slug)}` : `${prefix}/cart`;
  const backState = isBuyNow ? { quantity: buyNowItem.qty } : undefined;

  const [preferences] = useState(checkoutPreferences);
  const [carrierCode, setCarrierCode] = useState(isBuyNow ? 'DHL' : preferences.carrierCode || 'DHL');
  const [incoterms, setIncoterms] = useState(inquiry?.incoterms || (!isBuyNow && preferences.incoterms === 'DAP' ? 'DAP' : 'DDP'));
  const [voucherInput, setVoucherInput] = useState(() => {
    if (acceptedInquiryId) return '';
    return sessionStorage.getItem('vb_campaign_voucher') || (!isBuyNow ? preferences.voucherCode || '' : '');
  });
  const [voucherCode, setVoucherCode] = useState(voucherInput);
  const [availableVouchers, setAvailableVouchers] = useState([]);
  const [provider, setProvider] = useState(preferences.provider === 'vietqr_dynamic' ? 'vietqr_dynamic' : 'stripe_sandbox');
  const [cardForm, setCardForm] = useState({ number: '', expiry: '', cvc: '', holder: '' });
  const [copiedField, setCopiedField] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [orderNote, setOrderNote] = useState('');
  const [giftWrap, setGiftWrap] = useState(false);
  const [giftMessage, setGiftMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [pricing, setPricing] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [mapOpen, setMapOpen] = useState(false);
  const submitLock = useRef(false);
  const checkoutTracked = useRef(false);
  const completedRef = useRef(false);
  const addressTouchedRef = useRef(false);
  const latestQuoteRef = useRef(null);
  const abandonMetaRef = useRef({ inquiry: Boolean(inquiry), isBuyNow, country, currency, sessionId, utm });
  abandonMetaRef.current = { inquiry: Boolean(inquiry), isBuyNow, country, currency, sessionId, utm };
  const idempotencyKeyRef = useRef(`idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  function addressFor(code, source = defaultDeliveryAddress(user, code)) {
    return {
      country: code,
      fullName: source?.fullName || user?.name || '',
      street: source?.street || '',
      city: source?.city || '',
      postalCode: source?.postalCode || '',
      phone: source?.phone || ''
    };
  }
  const [address, setAddress] = useState(() => addressFor(country));

  function selectAddress(src) {
    const code = src.country || user.country;
    if (!code || (inquiry && code !== country)) return;
    addressTouchedRef.current = true;
    setOrderError('');
    setAddress(addressFor(code, src));
    if (!inquiry && code !== country) setCountry(code);
  }

  useEffect(() => {
    if (user?.name) {
      setCardForm((prev) => (prev.holder ? prev : { ...prev, holder: user.name }));
    }
  }, [user?.name]);

  const copyText = (field, value) => {
    if (!value) return;
    navigator.clipboard?.writeText(String(value)).catch(() => {});
    setCopiedField(field);
    window.setTimeout(() => setCopiedField((cur) => (cur === field ? '' : cur)), 1800);
  };

  // Sync address cleanly when destination market changes or when user profile hydrates on page load
  useEffect(() => {
    setAddress((prev) => {
      if (prev.country !== country) {
        addressTouchedRef.current = false;
        return addressFor(country);
      }
      const isBlank = !prev.street && !prev.city && !prev.postalCode && !prev.phone;
      if (!addressTouchedRef.current && isBlank && user) {
        return addressFor(country);
      }
      return prev;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, user]);

  const request = JSON.stringify({
    items: checkoutItems.map(({ productId, variantSku, qty }) => ({ productId, ...(variantSku ? { variantSku } : {}), qty })),
    countryCode: country,
    carrierCode,
    currency,
    voucherCode: acceptedInquiryId ? '' : voucherCode,
    incoterms,
    provider,
    ...(acceptedInquiryId ? { acceptedInquiryId } : {})
  });
  const buyerId = isBuyer ? user.id : null;
  const requestKey = JSON.stringify([buyerId, request, attempt]);
  const currentPricing = pricing?.key === requestKey ? pricing : null;
  const quote = currentPricing?.quote;
  const stockIssue = currentPricing?.stockIssue || quote?.items.find((item) => item.qty > item.stock);

  useEffect(() => {
    if (inquiry) return;
    sessionStorage.setItem('vb_checkout_preferences', JSON.stringify({ carrierCode, incoterms, voucherCode, provider }));
  }, [inquiry, carrierCode, incoterms, voucherCode, provider]);

  useEffect(() => {
    if (checkoutItems.length === 0) return;
    const controller = new AbortController();
    const path = buyerId ? '/api/orders/prepare-payment' : '/api/pricing/estimate';
    apiRequest(path, { method: 'POST', body: request, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setPricing({ key: requestKey, quote: buyerId ? data.quote : data, payment: buyerId ? data : null });
      })
      .catch((err) => {
        if (!controller.signal.aborted) setPricing({ key: requestKey, error: err.message, stockIssue: err.data?.stockIssue || null });
      });
    return () => controller.abort();
  }, [checkoutItems.length, request, requestKey, buyerId]);

  useEffect(() => {
    latestQuoteRef.current = quote || null;
  }, [quote]);

  useEffect(() => {
    setOrderError('');
    idempotencyKeyRef.current = `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }, [request]);

  useEffect(() => {
    apiRequest('/api/pricing/vouchers')
      .then((d) => setAvailableVouchers(d.vouchers || []))
      .catch(() => {});
  }, [buyerId]);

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

  // Track real cart abandonment ONLY on true page unmount/exit (never on country/currency toggles)
  useEffect(() => {
    return () => {
      const m = abandonMetaRef.current;
      if (m.inquiry || m.isBuyNow || completedRef.current || !latestQuoteRef.current) return;
      const q = latestQuoteRef.current;
      try {
        fetch('/api/marketing/events', {
          method: 'POST',
          keepalive: true,
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: m.sessionId,
            eventType: 'cart_abandoned',
            path: window.location.pathname,
            category: q.items[0]?.category || 'handicrafts',
            country: m.country,
            currency: m.currency,
            cartValueUSD: q.pricing.subtotalUSD,
            shippingFeeUSD: q.pricing.shippingFeeUSD,
            shippingRatio: q.pricing.shippingToOrderRatio,
            hasShippingQuote: true,
            utmSource: m.utm.source,
            utmMedium: m.utm.medium,
            utmCampaign: m.utm.campaign
          })
        }).catch(() => {});
      } catch {
        // non-blocking
      }
    };
  }, []);

  const placeOrder = async (event) => {
    event.preventDefault();
    if (submitLock.current || !currentPricing?.payment || stockIssue) return;
    if (address.country !== country) return;
    const shippingAddress = Object.fromEntries(Object.entries(address).map(([key, value]) => [key, value.trim()]));
    if (Object.values(shippingAddress).some((value) => !value)) {
      setOrderError(vi ? 'Vui lòng điền đầy đủ thông tin nhận hàng.' : 'Please fill in all delivery details.');
      return;
    }
    if (provider === 'stripe_sandbox') {
      const cardErr = validateCardInput(cardForm, vi);
      if (cardErr) {
        setOrderError(cardErr);
        return;
      }
    }
    if (!agreedTerms) {
      setOrderError(
        vi
          ? 'Vui lòng xác nhận thông tin đơn hàng và đồng ý điều kiện giao dịch trước khi đặt hàng.'
          : 'Please review the order details and accept the purchase terms before placing your order.'
      );
      return;
    }
    submitLock.current = true;
    setSubmitting(true);
    setOrderError('');
    const { orderRef, timestamp, hmacSignature, serverTotalUSD } = currentPricing.payment;
    const parsedReq = JSON.parse(request);
    // Never send a rejected/expired voucher code to /checkout when the buyer chose to proceed at full price
    const effectiveVoucherCode = quote?.appliedVoucher?.code || '';
    try {
      const response = await apiRequest('/api/orders/checkout', {
        method: 'POST',
        body: {
          ...parsedReq,
          voucherCode: effectiveVoucherCode,
          shippingAddress,
          orderNote: orderNote.trim(),
          giftWrap,
          giftMessage: giftWrap ? giftMessage.trim() : '',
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
      sessionStorage.removeItem('vb_checkout_preferences');
      try {
        sessionStorage.setItem(`vb_last_order:${response.order.orderNumber}`, JSON.stringify(response));
      } catch {
        // ignore storage quota errors
      }
      // Mark completed synchronously BEFORE unmount so cleanup never emits a false cart_abandoned event
      completedRef.current = true;
      if (!isBuyNow && !inquiry) {
        removeCartItems(checkoutItems.map((i) => ({ productId: i.productId, variantSku: i.variantSku || '' })));
      }
      // Replace URL with ?completed=... so F5 / Back never risks duplicate Buy Now orders
      navigate(`${prefix}/checkout?completed=${encodeURIComponent(response.order.orderNumber)}`, { replace: true });
      window.scrollTo({ top: 0, behavior: 'instant' });
    } catch (err) {
      if (err.code === 'PAYMENT_INTEGRITY_FAILED' || err.code === 'PAYMENT_SIGNATURE_REQUIRED') {
        setAttempt((value) => value + 1);
        setOrderError(vi ? 'Hãy kiểm tra tổng tiền đã cập nhật rồi đặt hàng lại.' : 'Review the refreshed total, then try placing your order again.');
      } else {
        if (err.code === 'INSUFFICIENT_STOCK' || err.code === 'VOUCHER_EXHAUSTED') {
          setAttempt((value) => value + 1);
        }
        setOrderError(err.message);
      }
    } finally {
      setSubmitting(false);
      submitLock.current = false;
    }
  };

  if (!checkoutItems.length) {
    return (
      <div className="shop-container shop-page space-y-4 text-center">
        <h1 className="shop-page-title">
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

  const qr = currentPricing?.payment?.vietQr;
  const quotePrice = (amountUSD) => formatLocalAmount(amountUSD * quote.pricing.exchangeRate, quote.pricing.currency, lang);
  const summary = quote && [
    [vi ? 'Tiền hàng' : 'Merchandise', quote.pricing.subtotalUSD],
    [vi ? 'Phí vận chuyển' : 'Shipping', quote.pricing.shippingFeeUSD],
    ...(incoterms === 'DDP' ? [[vi ? 'Thuế nhập khẩu ước tính' : 'Estimated duty', quote.pricing.importDutyUSD], ['VAT / GST', quote.pricing.vatUSD]] : []),
    ...(quote.pricing.discountUSD ? [[vi ? 'Ưu đãi' : 'Discount', -quote.pricing.discountUSD]] : [])
  ];

  return (
    <div className="shop-container shop-page">
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 sm:mb-5">
        <h1 className="shop-page-title">
          {isBuyNow ? (vi ? 'Thanh toán mua ngay' : 'Buy now checkout') : (vi ? 'Thanh toán' : 'Checkout')}
        </h1>
        <Link to={backPath} state={backState} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-800 hover:underline">
          <ChevronLeft size={16} aria-hidden="true" /> {inquiry ? t.nav.orders : isBuyNow ? (vi ? 'Về trang sản phẩm' : 'Back to product') : (vi ? 'Về giỏ hàng' : 'Back to cart')}
        </Link>
      </header>
      {acceptedInquiryId && (
        <div role="status" className="mb-5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <strong>{vi ? 'Đang áp dụng báo giá sỉ đã chốt.' : 'Your agreed wholesale quote is applied.'}</strong>{' '}
          {inquiry.requestedQty} × USD {inquiry.quotedUnitPriceUSD.toFixed(2)}
        </div>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]">
        <div className="space-y-5">
          <form id="delivery-form" onSubmit={placeOrder} className="shop-panel space-y-4 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">{vi ? 'Địa chỉ giao hàng' : 'Delivery address'}</h2>
              {isBuyer && (
                <Link to={`${prefix}/profile`} className="text-xs font-semibold text-brand-800 hover:underline">
                  {vi ? 'Quản lý sổ địa chỉ' : 'Manage address book'}
                </Link>
              )}
            </div>
            {isBuyer && (user.savedAddresses?.length > 0 || user.shippingAddress?.street) && (
              <div className="flex flex-wrap gap-2 text-xs">
                {user.savedAddresses?.length > 0 ? user.savedAddresses.map((addr, idx) => {
                  const selected = isSameAddress(addr, address);
                  return (
                    <button
                      key={addr._id || idx}
                      type="button"
                      aria-pressed={selected}
                      disabled={submitting || Boolean(inquiry && addr.country !== country)}
                      onClick={() => selectAddress(addr)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                        selected
                          ? 'border-[#234332] bg-[#234332] text-white'
                          : 'border-[#cbd2c8] bg-[#f4f7f1] text-[#1d3026] hover:border-brand-700'
                      }`}
                    >
                      {selected && <Check size={12} aria-hidden="true" />}
                      {addr.label || (vi ? 'Địa chỉ' : 'Address')} · {addr.city} ({addr.country})
                    </button>
                  );
                }) : (() => {
                  const profileAddr = { ...user.shippingAddress, country: user.shippingAddress.country || user.country };
                  const selected = isSameAddress(profileAddr, address);
                  return (
                    <button
                      type="button"
                      aria-pressed={selected}
                      disabled={submitting || Boolean(inquiry && profileAddr.country !== country)}
                      onClick={() => selectAddress(profileAddr)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                        selected
                          ? 'border-[#234332] bg-[#234332] text-white'
                          : 'border-[#cbd2c8] bg-[#f4f7f1] text-[#1d3026] hover:border-brand-700'
                      }`}
                    >
                      {selected && <Check size={12} aria-hidden="true" />}
                      {vi ? 'Địa chỉ hồ sơ' : 'Profile address'} · {profileAddr.city} ({profileAddr.country})
                    </button>
                  );
                })()}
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
                  <option value="DDP">{t.shippingTerms.DDP}</option>
                  <option value="DAP">{t.shippingTerms.DAP}</option>
                </select>
              </label>
              {addressFields.map(([key, labelVi, labelEn, autocomplete, type]) => (
                <label key={key} className={`space-y-1 text-sm font-semibold ${key === 'street' ? 'sm:col-span-2' : ''}`}>
                  <span>{vi ? labelVi : labelEn}</span>
                  <input required disabled={!isBuyer} type={type} name={key} value={address[key]} autoComplete={autocomplete}
                    onChange={(e) => { addressTouchedRef.current = true; setOrderError(''); setAddress((value) => ({ ...value, [key]: e.target.value })); }} className="shop-field" />
                </label>
              ))}
            </fieldset>
          </form>

          <section className="shop-panel space-y-4 p-5 sm:p-6">
            <h2 className="text-lg font-bold">{vi ? 'Ghi chú đơn hàng & Gói quà' : 'Order note & gift wrap'}</h2>
            <textarea
              rows={2}
              maxLength={500}
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              placeholder={vi ? 'Lời nhắn cho xưởng đóng gói (tùy chọn)…' : 'Instructions for the workshop (optional)…'}
              className="shop-field py-2 text-sm"
            />
            <label className="flex items-center gap-2 text-sm font-medium text-slate-800 cursor-pointer">
              <input type="checkbox" checked={giftWrap} onChange={(e) => setGiftWrap(e.target.checked)} className="h-4 w-4 accent-[#234c38]" />
              <Gift size={15} className="text-[#234c38]" />
              <span>{vi ? 'Yêu cầu gói quà kraft xuất khẩu (miễn phí)' : 'Add complimentary export kraft gift wrap'}</span>
            </label>
            {giftWrap && (
              <input
                maxLength={300}
                value={giftMessage}
                onChange={(e) => setGiftMessage(e.target.value)}
                placeholder={vi ? 'Lời chúc in trên thiệp quà tặng…' : 'Gift card message…'}
                className="shop-field text-sm"
              />
            )}
          </section>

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
            <FreeShippingBar
              subtotalUSD={quote.pricing.subtotalUSD}
              countryConfig={quote.country}
              selectedCarrier={quote.selectedCarrier?.code || carrierCode}
              exchangeRate={quote.pricing.exchangeRate}
              currencyCode={quote.pricing.currency}
            />
          )}
          <ul className="space-y-1 text-sm text-slate-700">
            {checkoutItems.map((item) => (
              <li key={cartItemKey(item)} className="flex justify-between gap-3">
                <span>
                  {item.name[lang]}
                  {item.variantLabel ? <span className="ml-1 text-xs text-slate-500">({item.variantLabel})</span> : null}
                </span>
                <span className="shrink-0">× {item.qty}</span>
              </li>
            ))}
          </ul>
          {!isBuyNow && !acceptedInquiryId && quote?.weightOptimizerSuggestions?.length > 0 && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 space-y-2 text-xs">
              <div className="font-semibold text-emerald-900">
                {vi
                  ? 'Gợi ý thêm món với cùng mức cước hiện tại'
                  : 'Suggested items at your current shipping rate'}
              </div>
              <div className="space-y-1.5">
                {quote.weightOptimizerSuggestions.slice(0, 2).map((sug) => (
                  <div key={sug._id} className="flex items-center justify-between gap-2 bg-white rounded-lg p-2 border border-emerald-100">
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{sug.name?.[lang] || sug.name?.en}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">{quotePrice(sug.priceUSD)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => addToCart(sug, 1)}
                      className="shrink-0 inline-flex items-center gap-1 rounded-md border border-emerald-700 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-50"
                    >
                      <Plus size={12} /> {vi ? 'Thêm' : 'Add'}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          {acceptedInquiryId ? (
            <p className="rounded-lg border border-[#d9e0d5] bg-[#f7f8f4] p-3 text-xs text-slate-700">
              {vi
                ? 'Mã ưu đãi không áp dụng cho đơn dùng báo giá sỉ đã chốt.'
                : 'Promo codes do not apply to orders using an agreed wholesale quote.'}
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
              const shippingFee = Number(quote?.pricing?.shippingFeeUSD ?? 1);
              const sellerSubtotals = new Map();
              for (const it of quote?.items || []) {
                const sid = String(it.sellerId || '');
                if (sid) sellerSubtotals.set(sid, (sellerSubtotals.get(sid) || 0) + Number(it.lineTotalUSD || 0));
              }
              const eligible = availableVouchers.filter((v) => {
                if (v.applicableCountries?.length && !v.applicableCountries.includes(country)) return false;
                if (v.discountType === 'free_shipping' && quote && shippingFee <= 0) return false;
                if (v.sellerId) {
                  const shopSub = sellerSubtotals.get(String(v.sellerId)) || 0;
                  if (shopSub <= 0 || (v.minOrderUSD && shopSub < v.minOrderUSD)) return false;
                } else if (v.minOrderUSD && subtotal < v.minOrderUSD) {
                  return false;
                }
                return true;
              });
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
                        if (voucherCode === v.code) {
                          setVoucherInput('');
                          setVoucherCode('');
                        } else {
                          setVoucherInput(v.code);
                          setVoucherCode(v.code);
                        }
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
            {(voucherCode && !quote?.appliedVoucher && quote) && (
              <div className="flex items-center justify-between gap-2 text-xs text-amber-800 bg-amber-50 rounded-lg px-2.5 py-1.5">
                <span role="status">{voucherReasonMessage(quote.voucherRejectedReason, vi)}</span>
                <button
                  type="button"
                  onClick={() => { sessionStorage.removeItem('vb_campaign_voucher'); setVoucherInput(''); setVoucherCode(''); }}
                  className="shrink-0 font-bold underline"
                >
                  {vi ? 'Gỡ' : 'Clear'}
                </button>
              </div>
            )}
            {quote?.appliedVoucher && (
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-brand-800 bg-emerald-50 rounded-lg px-2.5 py-1.5">
                <span role="status">{vi ? 'Đã áp dụng' : 'Applied'} · {quote.appliedVoucher.code}</span>
                <button
                  type="button"
                  aria-label={vi ? 'Gỡ mã ưu đãi' : 'Remove promo code'}
                  onClick={() => { sessionStorage.removeItem('vb_campaign_voucher'); setVoucherInput(''); setVoucherCode(''); }}
                  className="inline-flex items-center gap-0.5 text-rose-700 hover:underline"
                >
                  <X size={13} /> {vi ? 'Gỡ mã' : 'Remove'}
                </button>
              </div>
            )}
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
              {vi
                ? `Số lượng đã chọn vượt quá tồn kho${stockIssue.availableStock !== undefined ? ` (còn ${stockIssue.availableStock})` : ''}. `
                : `The selected quantity exceeds available stock${stockIssue.availableStock !== undefined ? ` (${stockIssue.availableStock} left)` : ''}. `}
              <Link to={backPath} state={backState} className="font-bold underline">
                {inquiry ? (vi ? 'Xem lại báo giá sỉ' : 'Review wholesale quote') : isBuyNow ? (vi ? 'Chỉnh số lượng' : 'Change quantity') : (vi ? 'Chỉnh giỏ hàng' : 'Edit cart')}
              </Link>
            </p>
          )}
          {!user ? (
            <Link to={`${prefix}/auth`} state={{ from: `${prefix}/checkout${search}` }} className="shop-button w-full">
              {vi ? 'Đăng nhập để đặt hàng' : 'Sign in to order'}
            </Link>
          ) : !isBuyer ? (
            <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {vi
                ? 'Bạn đang đăng nhập bằng tài khoản quản trị/đối tác. Vui lòng dùng tài khoản người mua để đặt hàng.'
                : 'You are signed in with a portal account. Please switch to a buyer account to place an order.'}
            </p>
          ) : (
            <div className="space-y-3 border-t border-[#e3e4d9] pt-3">
              <h3 className="text-sm font-bold">{vi ? 'Phương thức thanh toán' : 'Payment method'}</h3>
              <div className="grid grid-cols-2 gap-2">
                {[['stripe_sandbox', CreditCard, vi ? 'Thẻ quốc tế' : 'Card'], ['vietqr_dynamic', QrCode, 'VietQR']].map(([value, Icon, label]) => (
                  <button key={value} type="button" disabled={submitting} aria-pressed={provider === value} onClick={() => { setOrderError(''); setProvider(value); }}
                    className={`flex items-center justify-center gap-2 rounded-lg border p-2 text-xs font-bold ${provider === value ? 'border-brand-700 bg-[#edf2ea]' : 'border-[#e3e4d9]'}`}><Icon size={16} />{label}</button>
                ))}
              </div>
              {provider === 'stripe_sandbox' && (
                <div className="rounded-lg border border-[#d9e0d5] bg-[#f7f8f4] p-3 text-xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#1d3026]">{vi ? 'Thông tin thẻ thanh toán' : 'Card details'}</span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {detectCardBrand(cardForm.number) || 'Visa · Mastercard · JCB'}
                    </span>
                  </div>
                  <div>
                    <label htmlFor="card-number" className="mb-1 block text-[11px] font-semibold text-slate-700">
                      {vi ? 'Số thẻ' : 'Card number'}
                    </label>
                    <input
                      id="card-number"
                      type="text"
                      inputMode="numeric"
                      autoComplete="cc-number"
                      disabled={submitting}
                      value={cardForm.number}
                      onChange={(e) => { setOrderError(''); setCardForm((f) => ({ ...f, number: formatCardNumber(e.target.value) })); }}
                      placeholder="4242 4242 4242 4242"
                      className="shop-field !min-h-9 !bg-white font-mono text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="card-expiry" className="mb-1 block text-[11px] font-semibold text-slate-700">
                        {vi ? 'Ngày hết hạn' : 'Expiry'}
                      </label>
                      <input
                        id="card-expiry"
                        type="text"
                        inputMode="numeric"
                        autoComplete="cc-exp"
                        disabled={submitting}
                        value={cardForm.expiry}
                        onChange={(e) => { setOrderError(''); setCardForm((f) => ({ ...f, expiry: formatCardExpiry(e.target.value) })); }}
                        placeholder="MM/YY"
                        className="shop-field !min-h-9 !bg-white font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="card-cvc" className="mb-1 block text-[11px] font-semibold text-slate-700">
                        CVC / CVV
                      </label>
                      <input
                        id="card-cvc"
                        type="password"
                        inputMode="numeric"
                        autoComplete="cc-csc"
                        maxLength={4}
                        disabled={submitting}
                        value={cardForm.cvc}
                        onChange={(e) => { setOrderError(''); setCardForm((f) => ({ ...f, cvc: e.target.value.replace(/\D/g, '').slice(0, 4) })); }}
                        placeholder="123"
                        className="shop-field !min-h-9 !bg-white font-mono text-xs"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="card-holder" className="mb-1 block text-[11px] font-semibold text-slate-700">
                      {vi ? 'Tên in trên thẻ' : 'Cardholder name'}
                    </label>
                    <input
                      id="card-holder"
                      type="text"
                      autoComplete="cc-name"
                      disabled={submitting}
                      value={cardForm.holder}
                      onChange={(e) => { setOrderError(''); setCardForm((f) => ({ ...f, holder: e.target.value })); }}
                      placeholder={vi ? 'VD: NGUYEN VAN A' : 'e.g. EMILY CARTER'}
                      className="shop-field !min-h-9 !bg-white text-xs"
                    />
                  </div>
                  <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                    <Lock size={12} className="shrink-0 text-brand-700" aria-hidden="true" />
                    {vi ? 'Giao dịch được bảo vệ mã hóa và không lưu số thẻ của bạn.' : 'Encrypted checkout — card numbers are never stored.'}
                  </p>
                </div>
              )}
              {provider === 'vietqr_dynamic' && qr && (
                <div className="rounded-lg border border-[#d9e0d5] bg-[#f7f8f4] p-3 text-xs space-y-1.5">
                  <div className="font-semibold text-[#1d3026]">
                    {vi ? 'Thông tin VietQR' : 'VietQR details'}
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{vi ? 'Số tiền VND:' : 'Amount (VND):'}</span>
                    <strong className="font-mono text-emerald-800">{Number(qr.amountVND || 0).toLocaleString('vi-VN')}₫</strong>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">{vi ? 'Ngân hàng / STK:' : 'Bank / Acc:'}</span>
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      {qr.bankId} · {qr.accountNo}
                      <button
                        type="button"
                        onClick={() => copyText('acc', qr.accountNo)}
                        aria-label={vi ? 'Sao chép số tài khoản' : 'Copy account number'}
                        className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-sans font-semibold text-brand-800 hover:bg-[#e7ecdf]"
                      >
                        {copiedField === 'acc' ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">{vi ? 'Chủ TK:' : 'Account:'}</span>
                    <span>{qr.accountName}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">{vi ? 'Nội dung CK:' : 'Transfer memo:'}</span>
                    <span className="inline-flex items-center gap-1.5">
                      <strong className="font-mono">{qr.transferContent || qr.orderRef}</strong>
                      <button
                        type="button"
                        onClick={() => copyText('memo', qr.transferContent || qr.orderRef)}
                        aria-label={vi ? 'Sao chép nội dung chuyển khoản' : 'Copy transfer memo'}
                        className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[11px] font-sans font-semibold text-brand-800 hover:bg-[#e7ecdf]"
                      >
                        {copiedField === 'memo' ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    </span>
                  </div>
                  <img src={qr.qrImageUrl} alt={vi ? 'Mã thanh toán VietQR' : 'VietQR payment code'} className="mx-auto mt-2 h-36 w-36 rounded bg-white p-1 object-contain" />
                </div>
              )}
              <label className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreedTerms}
                  disabled={submitting}
                  onChange={(e) => { setOrderError(''); setAgreedTerms(e.target.checked); }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#234c38]"
                />
                <span>
                  {vi ? (
                    <>
                      Tôi đã kiểm tra thông tin đơn hàng, điều kiện thuế ({incoterms}) và đồng ý{' '}
                      <Link to={`${prefix}/protection`} target="_blank" rel="noreferrer" className="font-semibold text-brand-800 underline">
                        Chính sách bảo vệ người mua
                      </Link>.
                    </>
                  ) : (
                    <>
                      I have reviewed the order details, duty terms ({incoterms}), and agree to the{' '}
                      <Link to={`${prefix}/protection`} target="_blank" rel="noreferrer" className="font-semibold text-brand-800 underline">
                        Buyer Protection Policy
                      </Link>.
                    </>
                  )}
                </span>
              </label>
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
