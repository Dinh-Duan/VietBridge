import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, CheckCircle2, FileDown, Gift, ShieldCheck, Package, MapPin, MessageCircle, ChevronRight, Repeat, RotateCcw, Search, Star, Truck, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { useDialog } from '../../../context/DialogContext.jsx';
import { apiRequest, uploadImages } from '../../../utils/api.js';
import { formatLocalAmount } from '../cartPricing.js';
import { customerTimelineNote } from '../orderTimeline.js';
import ImageLightbox from '../components/ImageLightbox.jsx';

const RouteMap = lazy(() => import('../components/RouteMap.jsx'));

const statuses = {
  pending_payment: ['Chờ thanh toán', 'Awaiting payment', 'bg-slate-100 text-slate-700'],
  paid: ['Đã thanh toán', 'Paid', 'bg-sky-50 text-sky-800 border border-sky-200'],
  processing: ['Đang xử lý', 'Processing', 'bg-amber-50 text-amber-800 border border-amber-200'],
  packed: ['Đã đóng gói', 'Packed', 'bg-stone-100 text-stone-800 border border-stone-200'],
  customs_clearance: ['Đang thông quan', 'In customs', 'bg-amber-50 text-amber-900 border border-amber-200'],
  cleared: ['Đã thông quan', 'Cleared customs', 'bg-teal-50 text-teal-800 border border-teal-200'],
  in_transit: ['Đang vận chuyển', 'In transit', 'bg-sky-50 text-sky-800 border border-sky-200'],
  delivered: ['Đã giao', 'Delivered', 'bg-emerald-50 text-emerald-800 border border-emerald-200'],
  lost: ['Thất lạc','Lost','bg-rose-50 text-rose-800'],
  cancelled: ['Đã hủy', 'Cancelled', 'bg-rose-50 text-rose-800 border border-rose-200']
};
const ORDERS_PAGE_SIZE = 8;

const rfqStatuses = {
  open: ['Chờ báo giá', 'Open', 'bg-amber-100 text-amber-800'],
  quoted: ['Đã báo giá', 'Quoted', 'bg-sky-100 text-sky-800'],
  expired: ['Đã hết hạn','Expired','bg-stone-100 text-stone-700'],
  converted: ['Đã đặt hàng','Ordered','bg-emerald-100 text-emerald-800'],
  accepted: ['Đã chốt', 'Accepted', 'bg-emerald-100 text-emerald-800'],
  declined: ['Đã từ chối', 'Declined', 'bg-rose-100 text-rose-800'],
  cancelled: ['Đã hủy', 'Cancelled', 'bg-slate-100 text-slate-600']
};

const returnStatuses = {
  pending: ['Chờ duyệt', 'Pending'],
  approved: ['Đã duyệt hoàn tiền', 'Approved'],
  refunded: ['Đã hoàn tiền', 'Refunded'],
  rejected: ['Từ chối', 'Rejected']
};

const orderFilterGroups = [
  ['all', 'Tất cả', 'All'],
  ['processing', 'Đang xử lý', 'Processing'],
  ['shipping', 'Đang vận chuyển', 'In transit'],
  ['delivered', 'Đã giao', 'Delivered'],
  ['lost', 'Thất lạc', 'Lost'],
  ['cancelled', 'Đã hủy', 'Cancelled']
];

