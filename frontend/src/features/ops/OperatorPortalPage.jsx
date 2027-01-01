import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown, RefreshCw, Search, ShieldCheck, SlidersHorizontal, X, Ban } from 'lucide-react';
import { useNotice } from '../../context/NoticeContext.jsx';
import { useDialog } from '../../context/DialogContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import { apiRequest } from '../../utils/api.js';
import ModalDialog from '../../components/ModalDialog.jsx';
import OrderQueuePagination from './OrderQueuePagination.jsx';
import useOrderQueue from './useOrderQueue.js';

const STATUSES = ['paid', 'processing', 'packed', 'customs_clearance', 'cleared', 'in_transit', 'delivered', 'lost', 'cancel_requested', 'cancelled'];
const CUSTOMS_STATUSES = ['customs_clearance', 'cleared'];
const STATUS_LABELS = {
  paid: { vi: 'Đã thanh toán', en: 'Paid' },
  processing: { vi: 'Đang xử lý', en: 'Processing' },
  packed: { vi: 'Đã đóng gói', en: 'Packed' },
  customs_clearance: { vi: 'Đang thông quan', en: 'Customs clearance' },
  lost: {vi:'Thất lạc',en:'Lost'},
  cancel_requested: {vi:'Chờ duyệt hủy',en:'Cancellation requested'},
  cleared: { vi: 'Đã thông quan', en: 'Cleared' },
  in_transit: { vi: 'Đang vận chuyển', en: 'In transit' },
  delivered: { vi: 'Đã giao', en: 'Delivered' },
  cancelled: { vi: 'Đã hủy', en: 'Cancelled' },
  pending_payment: { vi: 'Chờ thanh toán', en: 'Pending payment' }
};

const STATUS_BADGE_CLASSES = {
  pending_payment: 'bg-slate-100 text-slate-700',
  paid: 'bg-sky-50 text-sky-800 border border-sky-200',
  processing: 'bg-amber-50 text-amber-800 border border-amber-200',
  packed: 'bg-stone-100 text-stone-800 border border-stone-200',
  customs_clearance: 'bg-amber-50 text-amber-900 border border-amber-200',
  cleared: 'bg-teal-50 text-teal-800 border border-teal-200',
  in_transit: 'bg-sky-50 text-sky-800 border border-sky-200',
  delivered: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
  lost: 'bg-rose-50 text-rose-800 border border-rose-200',
  cancel_requested: 'bg-amber-50 text-amber-900 border border-amber-200',
  cancelled: 'bg-rose-50 text-rose-800 border border-rose-200'
};

function getShipmentDuration(savedHours, confirmed, measuredHours) {
  const actualHours = confirmed ? savedHours : measuredHours;
  return { hours: actualHours ?? savedHours, isActual: actualHours != null };
}

function getShipmentDurations(order) {
  return {
    customs: getShipmentDuration(order.customsHours, order.customsHoursConfirmed, order.actualCustomsHours),
    transit: getShipmentDuration(order.transitHours, order.transitHoursConfirmed, order.actualTransitHours)
  };
}

