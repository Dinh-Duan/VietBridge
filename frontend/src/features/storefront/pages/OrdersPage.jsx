import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, CheckCircle2, FileDown, ShieldCheck, Package, MapPin, MessageCircle, ChevronRight, Repeat, RotateCcw, MessageSquareQuote, Star, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, uploadImages } from '../../../utils/api.js';
import { formatLocalAmount } from '../cartPricing.js';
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
  cancelled: ['Đã hủy', 'Cancelled', 'bg-rose-50 text-rose-800 border border-rose-200']
};
const ORDERS_PAGE_SIZE = 8;

const rfqStatuses = {
  open: ['Chờ báo giá', 'Open', 'bg-amber-100 text-amber-800'],
  quoted: ['Đã báo giá', 'Quoted', 'bg-sky-100 text-sky-800'],
  accepted: ['Đã chốt', 'Accepted', 'bg-emerald-100 text-emerald-800'],
  declined: ['Đã từ chối', 'Declined', 'bg-rose-100 text-rose-800']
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
  ['cancelled', 'Đã hủy', 'Cancelled']
];

export default function OrdersPage() {
  const { user, lang, countries, t, addToCart, showToast } = useStorefront();
  const navigate = useNavigate();
  const vi = lang === 'vi';
  const [params, setParams] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [returnsList, setReturnsList] = useState([]);
  const [inquiries, setInquiries] = useState([]);
  const [activeSection, setActiveSection] = useState('orders');
  const [orderSearch, setOrderSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [orderPage, setOrderPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnForm, setReturnForm] = useState({ reason: 'damaged_in_transit', description: '', requestedRefundUSD: '', evidenceImages: [] });
  const [returnUploading, setReturnUploading] = useState(false);
  const [returnSaving, setReturnSaving] = useState(false);
  const [confirmingDelivery, setConfirmingDelivery] = useState(false);
  const [justDeliveredOrder, setJustDeliveredOrder] = useState('');
  const [retryingDocId, setRetryingDocId] = useState('');
  const [evidenceLightbox, setEvidenceLightbox] = useState(null);
  const userId = user?.id;
  const filteredOrders = orders.filter((o) => {
    if (statusFilter === 'processing' && !['pending_payment', 'paid', 'processing', 'packed'].includes(o.status)) return false;
    if (statusFilter === 'shipping' && !['customs_clearance', 'cleared', 'in_transit'].includes(o.status)) return false;
    if (statusFilter === 'delivered' && o.status !== 'delivered') return false;
    if (statusFilter === 'cancelled' && o.status !== 'cancelled') return false;
    const q = orderSearch.trim().toLowerCase();
    if (!q) return true;
    const itemsText = (o.items || []).map((it) => `${it.nameVi} ${it.nameEn}`).join(' ');
    return `${o.orderNumber} ${o.destinationCountry} ${o.carrierName} ${itemsText}`.toLowerCase().includes(q);
  });
  const selectedOrder = filteredOrders.find((order) => order.orderNumber === params.get('order'))
    || orders.find((order) => order.orderNumber === params.get('order'))
    || filteredOrders[0];
  const orderReturns = selectedOrder
    ? returnsList.filter((r) => String(r.orderId) === String(selectedOrder._id))
    : [];
  const hasActiveReturn = orderReturns.some((r) => ['pending', 'approved'].includes(r.status));
  const totalRefundedUSD = Number(
    orderReturns
      .filter((r) => r.status === 'refunded')
      .reduce((sum, r) => sum + Number(r.refundedAmountUSD ?? r.requestedRefundUSD ?? 0), 0)
      .toFixed(2)
  );
  const remainingRefundableUSD = selectedOrder
    ? Math.max(0, Number((Number(selectedOrder.totalUSD || 0) - totalRefundedUSD).toFixed(2)))
    : 0;
  const statusLabel = (status) => statuses[status]?.[vi ? 0 : 1] || status;
  const date = (value) => new Date(value).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { dateStyle: 'medium' });
  const total = (order) => formatLocalAmount(order.totalLocal ?? order.totalUSD, order.currency, lang);
  const canCancel = selectedOrder && ['paid', 'processing', 'packed'].includes(selectedOrder.status);
  const canConfirmDelivery = selectedOrder && ['in_transit', 'cleared'].includes(selectedOrder.status);
  const canReturn =
    selectedOrder &&
    ['delivered', 'in_transit', 'cleared'].includes(selectedOrder.status) &&
    !hasActiveReturn &&
    remainingRefundableUSD >= 0.01;

  const handleRetryDocument = async (order) => {
    if (!order?._id || retryingDocId) return;
    setRetryingDocId(order._id);
    try {
      const res = await apiRequest(`/api/orders/${order._id}/retry-post-actions`, { method: 'POST' });
      if (res?.order) {
        setOrders((prev) => prev.map((o) => (o._id === order._id ? res.order : o)));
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

  const handleBuyAgain = () => {
    if (!selectedOrder?.items?.length) return;
    let added = 0;
    for (const it of selectedOrder.items) {
      const ok = addToCart({
        _id: it.productId,
        slug: it.slug || it.sku,
        name: { en: it.nameEn, vi: it.nameVi },
        priceUSD: it.unitPriceUSD,
        stock: 99,
        weightKg: it.weightKg,
        hsCode: it.hsCode,
        category: it.category,
        sellerName: it.sellerName,
        images: []
      }, it.qty || 1);
      if (ok) added += 1;
    }
    if (added > 0) navigate(`/${lang}/cart`);
  };

  const handleEvidenceUpload = async (e) => {
    const selected = e.target.files;
    if (!selected?.length) return;
    const remaining = Math.max(0, 4 - returnForm.evidenceImages.length);
    if (remaining === 0) {
      showToast(vi ? 'Tối đa 4 ảnh bằng chứng.' : 'Maximum 4 evidence photos.', 'error');
      return;
    }
    setReturnUploading(true);
    try {
      const urls = await uploadImages(Array.from(selected).slice(0, remaining));
      setReturnForm((prev) => ({ ...prev, evidenceImages: [...prev.evidenceImages, ...urls].slice(0, 4) }));
      showToast(vi ? `Đã đính kèm ${urls.length} ảnh bằng chứng.` : `Attached ${urls.length} evidence photo(s).`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setReturnUploading(false);
      e.target.value = '';
    }
  };

  const handleConfirmDelivery = async () => {
    if (!selectedOrder) return;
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
    if (!selectedOrder || returnSaving) return;
    setReturnSaving(true);
    try {
      await apiRequest('/api/returns', {
        method: 'POST',
        body: {
          orderId: selectedOrder._id,
          reason: returnForm.reason,
          description: returnForm.description,
          evidenceImages: returnForm.evidenceImages,
          requestedRefundUSD: Number(returnForm.requestedRefundUSD || remainingRefundableUSD)
        }
      });
      showToast(vi ? 'Đã gửi yêu cầu đổi trả / hoàn tiền.' : 'Return request submitted.');
      setReturnOpen(false);
      setReturnForm({ reason: 'damaged_in_transit', description: '', requestedRefundUSD: '', evidenceImages: [] });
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

  const checkoutAcceptedRfq = async (inq) => {
    try {
      const data = await apiRequest(`/api/products/${inq.productId}`);
      const prod = data.product;
      if (!prod) throw new Error(vi ? 'Không tìm thấy sản phẩm.' : 'Product not found.');
      addToCart(prod, inq.requestedQty || 5);
      navigate(`/${lang}/checkout?inquiryId=${encodeURIComponent(inq._id)}`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const respondRfq = async (inqId, decision) => {
    try {
      await apiRequest(`/api/inquiries/${inqId}/respond`, { method: 'PATCH', body: { decision } });
      showToast(decision === 'accepted' ? (vi ? 'Đã chấp nhận báo giá sỉ.' : 'Quote accepted.') : (vi ? 'Đã từ chối báo giá.' : 'Quote declined.'));
      setAttempt((v) => v + 1);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelOrder = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setCancelling(true);
    try {
      await apiRequest(`/api/orders/${selectedOrder._id}/cancel`, {
        method: 'POST',
        body: { reason: cancelReason.trim() || (vi ? 'Khách hàng yêu cầu hủy' : 'Cancelled by buyer') }
      });
      showToast(vi ? `Đã hủy đơn ${selectedOrder.orderNumber} và hoàn lại tồn kho.` : `Order ${selectedOrder.orderNumber} cancelled.`);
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
    Promise.all([
      apiRequest('/api/orders/mine', { signal: controller.signal }),
      apiRequest('/api/returns/mine', { signal: controller.signal }).catch(() => ({ returns: [] })),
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
  }, [userId, attempt]);

  if (!user) {
    return (
      <div className="shop-container py-14 text-center">
        <h1 className="shop-title mb-5 text-4xl">{t.nav.orders}</h1>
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
  const docNumber = !isDocPending && selectedOrder
    ? (selectedOrder.documentNumber || `INV-${selectedOrder.orderNumber.replace(/^VB-/, '')}`)
    : '';

  return (
    <div className="shop-container space-y-6 py-8 sm:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="shop-title text-4xl sm:text-5xl">{t.nav.orders}</h1>
        <div className="inline-flex rounded-xl border border-[#d9e0d5] bg-white p-1 text-xs font-bold">
          <button type="button" onClick={() => setActiveSection('orders')} className={`rounded-lg px-3 py-1.5 ${activeSection === 'orders' ? 'bg-[#234332] text-white' : 'text-slate-600'}`}>
            {vi ? `Đơn hàng (${orders.length})` : `Orders (${orders.length})`}
          </button>
          <button type="button" onClick={() => setActiveSection('rfq')} className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 ${activeSection === 'rfq' ? 'bg-[#234332] text-white' : 'text-slate-600'}`}>
            <MessageSquareQuote size={14} /> {vi ? `Báo giá sỉ (${inquiries.length})` : `Wholesale RFQs (${inquiries.length})`}
          </button>
        </div>
      </div>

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
                {vi ? 'Số lượng' : 'Qty'}: <strong>{inq.requestedQty}</strong> · Incoterms: <strong>{inq.incoterms}</strong> · {vi ? 'Thị trường' : 'Market'}: <strong>{inq.destinationCountry}</strong>
              </div>
              {inq.quotedUnitPriceUSD && (
                <div className="rounded-lg bg-[#f4f7f1] p-3 text-xs text-[#1d3026]">
                  {vi ? 'Báo giá từ xưởng' : 'Workshop quote'}: <strong>${inq.quotedUnitPriceUSD}/sp</strong> ({vi ? 'tổng' : 'total'} <strong>${(inq.quotedUnitPriceUSD * inq.requestedQty).toFixed(2)}</strong>) · {inq.leadTimeDays} {vi ? 'ngày' : 'days'} {inq.sellerNote && `— ${inq.sellerNote}`}
                </div>
              )}
              {inq.status === 'quoted' && (
                <div className="flex gap-2 pt-2">
                  <button type="button" onClick={() => respondRfq(inq._id, 'accepted')} className="shop-button !py-1.5 text-xs">{vi ? 'Chấp nhận báo giá' : 'Accept quote'}</button>
                  <button type="button" onClick={() => respondRfq(inq._id, 'declined')} className="shop-button-outline !py-1.5 text-xs !text-rose-700 !border-rose-300">{vi ? 'Từ chối' : 'Decline'}</button>
                </div>
              )}
              {inq.status === 'accepted' && (
                <div className="pt-2">
                  <button type="button" onClick={() => checkoutAcceptedRfq(inq)} className="shop-button !py-1.5 text-xs">
                    {vi ? 'Thanh toán theo giá sỉ đã chốt' : 'Checkout with negotiated price'}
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
          <div className="shop-panel p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => { setOrderSearch(e.target.value); setOrderPage(1); }}
              placeholder={vi ? 'Tìm mã đơn, quốc gia, sản phẩm…' : 'Search order #, country, item…'}
              className="shop-field !min-h-9 sm:w-64"
            />
            <div className="flex flex-wrap gap-1.5">
              {orderFilterGroups.map(([key, labelVi, labelEn]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => { setStatusFilter(key); setOrderPage(1); }}
                  className={`rounded-full px-3 py-1 font-medium transition ${
                    statusFilter === key
                      ? 'bg-[#234332] text-white'
                      : 'bg-[#f4f7f1] text-slate-700 hover:bg-[#e7ecdf]'
                  }`}
                >
                  {vi ? labelVi : labelEn}
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const totalPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PAGE_SIZE));
            const safePage = Math.min(orderPage, totalPages);
            const pagedOrders = filteredOrders.slice((safePage - 1) * ORDERS_PAGE_SIZE, safePage * ORDERS_PAGE_SIZE);
            return (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-3">
            {filteredOrders.length === 0 ? (
              <div className="shop-panel p-6 text-center text-xs text-slate-500">
                {vi ? 'Không tìm thấy đơn hàng phù hợp bộ lọc.' : 'No orders match the current filter.'}
              </div>
            ) : (
              <>
                {pagedOrders.map((o) => {
                  const statusTone = statuses[o.status]?.[2] || 'bg-slate-100 text-slate-700';
                  return (
                    <button
                      type="button"
                      key={o._id}
                      aria-pressed={selectedOrder?._id === o._id}
                      onClick={() => setParams({ order: o.orderNumber }, { replace: true })}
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
                        onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-[#d9e0d5] px-2.5 py-1 font-medium hover:bg-[#f4f7f1] disabled:opacity-40"
                      >
                        {vi ? 'Trước' : 'Prev'}
                      </button>
                      <span className="px-1.5 tabular-nums">{safePage}/{totalPages}</span>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setOrderPage((p) => Math.min(totalPages, p + 1))}
                        className="rounded-lg border border-[#d9e0d5] px-2.5 py-1 font-medium hover:bg-[#f4f7f1] disabled:opacity-40"
                      >
                        {vi ? 'Sau' : 'Next'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {selectedOrder && (
            <section className="shop-panel space-y-5 p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <div className="text-xs text-slate-500">{vi ? 'Theo dõi đơn hàng' : 'Shipment tracking'}</div>
                  <div className="text-xl font-extrabold text-slate-900 font-mono">{selectedOrder.orderNumber}</div>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <div>Incoterms: <strong>{selectedOrder.incoterms}</strong></div>
                  <div>{vi ? 'Vận chuyển' : 'Carrier'}: <strong>{selectedOrder.carrierName}</strong></div>
                </div>
              </div>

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
                    <div key={idx} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        {it.slug ? (
                          <Link to={`/${lang}/products/${it.slug}`} className="font-bold text-slate-900 hover:text-brand-700 hover:underline">
                            {lang === 'vi' ? it.nameVi : it.nameEn} × {it.qty}
                          </Link>
                        ) : (
                          <div className="font-bold text-slate-900">{lang === 'vi' ? it.nameVi : it.nameEn} × {it.qty}</div>
                        )}
                        <div className="text-slate-500">HS {it.hsCode} • {it.sellerName} ({it.originProvince})</div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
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
                      <div className="text-slate-500">{step.note} · {date(step.timestamp)}</div>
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
                <button type="button" onClick={handleBuyAgain} className="shop-button-outline"><Repeat size={16} /> {vi ? 'Mua lại' : 'Buy again'}</button>
                {selectedOrder.items?.[0]?.sellerId && (
                  <Link
                    to={`/${lang}/messages?sellerId=${encodeURIComponent(selectedOrder.items[0].sellerId)}${selectedOrder.items[0].productId ? `&productId=${encodeURIComponent(selectedOrder.items[0].productId)}` : ''}`}
                    className="shop-button-outline"
                  >
                    <MessageCircle size={16} /> {vi ? 'Nhắn tin xưởng' : 'Chat workshop'}
                  </Link>
                )}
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
                      const suggested = Math.min(remainingRefundableUSD, Number(selectedOrder.subtotalUSD || remainingRefundableUSD));
                      setReturnForm((f) => ({ ...f, requestedRefundUSD: suggested.toFixed(2) }));
                      setReturnOpen((v) => !v);
                    }}
                    className="shop-button-outline !border-amber-500 !text-amber-800 hover:!bg-amber-50"
                  >
                    <RotateCcw size={16} />{' '}
                    {totalRefundedUSD > 0
                      ? (vi ? 'Yêu cầu hoàn phần còn lại' : 'Request remaining refund')
                      : (vi ? 'Đổi trả / Hoàn tiền' : 'Return / Refund')}
                  </button>
                )}
                {canCancel && (
                  <button
                    type="button"
                    onClick={() => setCancelOpen((v) => !v)}
                    className="shop-button-outline !border-rose-300 !text-rose-700 hover:!bg-rose-50"
                  >
                    {vi ? 'Hủy đơn hàng' : 'Cancel order'}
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
              {returnOpen && canReturn && (
                <form onSubmit={handleOpenReturn} className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3 text-sm">
                  <h4 className="font-bold text-amber-950">{vi ? 'Gửi yêu cầu đổi trả / hoàn tiền' : 'Open a return / refund request'}</h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <select value={returnForm.reason} onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })} className="shop-field">
                      <option value="damaged_in_transit">{vi ? 'Hư hỏng khi vận chuyển' : 'Damaged in transit'}</option>
                      <option value="wrong_item">{vi ? 'Giao sai sản phẩm' : 'Wrong item'}</option>
                      <option value="not_as_described">{vi ? 'Không đúng mô tả' : 'Not as described'}</option>
                      <option value="missing_parts">{vi ? 'Thiếu món / phụ kiện' : 'Missing parts'}</option>
                      <option value="customs_issue">{vi ? 'Sự cố hải quan' : 'Customs issue'}</option>
                    </select>
                    <input type="number" step="0.01" min="0.01" max={remainingRefundableUSD} value={returnForm.requestedRefundUSD} onChange={(e) => setReturnForm({ ...returnForm, requestedRefundUSD: e.target.value })} placeholder={vi ? `Số tiền đề nghị hoàn (tối đa $${remainingRefundableUSD.toFixed(2)})` : `Requested refund (max $${remainingRefundableUSD.toFixed(2)})`} className="shop-field" />
                  </div>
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
              {cancelOpen && canCancel && (
                <form onSubmit={handleCancelOrder} className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-3 text-sm">
                  <p className="font-semibold text-rose-900">
                    {vi ? `Xác nhận hủy đơn ${selectedOrder.orderNumber}? Tồn kho sẽ được hoàn tự động.` : `Cancel order ${selectedOrder.orderNumber}? Stock will be restored.`}
                  </p>
                  <input
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder={vi ? 'Lý do hủy đơn (tùy chọn)' : 'Cancellation reason (optional)'}
                    className="shop-field"
                  />
                  <div className="flex gap-2">
                    <button type="submit" disabled={cancelling} className="shop-button !bg-rose-700 !border-rose-700 hover:!bg-rose-800">
                      {cancelling ? (vi ? 'Đang hủy…' : 'Cancelling…') : (vi ? 'Xác nhận hủy' : 'Confirm cancel')}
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