export default function OrdersPage() {
  const { user, lang, countries, t, addToCart, showToast } = useStorefront();
  const { confirm } = useDialog();
  const navigate = useNavigate();
  const vi = lang === 'vi';
  const [params, setParams] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  // Keep filters with this history entry. A notification opens a clean order view.
  const { state } = useLocation();
  const tabParam = params.get('tab');
  const { activeSection: savedSection = 'orders', orderSearch = '', statusFilter = 'all' } = state?.orderView || {};
  // Deep links such as /orders?tab=rfq (RFQ notifications, checkout hint) open the RFQ list directly.
  const activeSection = tabParam === 'rfq' ? 'rfq' : savedSection;
  const changeView = (changes, order = '') => {
    setParams(order ? { order } : {}, {
      replace: true,
      state: { orderView: { activeSection, orderSearch, statusFilter, ...changes } }
    });
  };
  const orderSearchRef = useRef(null);
  const uploadToken = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnForm, setReturnForm] = useState({ reason: 'damaged_in_transit', resolutionType: 'refund', description: '', requestedRefundUSD: '', evidenceImages: [], selectedItemIds: [], selectedItemQty: {} });
  const [returnUploading, setReturnUploading] = useState(false);
  const [returnSaving, setReturnSaving] = useState(false);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [justDeliveredOrder, setJustDeliveredOrder] = useState('');
  const [retryingDocId, setRetryingDocId] = useState('');
  const [evidenceLightbox, setEvidenceLightbox] = useState(null);
  const [returnTrackingDraft, setReturnTrackingDraft] = useState({});
  const [savingTrackingId, setSavingTrackingId] = useState('');
  const userId = user?.id;
  const filteredOrders = orders.filter((o) => {
    if (statusFilter === 'processing' && !['pending_payment', 'paid', 'processing', 'packed'].includes(o.status)) return false;
    if (statusFilter === 'shipping' && !['customs_clearance', 'cleared', 'in_transit'].includes(o.status)) return false;
    if (statusFilter === 'delivered' && o.status !== 'delivered') return false;
    if (statusFilter === 'lost' && o.status !== 'lost') return false;
    if (statusFilter === 'cancelled' && o.status !== 'cancelled') return false;
    const q = orderSearch.trim().toLowerCase();
    if (!q) return true;
    const itemsText = (o.items || []).map((it) => `${it.nameVi} ${it.nameEn}`).join(' ');
    return `${o.orderNumber} ${o.destinationCountry} ${o.carrierName} ${itemsText}`.toLowerCase().includes(q);
  });
  const selectedIndex = filteredOrders.findIndex(order => order.orderNumber === params.get('order'));
  const selectedOrder = filteredOrders[Math.max(0, selectedIndex)];
  const orderPage = Math.floor(Math.max(0,selectedIndex) / ORDERS_PAGE_SIZE) + 1;
  const selectPage = page => {
    const order = filteredOrders[(page-1)*ORDERS_PAGE_SIZE];
    changeView({}, order?.orderNumber);
  };
  const selectedId = selectedOrder?._id;
  useEffect(() => {
    uploadToken.current++;
    setCancelOpen(false);
    setCancelReason('');
    setReturnOpen(false);
    setReturnUploading(false);
    setReturnForm({reason:'damaged_in_transit', resolutionType:'refund', description:'', requestedRefundUSD:'', evidenceImages:[], selectedItemIds:[], selectedItemQty:{}});
    setEvidenceLightbox(null);
  }, [selectedId]);
  useEffect(() => {
    if (!loading && !error && params.has('order') && selectedIndex < 0) {
      setParams(selectedOrder ? {order:selectedOrder.orderNumber} : {}, {replace:true, state});
    }
  }, [loading,error,params,selectedIndex,selectedOrder,setParams,state]);
  const orderReturns = selectedOrder
    ? returnsList.filter((r) => String(r.orderId) === String(selectedOrder._id))
    : [];
  const hasActiveReturn = orderReturns.some((r) => ['pending', 'approved'].includes(r.status));
  // Variant lines of the same product are claimed together (the claim API is keyed by productId).
  const returnableItems = (() => {
    const map = new Map();
    for (const it of selectedOrder?.items || []) {
      const key = String(it.productId);
      const prev = map.get(key);
      if (prev) {
        prev.qty += it.qty;
        prev.lineTotalUSD = Number(prev.lineTotalUSD || 0) + Number(it.lineTotalUSD || 0);
        prev.unitPriceUSD = prev.qty > 0 ? prev.lineTotalUSD / prev.qty : 0;
      } else {
        map.set(key, { ...it });
      }
    }
    return [...map.values()];
  })();
  // Item-level vouchers reduce what the buyer actually paid per unit, so item refunds are prorated.
  // Free-shipping vouchers only waive shipping and must not shrink item refunds.
  const orderDiscountUSD = Number(selectedOrder?.discountUSD || 0);
  const orderSubtotalUSD = Number(selectedOrder?.subtotalUSD || 0);
  const isShippingDiscount = orderDiscountUSD > 0 && Math.abs(orderDiscountUSD - Number(selectedOrder?.shippingFeeUSD || 0)) < 0.01;
  const discountFactor = orderDiscountUSD > 0 && orderSubtotalUSD > 0 && !isShippingDiscount
    ? Math.max(0, (orderSubtotalUSD - orderDiscountUSD) / orderSubtotalUSD)
    : 1;
  const totalRefundedUSD = Number(
    orderReturns
      .filter((r) => r.status === 'refunded')
      .reduce((sum, r) => sum + Number(r.refundedAmountUSD ?? r.requestedRefundUSD ?? 0), 0)
      .toFixed(2)
  );
  const remainingRefundableUSD = selectedOrder
    ? Math.max(0, Number((Number(selectedOrder.totalUSD || 0) - totalRefundedUSD).toFixed(2)))
    : 0;
  const suggestedRefundUSD = selectedOrder?.status === 'delivered'
    ? Math.min(remainingRefundableUSD, Number(((orderSubtotalUSD || remainingRefundableUSD) * discountFactor).toFixed(2)))
    : remainingRefundableUSD;
  const statusLabel = (status) => statuses[status]?.[vi ? 0 : 1] || status;
  const date = (value) => new Date(value).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { dateStyle: 'medium' });
  const total = (order) => formatLocalAmount(order.totalLocal ?? order.totalUSD, order.currency, lang);
  const requestOnly = selectedOrder?.cancellationMode === 'request';
  const canCancel = requestOnly || selectedOrder?.cancellationMode === 'direct';
  // While a claim (e.g. lost parcel) is open, confirming delivery would contradict the claim.
  const canConfirmDelivery = selectedOrder?.status === 'in_transit' && remainingRefundableUSD > 0 && !hasActiveReturn;
  const rejectedReturnsCount = orderReturns.filter((r) => r.status === 'rejected').length;
  const resolveOrderDeliveredMs = (ord) => {
    if (!ord) return null;
    if (ord.deliveredAt) {
      const ms = new Date(ord.deliveredAt).getTime();
      if (Number.isFinite(ms)) return ms;
    }
    const tl = Array.isArray(ord.timeline) ? ord.timeline : [];
    for (let i = tl.length - 1; i >= 0; i -= 1) {
      if (tl[i]?.status === 'delivered' && tl[i]?.timestamp) {
        const ms = new Date(tl[i].timestamp).getTime();
        if (Number.isFinite(ms)) return ms;
      }
    }
    return null;
  };
  const deliveredAtMs = resolveOrderDeliveredMs(selectedOrder);
  const returnWindowExpired = Boolean(
    selectedOrder?.status === 'delivered' &&
    deliveredAtMs &&
    Date.now() - deliveredAtMs > 14 * 24 * 60 * 60 * 1000
  );
  const returnLimitReached = rejectedReturnsCount >= 2;
  const canReturn =
    selectedOrder &&
    ['delivered', 'in_transit', 'cleared','customs_clearance'].includes(selectedOrder.status) &&
    !hasActiveReturn &&
    remainingRefundableUSD >= 0.01 &&
    !returnWindowExpired &&
    !returnLimitReached;

  const handleRetryDocument = async (order) => {
    if (!order?._id || retryingDocId) return;
    setRetryingDocId(order._id);
    try {
      const res = await apiRequest(`/api/orders/${order._id}/retry-post-actions`, { method: 'POST' });
      if (res?.order) {
        setOrders((prev) => prev.map((o) => (o._id === order._id ? { ...o, ...res.order } : o)));
      }
      if (res?.postCheckoutStatus?.documentStatus === 'ready') {
        showToast(vi ? 'Chứng từ hải quan đã sẵn sàng.' : 'Customs documents are ready.');
      } else {
        showToast(vi ? 'Chứng từ vẫn đang được xử lý, vui lòng thử lại sau.' : 'Documents are still generating, please retry shortly.', 'info');
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setRetryingDocId('');
    }
  };

  const [buyingAgain,setBuyingAgain] = useState(false);
  const handleBuyAgain = async () => {
    if (!selectedOrder || buyingAgain) return;
    setBuyingAgain(true);
    try {
      const products = await Promise.all(selectedOrder.items.map(it =>
        apiRequest('/api/products/' + it.productId).then(d => d.product).catch(() => null)
      ));
      let added = 0;
      let shortened = 0;
      products.forEach((product, index) => {
        const item = selectedOrder.items[index];
        if (!product?.isActive) return;
        const variant = item.variantSku
          ? (product.variants || []).find((v) => String(v.sku).toUpperCase() === String(item.variantSku).toUpperCase())
          : null;
        if (item.variantSku && !variant) return;
        const available = Math.max(0, Number(variant ? variant.stock : product.stock) || 0);
        if (available <= 0) return;
        const qty = Math.min(item.qty, available);
        if (addToCart(product, qty, { ...(variant ? { variant } : {}), silent: true })) {
          added++;
          if (qty < item.qty) shortened++;
        }
      });
      const unavailable = products.length - added;
      if (unavailable > 0) {
        showToast(vi ? `${unavailable} sản phẩm đã ngừng bán hoặc hết hàng nên không thể mua lại.` : `${unavailable} item(s) are discontinued or sold out and were skipped.`, 'error');
      } else if (shortened > 0) {
        showToast(vi ? 'Một số sản phẩm chỉ còn ít hàng — đã thêm theo số lượng tồn kho hiện có.' : 'Some items are low in stock — added the quantity currently available.', 'info');
      } else if (added) {
        showToast(vi ? 'Đã thêm lại toàn bộ sản phẩm vào giỏ.' : 'All items were added back to your cart.');
      }
      if (added) navigate('/'+lang+'/cart');
    } finally { setBuyingAgain(false); }
  };

  const handleEvidenceUpload = async (e) => {
    const selected = e.target.files;
    if (!selected?.length) return;
    const remaining = Math.max(0, 4 - returnForm.evidenceImages.length);
    if (remaining === 0) {
      showToast(vi ? 'Tối đa 4 ảnh bằng chứng.' : 'Maximum 4 evidence photos.', 'error');
      return;
    }
    const token = ++uploadToken.current;
    setReturnUploading(true);
    try {
      const urls = await uploadImages(Array.from(selected).slice(0, remaining));
      if (token !== uploadToken.current) return;
      setReturnForm((prev) => ({ ...prev, evidenceImages: [...prev.evidenceImages, ...urls].slice(0, 4) }));
      showToast(vi ? `Đã đính kèm ${urls.length} ảnh bằng chứng.` : `Attached ${urls.length} evidence photo(s).`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      if (token === uploadToken.current) setReturnUploading(false);
      e.target.value = '';
    }
  };

  const handleConfirmDelivery = async () => {
    if (!selectedOrder) return;
    const ok = await confirm({
      tone: 'primary',
      title: vi ? `Xác nhận đã nhận đơn ${selectedOrder.orderNumber}?` : `Confirm delivery for ${selectedOrder.orderNumber}?`,
      message: vi
        ? 'Xác nhận bạn đã nhận đủ kiện hàng. Đơn hàng sẽ hoàn tất để quyết toán cho xưởng và mở phần đánh giá sản phẩm (vẫn giữ quyền đổi trả trong 14 ngày nếu có lỗi).'
        : 'Confirm that you have received your parcel. The order will be marked delivered, workshop settlement will proceed, and product reviews will open (14-day return protection still applies).',
      confirmLabel: vi ? 'Đã nhận được hàng' : 'Confirm delivery',
      cancelLabel: vi ? 'Để sau' : 'Not yet'
    });
    if (!ok) return;
    setConfirmingDelivery(true);
    try {
      await apiRequest(`/api/orders/${selectedOrder._id}/confirm-delivery`, { method: 'POST' });
      setJustDeliveredOrder(selectedOrder.orderNumber);
      showToast(vi ? `Đã xác nhận nhận hàng cho đơn ${selectedOrder.orderNumber}.` : `Confirmed delivery for ${selectedOrder.orderNumber}.`);
      setAttempt((v) => v + 1);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setConfirmingDelivery(false);
    }
  };

  const handleOpenReturn = async (e) => {
    e.preventDefault();
    if (!selectedOrder || returnSaving || returnOpen !== selectedId || returnUploading) return;
    setReturnSaving(true);
    const claimedItems = returnableItems
      .filter((it) => (returnForm.selectedItemIds || []).includes(String(it.productId)))
      .map((it) => {
        const pid = String(it.productId);
        const chosenQty = Math.min(it.qty, Math.max(1, Number(returnForm.selectedItemQty?.[pid] || it.qty)));
        return { productId: it.productId, qty: chosenQty };
      });
    try {
      await apiRequest('/api/returns', {
        method: 'POST',
        body: {
          orderId: selectedOrder._id,
          reason: returnForm.reason,
          resolutionType: selectedOrder.status === 'delivered' ? returnForm.resolutionType : 'refund',
          description: returnForm.description,
          evidenceImages: returnForm.evidenceImages,
          ...(claimedItems.length > 0 ? { claimedItems } : {}),
          requestedRefundUSD: Number(returnForm.requestedRefundUSD || remainingRefundableUSD)
        }
      });
      showToast(vi ? 'Đã gửi yêu cầu đổi trả / hoàn tiền.' : 'Return request submitted.');
      setReturnOpen(false);
      setReturnForm({ reason: 'damaged_in_transit', resolutionType: 'refund', description: '', requestedRefundUSD: '', evidenceImages: [], selectedItemIds: [], selectedItemQty: {} });
      setAttempt((v) => v + 1);
    } catch (err) {
      if (err.status === 409 || err.code === 'ACTIVE_RETURN_EXISTS') {
        showToast(
          vi
            ? 'Đơn hàng này đang có một yêu cầu đổi trả chờ xử lý. Đã tải lại trạng thái mới nhất.'
            : 'An active return claim already exists for this order. Reloaded latest status.',
          'info'
        );
        setReturnOpen(false);
        setAttempt((v) => v + 1);
      } else {
        showToast(err.message, 'error');
      }
    } finally {
      setReturnSaving(false);
    }
  };

  const saveReturnTracking = async (ret) => {
    const value = String(returnTrackingDraft[ret._id] ?? ret.returnTrackingNumber ?? '').trim();
    if (value.length < 3) {
      showToast(vi ? 'Vui lòng nhập mã vận đơn gửi trả hợp lệ (tối thiểu 3 ký tự).' : 'Please enter a valid return tracking number (min 3 characters).', 'error');
      return;
    }
    setSavingTrackingId(ret._id);
    try {
      await apiRequest(`/api/returns/${ret._id}/return-tracking`, { method: 'PATCH', body: { returnTrackingNumber: value } });
      showToast(vi ? 'Đã gửi mã vận đơn hoàn hàng tới bộ phận vận hành.' : 'Return tracking number sent to Operations.');
      setReturnTrackingDraft((prev) => { const next = { ...prev }; delete next[ret._id]; return next; });
      setAttempt((v) => v + 1);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingTrackingId('');
    }
  };

  const checkoutAcceptedRfq = inq => navigate('/' + lang + '/checkout?inquiryId=' + encodeURIComponent(inq._id));

  const respondRfq = async (inq, decision) => {
    try {
      await apiRequest(`/api/inquiries/${inq._id}/respond`, {
        method: 'PATCH',
        body: {
          decision,
          ...(decision === 'accepted' ? { expectedQuotedUnitPriceUSD: inq.quotedUnitPriceUSD } : {})
        }
      });
      showToast(decision === 'accepted' ? (vi ? 'Đã chấp nhận báo giá sỉ.' : 'Quote accepted.') : (vi ? 'Đã từ chối báo giá.' : 'Quote declined.'));
      setAttempt((v) => v + 1);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const cancelRfq = async (inq) => {
    const ok = await confirm({
      tone: 'danger',
      title: vi ? 'Hủy yêu cầu báo giá sỉ?' : 'Cancel wholesale quote request?',
      message: vi
        ? `Yêu cầu báo giá sỉ cho "${inq.productName}" sẽ bị hủy và không thể khôi phục.`
        : `Your wholesale quote request for "${inq.productName}" will be cancelled and cannot be reopened.`,
      confirmLabel: vi ? 'Hủy yêu cầu' : 'Cancel request',
      cancelLabel: vi ? 'Quay lại' : 'Keep request'
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/inquiries/${inq._id}/cancel`, { method: 'POST' });
      showToast(vi ? 'Đã hủy yêu cầu báo giá sỉ.' : 'Wholesale quote request cancelled.');
      setAttempt((v) => v + 1);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelOrder = async (e) => {
    e.preventDefault();
    if (!selectedOrder || cancelling || cancelOpen !== selectedId) return;
    setCancelling(true);
    try {
      const response = await apiRequest(`/api/orders/${selectedOrder._id}/cancel`, {
        method: 'POST',
        body: { expectedStatus:selectedOrder.status, reason: cancelReason.trim() || (vi ? 'Khách hàng yêu cầu hủy' : 'Cancelled by buyer') }
      });
      showToast(response.order.status === 'cancelled'
        ? (vi ? 'Đơn đã hủy. Xem chi tiết hoàn tiền trong đơn.' : 'Cancelled. See refund details in your order.')
        : (vi ? 'Đã gửi yêu cầu hủy tới vận hành.' : 'Cancellation sent for review.'));
      setCancelOpen(false);
      setCancelReason('');
      setAttempt((value) => value + 1);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCancelling(false);
    }
  };

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setOrders([]);
    setReturnsList([]);
    Promise.all([
      apiRequest('/api/orders/mine', { signal: controller.signal }),
      apiRequest('/api/returns/mine', { signal: controller.signal }),
      apiRequest('/api/inquiries/mine', { signal: controller.signal }).catch(() => ({ inquiries: [] }))
    ])
      .then(([ordData, retData, rfqData]) => {
        setOrders(ordData.orders || []);
        setReturnsList(retData.returns || []);
        setInquiries(rfqData.inquiries || []);
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [userId, attempt, tabParam]);

  if (!user) {
    return (
      <div className="shop-container shop-page space-y-4 text-center">
        <h1 className="shop-page-title">{t.nav.orders}</h1>
        <Link to={`/${lang}/auth`} state={{ from: `/${lang}/orders${params.size ? '?' + params.toString() : ''}` }} className="shop-button">
          {lang === 'vi' ? 'Đăng nhập để xem đơn hàng' : 'Sign in to view your export orders'}
        </Link>
      </div>
    );
  }

  const destCfg = selectedOrder
    ? countries.find((c) => c.code === selectedOrder.destinationCountry)
    : null;
  const isDocPending = Boolean(
    selectedOrder &&
    !selectedOrder.documentNumber &&
    ['pending', 'failed'].includes(selectedOrder.postCheckout?.documentStatus)
  );
  const docNumber = !isDocPending && selectedOrder && selectedOrder.status !== 'cancelled'
    ? (selectedOrder.documentNumber || `INV-${selectedOrder.orderNumber.replace(/^VB-/, '')}`)
    : '';

  return (
    <div className="shop-container shop-page space-y-4 sm:space-y-5">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-5">
        <h1 className="shop-page-title">{t.nav.orders}</h1>
        <div role="group" aria-label={vi ? 'Chọn danh sách' : 'Choose list'} className="inline-flex gap-1 rounded-xl border border-[#d9e0d5] bg-white p-1 text-[13px] font-semibold">
          {[
            ['orders', t.nav.orders, orders.length],
            ['rfq', vi ? 'Báo giá sỉ' : 'Wholesale quotes', inquiries.length]
          ].map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              aria-pressed={activeSection === key}
              onClick={() => changeView({ activeSection: key }, params.get('order'))}
              className={`min-h-9 whitespace-nowrap rounded-lg px-2.5 tabular-nums transition-colors sm:px-3 ${
                activeSection === key ? 'bg-[#234332] text-white' : 'text-[#43574a] hover:bg-[#eef2e9]'
              }`}
            >
              {label} ({count})
            </button>
          ))}
        </div>
      </header>

      {activeSection === 'rfq' ? (
        <div className="space-y-3">
          {inquiries.length === 0 ? (
            <div className="shop-panel p-10 text-center text-sm text-slate-600">
              {vi ? 'Bạn chưa gửi yêu cầu báo giá sỉ nào.' : 'You have no wholesale RFQs yet.'}
            </div>
          ) : inquiries.map((inq) => (
            <article key={inq._id} className="shop-panel p-5 space-y-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>{inq.productName}</strong>
                {(() => {
                  const rm = rfqStatuses[inq.status] || [inq.status, inq.status, 'bg-slate-100 text-slate-700'];
                  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${rm[2]}`}>{rm[vi ? 0 : 1]}</span>;
                })()}
              </div>
              <div className="text-xs text-slate-600">
                {vi ? 'Số lượng' : 'Quantity'}: <strong>{inq.requestedQty}</strong> · {t.shippingTerms[inq.incoterms] || inq.incoterms} · {vi ? 'Nơi giao' : 'Destination'}: <strong>{countries.find((market) => market.code === inq.destinationCountry)?.name[lang] || inq.destinationCountry}</strong>
              </div>
              <div className="text-xs text-slate-500">
                {vi ? 'Gửi ngày' : 'Sent'} {date(inq.createdAt)}
                {Number(inq.targetUnitPriceUSD) > 0 && (
                  <> · {vi ? 'Giá mục tiêu' : 'Target price'}: <strong>${Number(inq.targetUnitPriceUSD).toFixed(2)}/{vi ? 'sp' : 'pc'}</strong></>
                )}
              </div>
              {inq.notes && <p className="text-xs italic text-slate-600">“{inq.notes}”</p>}
              {inq.quotedUnitPriceUSD && (
                <div className="rounded-lg bg-[#f4f7f1] p-3 text-xs text-[#1d3026]">
                  {vi ? 'Báo giá từ xưởng' : 'Workshop quote'}: <strong>${inq.quotedUnitPriceUSD}/sp</strong> ({vi ? 'tổng' : 'total'} <strong>${(inq.quotedUnitPriceUSD * inq.requestedQty).toFixed(2)}</strong>) · {inq.leadTimeDays} {vi ? 'ngày' : 'days'} {inq.sellerNote && `— ${inq.sellerNote}`}
                </div>
              )}
              {inq.expiresAt && <p className="text-xs">{vi ? 'Áp dụng một lần, hết hạn ' : 'Single use, expires '}{date(inq.expiresAt)}</p>}
              {inq.incoterms === 'FOB' && <p>{vi ? 'Liên hệ xưởng để thỏa thuận FOB.' : 'Contact the workshop for FOB.'}</p>}
              {inq.status === 'open' && (
                <div className="pt-2">
                  <button type="button" onClick={() => cancelRfq(inq)} className="shop-button-outline !py-1.5 text-xs !text-rose-700 !border-rose-300">{vi ? 'Hủy yêu cầu' : 'Cancel request'}</button>
                </div>
              )}
              {inq.status === 'quoted' && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <button type="button" disabled={inq.incoterms === 'FOB'} onClick={() => respondRfq(inq, 'accepted')} className="shop-button !py-1.5 text-xs">{vi ? 'Chấp nhận báo giá' : 'Accept quote'}</button>
                  <button type="button" onClick={() => respondRfq(inq, 'declined')} className="shop-button-outline !py-1.5 text-xs !text-rose-700 !border-rose-300">{vi ? 'Từ chối' : 'Decline'}</button>
                </div>
              )}
              {inq.status === 'converted' && <p className="font-mono text-sm">{inq.orderNumber}</p>}
              {inq.status === 'accepted' && inq.incoterms !== 'FOB' && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <button type="button" onClick={() => checkoutAcceptedRfq(inq)} className="shop-button !py-1.5 text-xs">
                    {vi ? 'Thanh toán theo giá sỉ đã chốt' : 'Checkout with negotiated price'}
                  </button>
                  <button type="button" onClick={() => cancelRfq(inq)} className="shop-button-outline !py-1.5 text-xs !text-rose-700 !border-rose-300">
                    {vi ? 'Hủy yêu cầu' : 'Cancel request'}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : loading ? (
        <p role="status" className="text-slate-600">{t.common.loading}</p>
      ) : error ? (
        <div className="shop-panel space-y-4 p-8 text-center" role="alert">
          <p>{vi ? 'Chưa tải được đơn hàng.' : 'Orders could not be loaded.'}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="shop-button">{vi ? 'Thử lại' : 'Retry'}</button>
        </div>
      ) : orders.length === 0 ? (
        <div className="shop-panel space-y-4 p-10 text-center">
          <p>{vi ? 'Bạn chưa có đơn hàng nào.' : 'You have no orders yet.'}</p>
          <Link to={`/${lang}/catalog`} className="shop-button">{t.nav.catalog}</Link>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="shop-panel grid !rounded-xl lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-center lg:p-1.5">
            <div
              role="group"
              aria-label={vi ? 'Lọc theo trạng thái đơn hàng' : 'Filter by order status'}
              className="flex min-w-0 gap-1 overflow-x-auto p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:py-0 lg:pl-0"
            >
              {orderFilterGroups.map(([key, labelVi, labelEn]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={statusFilter === key}
                  onClick={() => changeView({ statusFilter: key })}
                  className={`min-h-10 shrink-0 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition-colors focus-visible:-outline-offset-2 focus-visible:outline-current ${
                    statusFilter === key
                      ? 'bg-[#234332] text-white'
                      : 'text-[#43574a] hover:bg-[#eef2e9]'
                  }`}
                >
                  {vi ? labelVi : labelEn}
                </button>
              ))}
            </div>
            <div className="min-w-0 border-t border-[#e6e9e0] p-1.5 lg:border-l lg:border-t-0 lg:py-0 lg:pl-2.5 lg:pr-0">
              <div className="flex min-h-10 min-w-0 items-center gap-2 rounded-lg border border-[#d6dcce] bg-[#f5f7f2] px-2.5 text-sm text-[#43574a] focus-within:border-[#234332] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#234332]/15">
                <Search size={16} className="shrink-0" aria-hidden="true" />
                <input
                  ref={orderSearchRef}
                  type="search"
                  aria-label={vi ? 'Tìm theo mã đơn, quốc gia hoặc sản phẩm' : 'Search by order number, country or product'}
                  spellCheck={false}
                  value={orderSearch}
                  onChange={(e) => changeView({ orderSearch: e.target.value })}
                  placeholder={vi ? 'Tìm đơn hàng…' : 'Search orders…'}
                  className="shop-composite-input min-w-0 flex-1 bg-transparent py-2 text-[#1d3026] outline-none placeholder:text-[#627166] [&::-webkit-search-cancel-button]:hidden"
                />
                {orderSearch && (
                  <button
                    type="button"
                    aria-label={vi ? 'Xóa từ khóa tìm đơn' : 'Clear order search'}
                    onClick={() => {
                      changeView({ orderSearch: '' });
                      orderSearchRef.current?.focus();
                    }}
                    className="grid size-7 shrink-0 place-items-center rounded-md text-[#526056] hover:bg-[#e7ecdf]"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {(() => {
            const totalPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PAGE_SIZE));
            const safePage = Math.min(orderPage, totalPages);
            const pagedOrders = filteredOrders.slice((safePage - 1) * ORDERS_PAGE_SIZE, safePage * ORDERS_PAGE_SIZE);
            return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {filteredOrders.length === 0 ? (
              <section className="shop-panel grid justify-items-center gap-3 px-4 py-8 text-center sm:py-10 lg:col-span-full">
                <span className="grid size-10 place-items-center rounded-xl bg-[#edf2ea] text-brand-800" aria-hidden="true">
                  <Search size={20} />
                </span>
                <div className="space-y-1" role="status">
                  <h2 className="text-base font-semibold text-[#1d3026]">{vi ? 'Không tìm thấy đơn hàng' : 'No orders found'}</h2>
                  <p className="text-sm text-slate-600">
                    {vi ? 'Thử mã đơn khác hoặc chọn trạng thái khác.' : 'Try a different order number or status.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    changeView({ orderSearch: '', statusFilter: 'all' });
                    orderSearchRef.current?.focus();
                  }}
                  className="shop-button-outline"
                >
                  {vi ? 'Xem tất cả đơn hàng' : 'View all orders'}
                </button>
              </section>
            ) : (
              <div className="min-w-0 space-y-3 lg:col-span-5">
                {pagedOrders.map((o) => {
                  const statusTone = statuses[o.status]?.[2] || 'bg-slate-100 text-slate-700';
                  return (
                    <button
                      type="button"
                      key={o._id}
                      aria-pressed={selectedOrder?._id === o._id}
                      onClick={() => changeView({}, o.orderNumber)}
                      className={`shop-panel block w-full p-4 text-left transition ${
                        selectedOrder?._id === o._id ? '!border-[#234c38] ring-1 ring-[#234c38]' : 'hover:!border-[#234c38]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className="font-mono font-semibold text-sm text-slate-900">{o.orderNumber}</span>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium ${statusTone}`}>
                          {statusLabel(o.status)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
                        <span>
                          {date(o.createdAt)} · {o.destinationCountry}
                        </span>
                        <strong className="text-[#1d3026] text-sm font-semibold tabular-nums">
                          {total(o)}
                        </strong>
                      </div>
                      <span className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#234c38]">{vi ? 'Xem chi tiết' : 'Order details'} <ChevronRight size={14} /></span>
                    </button>
                  );
                })}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between rounded-xl border border-[#e3e4d9] bg-white px-3.5 py-2.5 text-xs text-slate-600">
                    <span className="tabular-nums">
                      {(safePage - 1) * ORDERS_PAGE_SIZE + 1}–{Math.min(safePage * ORDERS_PAGE_SIZE, filteredOrders.length)} / {filteredOrders.length}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => selectPage(safePage - 1)}
                        className="rounded-lg border border-[#d9e0d5] px-2.5 py-1 font-medium hover:bg-[#f4f7f1] disabled:opacity-40"
                      >
                        {vi ? 'Trước' : 'Prev'}
                      </button>
                      <span className="px-1.5 tabular-nums">{safePage}/{totalPages}</span>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => selectPage(safePage + 1)}
                        className="rounded-lg border border-[#d9e0d5] px-2.5 py-1 font-medium hover:bg-[#f4f7f1] disabled:opacity-40"
                      >
                        {vi ? 'Sau' : 'Next'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

          {selectedOrder && (
            <section className="shop-panel min-w-0 space-y-5 p-4 sm:p-5 lg:col-span-7 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <div className="text-xs text-slate-500">{vi ? 'Theo dõi đơn hàng' : 'Shipment tracking'}</div>
                  <div className="text-xl font-extrabold text-slate-900 font-mono">{selectedOrder.orderNumber}</div>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <div>{t.shippingTerms[selectedOrder.incoterms] || selectedOrder.incoterms}</div>
                  <div>{vi ? 'Vận chuyển' : 'Carrier'}: <strong>{selectedOrder.carrierName}</strong></div>
                </div>
              </div>

              {(selectedOrder.trackingNumber || selectedOrder.orderNote || selectedOrder.giftWrap) && (
                <div className="grid gap-2 rounded-xl border border-[#e3e4d9] bg-[#fafaf6] p-3 text-xs text-slate-700 sm:grid-cols-2">
                  {selectedOrder.trackingNumber && (
                    <div className="inline-flex items-center gap-1.5">
                      <Truck size={14} className="text-[#234c38]" /> {vi ? 'Mã vận đơn' : 'Tracking number'}: <strong className="font-mono">{selectedOrder.trackingNumber}</strong>
                    </div>
                  )}
                  {selectedOrder.giftWrap && (
                    <div className="inline-flex items-center gap-1.5">
                      <Gift size={14} className="text-rose-700" /> {vi ? 'Gói quà' : 'Gift wrapped'}{selectedOrder.giftMessage ? ` — “${selectedOrder.giftMessage}”` : ''}
                    </div>
                  )}
                  {selectedOrder.orderNote && (
                    <div className="sm:col-span-2">{vi ? 'Ghi chú đơn' : 'Order note'}: {selectedOrder.orderNote}</div>
                  )}
                </div>
              )}
              {selectedOrder.cancellationMode === 'pending' && <p role="status">{vi ? 'Đang chờ vận hành duyệt hủy.' : 'Cancellation under review.'}</p>}
              {selectedOrder.cancellation?.state === 'declined' && <p>{vi ? 'Từ chối hủy · ' : 'Cancellation declined · '}{selectedOrder.cancellation.decisionNote}</p>}
              {selectedOrder.status === 'cancelled' && (
                <div className="rounded-xl bg-stone-100 p-4 text-sm">
                  <p>{selectedOrder.cancellation?.reason || selectedOrder.timeline.at(-1)?.note}</p>
                  {selectedOrder.cancellation?.refundedAt && <strong>{vi ? 'Đã hoàn tiền' : 'Refund completed'} · USD {Number(selectedOrder.cancellation.refundUSD || 0).toFixed(2)}</strong>}
                </div>
              )}
              {destCfg && (
                <Suspense fallback={<p role="status" className="text-sm text-slate-600">{t.common.loading}</p>}>
                  <RouteMap
                    destinationName={destCfg.name[lang]}
                    destinationCoords={destCfg.coordinates}
                    hubName={destCfg.customsHubName}
                    carrier={selectedOrder.carrier}
                    height={230}
                  />
                </Suspense>
              )}

              <div>
                <h3 className="text-xs font-bold text-slate-700 uppercase mb-2 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-brand-600" /> {vi ? 'Sản phẩm trong đơn' : 'Order items'}
                </h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {selectedOrder.items.map((it, idx) => (
                    <div key={idx} className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        {it.slug ? (
                          <Link to={`/${lang}/products/${it.slug}`} className="font-bold text-slate-900 hover:text-brand-700 hover:underline">
                            {lang === 'vi' ? it.nameVi : it.nameEn} × {it.qty}
                          </Link>
                        ) : (
                          <div className="font-bold text-slate-900">{lang === 'vi' ? it.nameVi : it.nameEn} × {it.qty}</div>
                        )}
                        <div className="text-slate-500">{it.variantLabel ? `${it.variantLabel} • ` : ''}HS {it.hsCode} • {it.sellerName} ({it.originProvince})</div>
                      </div>
                      <div className="flex items-center justify-between gap-3 shrink-0">
                        {selectedOrder.status === 'delivered' && it.slug && (
                          <Link to={`/${lang}/products/${it.slug}#product-reviews`} className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 hover:bg-amber-100">
                            <Star size={11} /> {vi ? 'Đánh giá' : 'Review'}
                          </Link>
                        )}
                        <div className="font-bold text-slate-900">${it.lineTotalUSD.toFixed(2)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-slate-700 uppercase mb-2 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-brand-600" /> {vi ? 'Tiến độ giao hàng' : 'Delivery timeline'}
                </h3>
                <div className="space-y-2 border-l-2 border-brand-200 pl-4 ml-1 text-xs">
                  {selectedOrder.timeline?.map((step, i) => (
                    <div key={i}>
                      <div className="font-bold text-slate-900">{statusLabel(step.status)} · {step.location}</div>
                      <div className="text-slate-500">{[customerTimelineNote(step), date(step.timestamp)].filter(Boolean).join(' · ')}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {docNumber ? (
                  <>
                    <a href={`/api/documents/${docNumber}/pdf`} className="shop-button"><FileDown size={16} /> {vi ? 'Tải chứng từ' : 'Download documents'}</a>
                    <Link to={`/${lang}/verify/${docNumber}`} className="shop-button-outline"><ShieldCheck size={16} /> {t.nav.verify}</Link>
                  </>
                ) : selectedOrder.status !== 'cancelled' ? (
                  <button
                    type="button"
                    disabled={retryingDocId === selectedOrder._id}
                    onClick={() => handleRetryDocument(selectedOrder)}
                    className="shop-button-outline !border-amber-400 !bg-amber-50 !text-amber-900"
                  >
                    {retryingDocId === selectedOrder._id
                      ? (vi ? 'Đang tải lại chứng từ…' : 'Refreshing documents…')
                      : (vi ? 'Đang tạo chứng từ · Tải lại trạng thái' : 'Generating documents · Refresh')}
                  </button>
                ) : null}
                <button type="button" disabled={buyingAgain} onClick={handleBuyAgain} className="shop-button-outline"><Repeat size={16} /> {vi ? 'Mua lại' : 'Buy again'}</button>
                {(() => {
                  const uniqueSellers = [...new Map((selectedOrder.items || []).filter((it) => it.sellerId).map((it) => [String(it.sellerId), it])).values()];
                  return uniqueSellers.map((it) => (
                    <Link
                      key={String(it.sellerId)}
                      to={`/${lang}/messages?sellerId=${encodeURIComponent(it.sellerId)}${it.productId ? `&productId=${encodeURIComponent(it.productId)}` : ''}`}
                      className="shop-button-outline"
                    >
                      <MessageCircle size={16} />{' '}
                      {uniqueSellers.length > 1
                        ? (vi ? `Chat: ${it.sellerName}` : `Chat: ${it.sellerName}`)
                        : (vi ? 'Nhắn tin xưởng' : 'Chat workshop')}
                    </Link>
                  ));
                })()}
                {canConfirmDelivery && (
                  <button
                    type="button"
                    disabled={confirmingDelivery}
                    onClick={handleConfirmDelivery}
                    className="shop-button !bg-emerald-700 !border-emerald-700 hover:!bg-emerald-800"
                  >
                    <CheckCircle2 size={16} />
                    {confirmingDelivery ? (vi ? 'Đang xác nhận…' : 'Confirming…') : (vi ? 'Đã nhận được hàng' : 'Confirm delivery')}
                  </button>
                )}
                {canReturn && (
                  <button
                    type="button"
                    onClick={() => {
                      setReturnForm((f) => ({ ...f, reason: selectedOrder.status === 'in_transit' ? 'shipment_issue' : selectedOrder.status === 'delivered' ? 'damaged_in_transit' : 'customs_issue', resolutionType: 'refund', requestedRefundUSD: suggestedRefundUSD.toFixed(2), selectedItemIds: [], selectedItemQty: {} }));
                      setReturnOpen((v) => v ? false : selectedId);
                    }}
                    className="shop-button-outline !border-amber-500 !text-amber-800 hover:!bg-amber-50"
                  >
                    <RotateCcw size={16} />{' '}
                    {totalRefundedUSD > 0
                      ? (vi ? 'Yêu cầu hoàn phần còn lại' : 'Request remaining refund')
                      : (vi ? 'Đổi trả / Hoàn tiền' : 'Return / Refund')}
                  </button>
                )}
                {!hasActiveReturn && remainingRefundableUSD >= 0.01 && selectedOrder?.status === 'delivered' && (returnWindowExpired || returnLimitReached) && (
                  <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-medium text-slate-600">
                    {returnLimitReached
                      ? (vi ? 'Đã đạt giới hạn 2 lần khiếu nại bị từ chối' : 'Reached max 2 rejected return attempts')
                      : (vi ? 'Đã quá thời hạn đổi trả 14 ngày' : '14-day return window expired')}
                  </span>
                )}
                {canCancel && (
                  <button
                    type="button"
                    onClick={() => setCancelOpen((v) => v ? false : selectedId)}
                    className="shop-button-outline !border-rose-300 !text-rose-700 hover:!bg-rose-50"
                  >
                    {requestOnly ? (vi ? 'Yêu cầu hủy' : 'Request cancellation') : (vi ? 'Hủy đơn hàng' : 'Cancel order')}
                  </button>
                )}
              </div>
              {justDeliveredOrder === selectedOrder.orderNumber && (
                <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
                  <strong>{vi ? 'Cảm ơn bạn đã xác nhận nhận hàng.' : 'Thank you for confirming delivery.'}</strong>{' '}
                  {vi ? 'Hãy bấm nút "Đánh giá" cạnh sản phẩm ở trên để chia sẻ trải nghiệm và ảnh thực tế.' : 'Click "Review" next to any item above to share feedback and real photos.'}
                </div>
              )}
              {orderReturns.length > 0 && (
                <div className="space-y-2.5">
                  {totalRefundedUSD > 0 && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong>
                          {remainingRefundableUSD < 0.01
                            ? (vi ? 'Hoàn toàn phần' : 'Full refund')
                            : (vi ? 'Hoàn một phần' : 'Partial refund')}
                        </strong>{' '}
                        · {vi ? 'Tổng đã thực hoàn' : 'Total refunded'}:{' '}
                        <strong>${totalRefundedUSD.toFixed(2)}</strong> / ${Number(selectedOrder.totalUSD || 0).toFixed(2)}
                      </span>
                      {remainingRefundableUSD >= 0.01 && (
                        <span className="text-emerald-800">
                          {vi ? 'Còn có thể yêu cầu tối đa' : 'Remaining refundable'}: <strong>${remainingRefundableUSD.toFixed(2)}</strong>
                        </span>
                      )}
                    </div>
                  )}
                  {orderReturns.map((ret) => {
                    const isRefunded = ret.status === 'refunded';
                    const requestedAmt = Number(ret.requestedRefundUSD || 0);
                    const actualRefundedAmt =
                      ret.refundedAmountUSD !== null && ret.refundedAmountUSD !== undefined
                        ? Number(ret.refundedAmountUSD)
                        : requestedAmt;
                    const isPartialClaim =
                      isRefunded &&
                      (actualRefundedAmt + 0.005 < requestedAmt ||
                        actualRefundedAmt + 0.005 < Number(selectedOrder.totalUSD || 0));
                    const statusText = isRefunded
                      ? (isPartialClaim
                        ? (vi ? 'Hoàn một phần' : 'Partial refund')
                        : (vi ? 'Hoàn toàn phần' : 'Full refund'))
                      : (returnStatuses[ret.status] || [ret.status, ret.status])[vi ? 0 : 1];
                    return (
                      <div key={ret._id} className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                          <span>{vi ? 'Yêu cầu đổi trả' : 'Return claim'}: {statusText}</span>
                          <span className="font-mono text-[11px] font-semibold">
                            {vi ? 'Đề nghị' : 'Requested'}: ${requestedAmt.toFixed(2)}
                            {isRefunded && (
                              <>
                                {' · '}
                                <span className="text-emerald-800 font-extrabold">
                                  {vi ? 'Thực hoàn' : 'Refunded'}: ${actualRefundedAmt.toFixed(2)}
                                </span>
                              </>
                            )}
                          </span>
                        </div>
                        <div>{ret.description}</div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="rounded-full border border-amber-300 bg-white px-2 py-0.5 font-bold">
                            {ret.resolutionType === 'exchange' ? (vi ? 'Yêu cầu đổi hàng mới' : 'Exchange requested') : (vi ? 'Yêu cầu hoàn tiền' : 'Refund requested')}
                          </span>
                          {ret.returnTrackingNumber && (
                            <span>{vi ? 'Mã vận đơn gửi trả' : 'Return tracking'}: <strong className="font-mono">{ret.returnTrackingNumber}</strong></span>
                          )}
                        </div>
                        {ret.status === 'approved' && (
                          <form onSubmit={(e) => { e.preventDefault(); saveReturnTracking(ret); }} className="flex flex-wrap items-center gap-2">
                            <input
                              aria-label={vi ? 'Mã vận đơn gửi trả hàng' : 'Return shipment tracking number'}
                              maxLength={120}
                              value={returnTrackingDraft[ret._id] ?? ret.returnTrackingNumber ?? ''}
                              onChange={(e) => setReturnTrackingDraft((prev) => ({ ...prev, [ret._id]: e.target.value }))}
                              placeholder={vi ? 'Nhập mã vận đơn khi gửi trả hàng (VD: EMS, DHL…)' : 'Enter the tracking number of your return parcel'}
                              className="shop-field !min-h-8 min-w-48 flex-1 text-xs"
                            />
                            <button type="submit" disabled={savingTrackingId === ret._id} className="shop-button-outline !py-1 text-xs">
                              {savingTrackingId === ret._id
                                ? (vi ? 'Đang gửi…' : 'Saving…')
                                : ret.returnTrackingNumber ? (vi ? 'Cập nhật mã' : 'Update') : (vi ? 'Gửi mã vận đơn' : 'Submit tracking')}
                            </button>
                          </form>
                        )}
                        {ret.evidenceImages?.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {ret.evidenceImages.map((imgUrl, idx) => (
                              <button
                                key={imgUrl}
                                type="button"
                                onClick={() => setEvidenceLightbox({ images: ret.evidenceImages, initialIndex: idx, alt: ret.orderNumber })}
                                className="h-14 w-14 overflow-hidden rounded-lg border border-amber-300 bg-white"
                              >
                                <img src={imgUrl} alt="" className="h-full w-full object-cover" />
                              </button>
                            ))}
                          </div>
                        )}
                        {ret.resolutionNote && <div className="font-semibold">{vi ? 'Phản hồi vận hành' : 'Resolution'}: {ret.resolutionNote}</div>}
                      </div>
                    );
                  })}
                </div>
              )}
              {returnOpen === selectedId && canReturn && (
                <form onSubmit={handleOpenReturn} className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3 text-sm">
                  <h4 className="font-bold text-amber-950">{vi ? 'Gửi yêu cầu đổi trả / hoàn tiền' : 'Open a return / refund request'}</h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="space-y-1 text-xs font-semibold text-amber-950">
                      <span>{vi ? 'Lý do khiếu nại' : 'Claim reason'}</span>
                      <select value={returnForm.reason} onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })} className="shop-field">
                        {selectedOrder.status === 'in_transit' && <option value="shipment_issue">{vi ? 'Thất lạc hoặc sự cố vận chuyển' : 'Lost parcel or shipping issue'}</option>}
                        {selectedOrder.status === 'delivered' && <>
                        <option value="damaged_in_transit">{vi ? 'Hư hỏng khi vận chuyển' : 'Damaged in transit'}</option>
                        <option value="wrong_item">{vi ? 'Giao sai sản phẩm' : 'Wrong item'}</option>
                        <option value="not_as_described">{vi ? 'Không đúng mô tả' : 'Not as described'}</option>
                        <option value="missing_parts">{vi ? 'Thiếu món / phụ kiện' : 'Missing parts'}</option>
                        </>}
                        {['customs_clearance', 'cleared', 'delivered'].includes(selectedOrder.status) && <option value="customs_issue">{vi ? 'Sự cố hải quan' : 'Customs issue'}</option>}
                      </select>
                    </label>
                    <label className="space-y-1 text-xs font-semibold text-amber-950">
                      <span>{vi ? `Số tiền hoàn (USD, tối đa $${remainingRefundableUSD.toFixed(2)})` : `Refund amount (USD, max $${remainingRefundableUSD.toFixed(2)})`}</span>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-bold">$</span>
                        <input required type="number" step="0.01" min="0.01" max={remainingRefundableUSD} value={returnForm.requestedRefundUSD} onChange={(e) => setReturnForm({ ...returnForm, requestedRefundUSD: e.target.value })} className="shop-field !pl-7" />
                      </div>
                    </label>
                  </div>
                  {selectedOrder.status === 'delivered' && (
                    <fieldset className="flex flex-wrap items-center gap-4 text-xs font-semibold text-amber-950">
                      <legend className="mb-1">{vi ? 'Phương án mong muốn' : 'Preferred resolution'}</legend>
                      {[['refund', vi ? 'Hoàn tiền' : 'Refund'], ['exchange', vi ? 'Đổi sản phẩm mới' : 'Exchange for a replacement']].map(([value, label]) => (
                        <label key={value} className="inline-flex items-center gap-1.5">
                          <input
                            type="radio"
                            name="return-resolution"
                            checked={returnForm.resolutionType === value}
                            onChange={() => setReturnForm((prev) => ({ ...prev, resolutionType: value }))}
                          />
                          {label}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  {(returnableItems.length > 1 || Number(returnableItems[0]?.qty) > 1) && (
                    <div className="rounded-lg border border-amber-200 bg-white p-3 space-y-1.5 text-xs">
                      <div className="font-bold text-amber-950">
                        {returnableItems.length > 1
                          ? (vi ? 'Chọn sản phẩm bị lỗi (tùy chọn — để tránh trừ nhầm xưởng khác):' : 'Select affected items (optional — avoids charging other workshops):')
                          : (vi ? 'Chọn số lượng bị lỗi (tùy chọn):' : 'Select the affected quantity (optional):')}
                      </div>
                      {discountFactor < 1 && (
                        <div className="text-[11px] text-slate-500">
                          {vi ? 'Số tiền gợi ý đã trừ phần giảm giá voucher theo tỷ lệ.' : 'Suggested amounts are prorated for the voucher discount you received.'}
                        </div>
                      )}
                      {returnableItems.map((it) => {
                        const pid = String(it.productId);
                        const checked = (returnForm.selectedItemIds || []).includes(pid);
                        const chosenQty = Math.min(it.qty, Math.max(1, Number(returnForm.selectedItemQty?.[pid] || it.qty)));
                        const unitPrice = Number(it.unitPriceUSD ?? (it.qty > 0 ? Number(it.lineTotalUSD || 0) / it.qty : 0));
                        const lineSelectedUSD = unitPrice * chosenQty;
                        const calcSum = (ids, qtyMap) => returnableItems
                          .filter((x) => ids.includes(String(x.productId)))
                          .reduce((s, x) => {
                            const xid = String(x.productId);
                            const xq = Math.min(x.qty, Math.max(1, Number(qtyMap?.[xid] || x.qty)));
                            const xu = Number(x.unitPriceUSD ?? (x.qty > 0 ? Number(x.lineTotalUSD || 0) / x.qty : 0));
                            return s + xu * xq;
                          }, 0) * discountFactor;
                        return (
                          <div key={pid} className="flex flex-wrap items-center justify-between gap-2 text-slate-700">
                            <label className="inline-flex items-center gap-2 min-w-0 flex-1">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const nextIds = e.target.checked
                                    ? [...(returnForm.selectedItemIds || []), pid]
                                    : (returnForm.selectedItemIds || []).filter((id) => id !== pid);
                                  const nextQtyMap = { ...(returnForm.selectedItemQty || {}), [pid]: chosenQty };
                                  const selectedSum = calcSum(nextIds, nextQtyMap);
                                  setReturnForm((prev) => ({
                                    ...prev,
                                    selectedItemIds: nextIds,
                                    selectedItemQty: nextIds.includes(pid) ? nextQtyMap : Object.fromEntries(Object.entries(nextQtyMap).filter(([k]) => k !== pid)),
                                    requestedRefundUSD: nextIds.length
                                      ? Math.min(remainingRefundableUSD, selectedSum).toFixed(2)
                                      : suggestedRefundUSD.toFixed(2)
                                  }));
                                }}
                              />
                              <span className="truncate">{vi ? it.nameVi : it.nameEn} × {it.qty} <span className="text-slate-400">({it.sellerName})</span></span>
                            </label>
                            <div className="flex items-center gap-2 shrink-0">
                              {checked && it.qty > 1 && (
                                <label className="inline-flex items-center gap-1 text-[11px] text-slate-600">
                                  <span>{vi ? 'SL:' : 'Qty:'}</span>
                                  <input
                                    type="number"
                                    min="1"
                                    max={it.qty}
                                    value={chosenQty}
                                    onChange={(e) => {
                                      const val = Math.min(it.qty, Math.max(1, parseInt(e.target.value, 10) || 1));
                                      const nextQtyMap = { ...(returnForm.selectedItemQty || {}), [pid]: val };
                                      const selectedSum = calcSum(returnForm.selectedItemIds || [], nextQtyMap);
                                      setReturnForm((prev) => ({
                                        ...prev,
                                        selectedItemQty: nextQtyMap,
                                        requestedRefundUSD: Math.min(remainingRefundableUSD, selectedSum).toFixed(2)
                                      }));
                                    }}
                                    className="w-12 rounded border border-slate-300 px-1.5 py-0.5 text-center font-mono"
                                  />
                                </label>
                              )}
                              <span className="font-mono font-semibold whitespace-nowrap shrink-0">${(checked ? lineSelectedUSD : Number(it.lineTotalUSD || 0)).toFixed(2)}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <textarea required rows={2} value={returnForm.description} onChange={(e) => setReturnForm({ ...returnForm, description: e.target.value })} placeholder={vi ? 'Mô tả tình trạng kiện hàng…' : 'Describe the issue…'} className="shop-field min-h-[4.5rem] py-2" />
                  <div className="space-y-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-50">
                      <Camera size={14} />
                      <span>
                        {returnUploading
                          ? (vi ? 'Đang tải ảnh…' : 'Uploading…')
                          : (vi ? `Đính kèm ảnh bằng chứng (${returnForm.evidenceImages.length}/4)` : `Attach evidence photos (${returnForm.evidenceImages.length}/4)`)}
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        disabled={returnUploading || returnForm.evidenceImages.length >= 4}
                        onChange={handleEvidenceUpload}
                        className="sr-only"
                      />
                    </label>
                    {returnForm.evidenceImages.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {returnForm.evidenceImages.map((url, idx) => (
                          <div key={url} className="relative h-14 w-14 overflow-hidden rounded-lg border border-amber-300 bg-white">
                            <img src={url} alt="" className="h-full w-full object-cover" />
                            <button
                              type="button"
                              onClick={() => setReturnForm((prev) => ({ ...prev, evidenceImages: prev.evidenceImages.filter((_, i) => i !== idx) }))}
                              className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white"
                              aria-label={vi ? 'Xóa ảnh' : 'Remove photo'}
                            >
                              <X size={11} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button type="submit" disabled={returnSaving || returnUploading} className="shop-button !bg-amber-700 !border-amber-700">{returnSaving ? (vi ? 'Đang gửi…' : 'Submitting…') : (vi ? 'Gửi khiếu nại' : 'Submit claim')}</button>
                    <button type="button" onClick={() => setReturnOpen(false)} className="shop-button-outline">{vi ? 'Đóng' : 'Cancel'}</button>
                  </div>
                </form>
              )}
              {cancelOpen === selectedId && canCancel && (
                <form onSubmit={handleCancelOrder} className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-3 text-sm">
                  <p className="font-semibold text-rose-900">
                    {requestOnly ? (vi ? 'Gửi yêu cầu hủy để vận hành kiểm tra kiện hàng' : 'Request a parcel check and cancellation')
                      : (vi ? 'Xác nhận hủy và hoàn khoản đã trả' : 'Confirm cancellation and refund')} · {selectedOrder.orderNumber}
                  </p>
                  <input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder={vi ? 'Lý do hủy đơn (tùy chọn)' : 'Cancellation reason (optional)'}
                    className="shop-field"
                  />
                  <div className="flex gap-2">
                    <button type="submit" disabled={cancelling} className="shop-button !bg-rose-700 !border-rose-700 hover:!bg-rose-800">
                      {cancelling ? (vi ? 'Đang hủy…' : 'Cancelling…') : requestOnly ? (vi ? 'Gửi yêu cầu' : 'Send request') : (vi ? 'Xác nhận hủy' : 'Confirm cancel')}
                    </button>
                    <button type="button" onClick={() => setCancelOpen(false)} className="shop-button-outline">
                      {vi ? 'Đóng' : 'Keep order'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}
          </div>
            );
          })()}
        </div>
      )}

      {evidenceLightbox && (
        <ImageLightbox
          images={evidenceLightbox.images}
          initialIndex={evidenceLightbox.initialIndex}
          alt={evidenceLightbox.alt}
          lang={lang}
          onClose={() => setEvidenceLightbox(null)}
        />
      )}
    </div>
  );
}