export default function OperatorPortalPage({ customsOnly = false }) {
  const showToast = useNotice();
  const { confirm, prompt } = useDialog();
  const { lang, t } = usePortalLang();
  const statusLabel = (s) => STATUS_LABELS[s]?.[lang] || s;
  const durationLabel = ({ isActual }) => isActual ? t('Thực tế', 'Actual') : t('Dự kiến', 'Est.');
  const hoursPlaceholder = (duration) => duration.hours == null ? '' : `${durationLabel(duration)} · ${duration.hours} h`;
  const [countries, setCountries] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeOrder, setActiveOrder] = useState(null);
  const [saving, setSaving] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [detailForm, setDetailForm] = useState({ status: 'packed', location: '', note: '', customsHours: '', transitHours: '', trackingNumber: '' });
  const detailTrigger = useRef(null);
  const { orders, pagination, loading, error, setPage, reload } = useOrderQueue({
    status: statusFilter, country: countryFilter, search: appliedSearch, customsOnly
  });

  useEffect(() => {
    apiRequest('/api/pricing/countries')
      .then((d) => setCountries(d.countries || []))
      .catch(() => {});
  }, []);

  const openDetailModal = (order, trigger) => {
    detailTrigger.current = trigger;
    setDetailError('');
    setActiveOrder(order);
    setDetailForm({
      status: order.allowedNext[0],
      location: order.timeline?.[order.timeline.length - 1]?.location || 'VietBridge Export Hub (HCMC)',
      note: '',
      customsHours: '',
      transitHours: '',
      trackingNumber: order.trackingNumber || ''
    });
  };

  const closeDetail = () => {
    if (!saving) setActiveOrder(null);
  };

  const handleDetailSubmit = async (e) => {
    e.preventDefault();
    if (!activeOrder || saving) return;
    setSaving(true);
    setDetailError('');
    try {
      await apiRequest(`/api/orders/${activeOrder._id}/status`, {
        method: 'PATCH',
        body: {
          expectedStatus: activeOrder.status,
          status: detailForm.status,
          location: detailForm.location.trim() || undefined,
          note: detailForm.note.trim() || undefined,
          customsHours: detailForm.customsHours === '' ? undefined : Number(detailForm.customsHours),
          transitHours: detailForm.transitHours === '' ? undefined : Number(detailForm.transitHours),
          ...(detailForm.trackingNumber.trim() && detailForm.trackingNumber.trim() !== (activeOrder.trackingNumber || '')
            ? { trackingNumber: detailForm.trackingNumber.trim() }
            : {})
        }
      });
      showToast(t(
        `Đã cập nhật mốc vận chuyển đơn ${activeOrder.orderNumber}`,
        `Updated shipment milestone for ${activeOrder.orderNumber}`
      ));
      setActiveOrder(null);
      reload();
    } catch (err) {
      setDetailError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancelOrder = async (order, decline = false) => {
    const pending = order.cancellationMode === 'pending';
    const checkStock = !decline && order.cancellationMode !== 'direct';
    const reason = await prompt({
      tone: decline ? 'warning' : 'danger',
      badge: order.orderNumber,
      title: decline
        ? t('Từ chối yêu cầu hủy đơn', 'Decline cancellation request')
        : t('Hủy đơn và hoàn tiền', 'Cancel order & issue refund'),
      message: decline
        ? t('Nhập lý do từ chối để thông báo rõ cho người mua.', 'Provide a clear reason for declining this cancellation request.')
        : t('Nhập lý do hủy đơn để ghi nhận vào nhật ký vận hành và thông báo hoàn tiền.', 'Provide a cancellation reason for the operations log and refund notice.'),
      inputLabel: decline ? t('Lý do từ chối hủy', 'Decline reason') : t('Lý do hủy và hoàn tiền', 'Cancellation reason'),
      placeholder: decline
        ? t('Ví dụ: Kiện hàng đã bàn giao hãng vận chuyển quốc tế...', 'e.g. Parcel already handed to international carrier...')
        : t('Ví dụ: Đã thu hồi đủ kiện hàng theo yêu cầu người mua...', 'e.g. Goods recovered as requested by buyer...'),
      required: true,
      requiredMessage: t('Vui lòng nhập lý do trước khi tiếp tục.', 'Please enter a reason before continuing.'),
      confirmLabel: checkStock ? t('Tiếp tục', 'Continue') : (decline ? t('Từ chối hủy', 'Decline request') : t('Xác nhận hủy', 'Confirm cancel')),
      cancelLabel: t('Đóng', 'Cancel')
    });
    if (!reason?.trim()) return;
    const hasUnrecalled = !decline && pending && (order.cancellation?.recallResponses || []).some((r) => r.canRecall === false);
    if (checkStock) {
      const stockConfirmed = await confirm({
        tone: 'warning',
        badge: order.orderNumber,
        title: t('Xác nhận thu hồi & nhập lại kho', 'Confirm recovery & restocking'),
        message: t(
          'Xác nhận toàn bộ kiện đã thu hồi, kiểm tra nguyên vẹn và đủ điều kiện nhập lại tồn kho?',
          'Confirm all goods were recovered, inspected in good condition, and can be restocked?'
        ),
        confirmLabel: t('Đã kiểm tra & xác nhận', 'Confirmed, continue'),
        cancelLabel: t('Hủy', 'Cancel')
      });
      if (!stockConfirmed) return;
    }
    let overrideUnrecalled = false;
    if (hasUnrecalled) {
      overrideUnrecalled = await confirm({
        tone: 'danger',
        badge: order.orderNumber,
        title: t('Cảnh báo: Có xưởng không thể thu hồi hàng', 'Warning: Unrecalled workshop items'),
        message: t(
          'Có xưởng đã báo KHÔNG thể thu hồi kiện hàng. Bạn vẫn muốn ghi đè duyệt hủy đơn này?',
          'A workshop reported its parcel CANNOT be recalled. Do you still want to override approval?'
        ),
        detail: t(
          'Hệ thống sẽ bỏ qua bước hoàn tồn kho cho xưởng không thể thu hồi để tránh lệch số liệu kho.',
          'Inventory restocking will be skipped for the non-recalled workshop to prevent stock discrepancies.'
        ),
        confirmLabel: t('Ghi đè duyệt hủy', 'Override & cancel'),
        cancelLabel: t('Dừng lại', 'Abort')
      });
      if (!overrideUnrecalled) return;
    }
    try {
      const result = await apiRequest('/api/orders/' + order._id + '/cancel', {
        method: 'POST',
        body: {
          reason,
          expectedStatus: order.status,
          inventoryConfirmed: checkStock,
          ...(overrideUnrecalled ? { overrideUnrecalled: true } : {}),
          ...(pending && { decision: decline ? 'decline' : 'approve', requestedAt: order.cancellation.requestedAt })
        }
      });
      showToast(
        decline
          ? (result.recoveryPending
            ? t('Đã từ chối yêu cầu hủy; thông báo đang được gửi lại.', 'Request declined; notification retry queued.')
            : t('Đã từ chối yêu cầu hủy.', 'Request declined.'))
          : (result.recoveryPending
            ? t('Đã hủy, đang đồng bộ kho và thông báo.', 'Cancelled, inventory and notice sync pending.')
            : t('Đã hủy đơn.', 'Order cancelled.'))
      );
    } catch (err) { showToast(err.message, 'error'); }
    finally { reload(); }
  };

  const retryDocuments = async order => {
    try {
      await apiRequest('/api/orders/' + order._id + '/retry-post-actions', {method:'POST'});
      reload();
    } catch (err) { showToast(err.message,'error'); }
  };

  const activeDurations = activeOrder ? getShipmentDurations(activeOrder) : null;

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            {customsOnly ? t('Hàng chờ và đã thông quan', 'Customs clearance queue') : t('Đơn xuất khẩu', 'Export orders')}
          </h1>
          {!loading && !error && (
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
              {t(`${pagination.total} đơn phù hợp bộ lọc`, `${pagination.total} matching ${pagination.total === 1 ? 'order' : 'orders'}`)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={(e) => { e.preventDefault(); setPage(1); setAppliedSearch(searchInput.trim()); }} className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              value={searchInput}
              aria-label={t('Tìm mã đơn hoặc khách hàng', 'Search order number or customer')}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('Tìm mã đơn / khách…', 'Search order / buyer…')}
              className="px-2 py-1.5 text-xs outline-none w-44"
            />
          </form>
          <select
            aria-label={t('Lọc theo quốc gia', 'Filter by country')}
            value={countryFilter}
            onChange={(e) => { setPage(1); setCountryFilter(e.target.value); }}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium bg-white"
          >
            <option value="all">{t('Tất cả quốc gia', 'All countries')}</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name?.[lang] || c.name?.vi || c.name?.en}
              </option>
            ))}
          </select>
          <select
            aria-label={t('Lọc theo trạng thái', 'Filter by status')}
            value={statusFilter}
            onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium bg-white"
          >
            <option value="all">{t('Tất cả trạng thái', 'All statuses')}</option>
            {(customsOnly ? CUSTOMS_STATUSES : STATUSES).map((s) => (
              <option key={s} value={s}>{statusLabel(s)}</option>
            ))}
          </select>
          <button type="button" onClick={reload} aria-label={t('Tải lại danh sách', 'Reload list')} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <RefreshCw className="w-4 h-4 text-slate-600" />
          </button>
        </div>
      </header>

      <div className="card-glass overflow-x-auto">
        <table role="table" aria-busy={loading} className="portal-responsive-table w-full lg:min-w-[820px] text-left text-xs">
          <thead className="sr-only border-b border-slate-200 font-medium lg:not-sr-only">
            <tr>
              <th className="p-3">{t('Đơn hàng / Người mua', 'Order / Buyer')}</th>
              <th className="p-3">{t('Tuyến / Hãng vận chuyển', 'Route / Carrier')}</th>
              <th className="p-3">{t('Cân thực / Quy đổi / Tính cước', 'Actual / Volumetric / Chargeable')}</th>
              <th className="p-3">{t('Thông quan / Vận chuyển', 'Customs / Transit')}</th>
              <th className="p-3">{t('Trạng thái', 'Status')}</th>
              <th className="p-3">{t('Thao tác & Chứng từ', 'Actions & Documents')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="p-8 text-center text-slate-500">{t('Đang tải đơn xuất khẩu…', 'Loading export orders…')}</td></tr>
            ) : error ? (
              <tr><td colSpan={6} className="p-8 text-center"><span role="alert">{error}</span>{' '}<button type="button" onClick={reload} className="font-semibold underline">{t('Thử lại', 'Retry')}</button></td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-slate-500">{t('Chưa có đơn phù hợp bộ lọc.', 'No orders match the current filters.')}</td></tr>
            ) : (
              orders.map((o) => {
                const docNum = o.documentNumber || `INV-${o.orderNumber.replace(/^VB-/, '')}`;
                const isTerminal = !o.allowedNext?.length;
                const canCancel = Boolean(o.cancellationMode);
                const docPending = !o.documentNumber || ['pending', 'failed'].includes(o.postCheckout?.documentStatus);
                const wp = o.workshopProgress;
                const badgeCls = STATUS_BADGE_CLASSES[o.status] || 'bg-slate-100 text-slate-700';
                const { customs, transit } = getShipmentDurations(o);
                return (
                  <tr key={o._id} role="row" className="portal-record hover:bg-slate-50">
                    <td role="cell" className="portal-record-primary p-3">
                      <div className="font-mono font-semibold text-slate-900">{o.orderNumber}</div>
                      <div className="text-slate-500">{o.buyerName}</div>
                      {o.trackingNumber && <div className="font-mono text-[11px] text-slate-600">AWB {o.trackingNumber}</div>}
                      {o.giftWrap && (
                        <div className="mt-0.5 inline-block rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                          {t('Gói quà', 'Gift wrap')}{o.giftMessage ? ` · “${o.giftMessage}”` : ''}
                        </div>
                      )}
                      {o.orderNote && <div className="max-w-56 whitespace-normal break-words text-[11px] italic text-slate-600">{t('Ghi chú', 'Note')}: {o.orderNote}</div>}
                    </td>
                    <td role="cell" className="p-3">
                      <span className="portal-record-label">{t('Tuyến / Hãng vận chuyển', 'Route / Carrier')}</span>
                      <div className="font-medium text-slate-900">VN → {o.destinationCountry} ({o.incoterms})</div>
                      <div className="text-slate-500">{o.carrierName}</div>
                    </td>
                    <td role="cell" className="p-3 font-mono text-slate-600 tabular-nums">
                      <span className="portal-record-label font-sans">{t('Cân thực / Quy đổi / Tính cước', 'Actual / Volumetric / Chargeable')}</span>
                      {o.actualWeightKg} / {o.volumetricWeightKg} / <strong className="text-slate-900">{o.chargeableWeightKg}kg</strong>
                    </td>
                    <td role="cell" className="p-3 text-slate-700 tabular-nums">
                      <div className="space-y-1">
                        <div>
                          {t('Thông quan', 'Customs')}: <strong>{customs.hours}h</strong>{' '}
                          <span className={`text-[10px] font-medium ${customs.isActual ? 'text-emerald-700' : 'text-slate-400'}`}>
                            ({durationLabel(customs)})
                          </span>
                        </div>
                        <div>
                          {t('Vận chuyển', 'Transit')}: <strong>{(transit.hours / 24).toFixed(1)} {t('ngày', 'days')}</strong>{' '}
                          <span className={`text-[10px] font-medium ${transit.isActual ? 'text-emerald-700' : 'text-slate-400'}`}>
                            ({durationLabel(transit)})
                          </span>
                        </div>
                      </div>
                    </td>
                    <td role="cell" className="portal-record-status p-3">
                      <div className="space-y-1">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap ${badgeCls}`}>
                          {statusLabel(o.status)}
                        </span>
                        {o.cancellationMode === 'pending' && <p className="max-w-48 whitespace-normal break-words font-semibold text-amber-800">{statusLabel('cancel_requested')} · {o.cancellation.reason}</p>}
                        {o.cancellationMode === 'pending' && o.cancellation.recallResponses?.map(response => (
                          <p key={response.sellerId} className="max-w-48 whitespace-normal break-words">
                            {o.items.find(item => item.sellerId === response.sellerId)?.sellerName} · {response.canRecall
                              ? t('Có thể thu hồi', 'Can recall') : t('Không thể thu hồi', 'Cannot recall')}
                          </p>
                        ))}
                        {o.cancellation?.refundedAt && <p>{t('Đã hoàn','Refunded')} ${Number(o.cancellation.refundUSD || 0).toFixed(2)}</p>}
                        {wp && wp.totalWorkshops > 1 && ['paid', 'processing', 'packed'].includes(o.status) && (
                          <div className={`text-xs font-medium ${wp.allReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {t(`${wp.readyCount}/${wp.totalWorkshops} xưởng đã đóng gói`, `${wp.readyCount}/${wp.totalWorkshops} workshops packed`)}
                          </div>
                        )}
                      </div>
                    </td>
                    <td role="cell" className="portal-record-actions p-3">
                      <div className="flex flex-wrap gap-1.5 lg:whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isTerminal}
                          title={isTerminal
                            ? t('Chưa có mốc tiếp theo khả dụng', 'No available transitions')
                            : t('Cập nhật mốc vận chuyển', 'Update shipment milestone')}
                          onClick={(event) => openDetailModal(o, event.currentTarget)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 font-medium hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" /> {t('Cập nhật', 'Update')}
                        </button>
                        {o.status !== 'cancelled' && (docPending ?
                          <button type="button" className="underline" onClick={() => retryDocuments(o)}>{t('Tạo lại chứng từ','Retry documents')}</button>
                          : <>
                        <a
                          href={`/api/documents/${docNum}/pdf`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0d5c66] text-white font-medium hover:bg-[#094750]"
                        >
                          <FileDown className="w-3.5 h-3.5" /> PDF
                        </a>
                        <Link
                          to={`/operator/verify/${docNum}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#0d5c66]/35 text-[#0d5c66] font-medium hover:bg-[#dff0f1]/60"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> {t('Xác minh', 'Verify')}
                        </Link></>)}
                        {canCancel && (
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(o)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-medium hover:bg-rose-50"
                          >
                            <Ban className="w-3.5 h-3.5" /> {o.cancellationMode === 'pending' ? t('Duyệt hủy','Approve cancellation') : t('Hủy', 'Cancel')}
                          </button>
                        )}
                        {o.cancellationMode === 'pending' && <button type="button" onClick={() => handleCancelOrder(o,true)} className="rounded-lg border px-2 py-1">{t('Từ chối hủy','Decline cancellation')}</button>}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <OrderQueuePagination pagination={pagination} loading={loading || Boolean(error)} setPage={setPage} />

      {activeOrder && (
        <ModalDialog onClose={closeDetail} returnFocusRef={detailTrigger} aria-labelledby="shipment-dialog-title"
          className="portal-modal max-w-lg">
          <form onSubmit={handleDetailSubmit} className="space-y-4 p-4 text-sm sm:p-6">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 id="shipment-dialog-title" className="text-lg font-semibold text-slate-900">{t('Cập nhật hành trình đơn', 'Update shipment milestone')}</h2>
                <p className="font-mono text-xs text-slate-500">{activeOrder.orderNumber} · {activeOrder.buyerName}</p>
              </div>
              <button type="button" data-initial-focus aria-label={t('Đóng cập nhật hành trình', 'Close shipment update')} disabled={saving} onClick={closeDetail} className="shrink-0 rounded-lg p-2 text-slate-500 hover:text-slate-800">
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="shipment-status" className="block text-xs font-bold mb-1">{t('Trạng thái mới', 'New status')}</label>
                {activeOrder.workshopProgress?.totalWorkshops > 1 &&
                  ['paid', 'processing'].includes(activeOrder.status) &&
                  !activeOrder.workshopProgress.allReady && (
                    <p className="mb-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                      {lang === 'vi' ? (
                        <>
                          Đơn gồm <strong>{activeOrder.workshopProgress.totalWorkshops} xưởng</strong> (mới{' '}
                          <strong>{activeOrder.workshopProgress.readyCount}/{activeOrder.workshopProgress.totalWorkshops}</strong> bàn giao).
                          Chỉ mở các mốc từ “Đã đóng gói” trở đi khi đủ tất cả xưởng xác nhận.
                        </>
                      ) : (
                        <>
                          This order spans <strong>{activeOrder.workshopProgress.totalWorkshops} workshops</strong> (
                          <strong>{activeOrder.workshopProgress.readyCount}/{activeOrder.workshopProgress.totalWorkshops}</strong> handed over).
                          Statuses from “Packed” onward unlock once all workshops confirm handover.
                        </>
                      )}
                    </p>
                  )}
                <select id="shipment-status" value={detailForm.status} onChange={(e) => setDetailForm({ ...detailForm, status: e.target.value })} className="w-full border rounded-lg px-3 py-2">
                  {activeOrder.allowedNext.map(s => <option key={s} value={s}>{statusLabel(s)}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="shipment-location" className="block text-xs font-bold mb-1">{t('Vị trí hiện tại', 'Current location')}</label>
                <input id="shipment-location" value={detailForm.location} onChange={(e) => setDetailForm({ ...detailForm, location: e.target.value })} placeholder={t('VD: Tan Son Nhat Customs / Narita Hub', 'e.g. Tan Son Nhat Customs / Narita Hub')} className="w-full border rounded-lg px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="shipment-tracking" className="block text-xs font-bold mb-1">{t('Mã vận đơn / AWB (tùy chọn)', 'Tracking / AWB number (optional)')}</label>
                <input id="shipment-tracking" maxLength={80} value={detailForm.trackingNumber} onChange={(e) => setDetailForm({ ...detailForm, trackingNumber: e.target.value })} placeholder={t('VD: EE123456789VN', 'e.g. EE123456789VN')} className="w-full border rounded-lg px-3 py-2 font-mono" />
                <p className="mt-1 text-[11px] text-slate-500">{t('Người mua sẽ thấy mã này tại trang theo dõi đơn.', 'Buyers see this number on their order tracking page.')}</p>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="shipment-note" className="block text-xs font-bold mb-1">{t('Ghi chú vận hành', 'Operational note')}</label>
                <input required={detailForm.status === 'lost'} id="shipment-note" value={detailForm.note} onChange={(e) => setDetailForm({ ...detailForm, note: e.target.value })} placeholder={t('VD: Đã niêm phong kiện hàng và thông quan xuất khẩu', 'e.g. Shipment sealed and cleared for export')} className="w-full border rounded-lg px-3 py-2" />
              </div>
              <details className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-slate-700">
                  {t('Cập nhật số giờ thực tế (tùy chọn)', 'Update actual hours (optional)')}
                </summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="shipment-customs-hours" className="block text-xs font-bold mb-1">{t('Số giờ thông quan', 'Customs hours')}</label>
                    <input
                      id="shipment-customs-hours"
                      type="number"
                      step="0.5"
                      min="0"
                      placeholder={hoursPlaceholder(activeDurations.customs)}
                      value={detailForm.customsHours}
                      onChange={(e) => setDetailForm({ ...detailForm, customsHours: e.target.value })}
                      className="w-full border rounded-lg bg-white px-3 py-2"
                    />
                  </div>
                  <div>
                    <label htmlFor="shipment-transit-hours" className="block text-xs font-medium mb-1">
                      {t('Số giờ vận chuyển', 'Transit hours')} {detailForm.transitHours !== '' && Number.isFinite(Number(detailForm.transitHours)) ? `(≈ ${(Number(detailForm.transitHours) / 24).toFixed(1)} ${t('ngày', 'days')})` : ''}
                    </label>
                    <input
                      id="shipment-transit-hours"
                      type="number"
                      step="0.5"
                      min="0"
                      placeholder={hoursPlaceholder(activeDurations.transit)}
                      value={detailForm.transitHours}
                      onChange={(e) => setDetailForm({ ...detailForm, transitHours: e.target.value })}
                      className="w-full border rounded-lg bg-white px-3 py-2"
                    />
                  </div>
                </div>
              </details>
            </div>
            {detailError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-rose-800">{detailError}</p>}
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" disabled={saving} onClick={closeDetail} className="px-4 py-2 rounded-lg bg-slate-100 font-semibold">{t('Đóng', 'Close')}</button>
              <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg portal-primary disabled:opacity-60">{saving ? t('Đang lưu…', 'Saving…') : t('Lưu cập nhật', 'Save update')}</button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
