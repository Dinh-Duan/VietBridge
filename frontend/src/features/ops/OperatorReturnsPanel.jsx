import OrderQueuePagination from './OrderQueuePagination.jsx';
import React, { useRef, useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw, Search, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import ImageLightbox from '../storefront/components/ImageLightbox.jsx';

const REASON_LABELS = {
  shipment_issue: { vi: 'Sự cố vận chuyển', en: 'Shipping issue' },
  damaged_in_transit: { vi: 'Hư hỏng khi vận chuyển', en: 'Damaged in transit' },
  wrong_item: { vi: 'Giao sai sản phẩm', en: 'Wrong item delivered' },
  not_as_described: { vi: 'Không đúng mô tả', en: 'Not as described' },
  missing_parts: { vi: 'Thiếu phụ kiện/món', en: 'Missing parts or items' },
  customs_issue: { vi: 'Vấn đề hải quan', en: 'Customs issue' }
};

const STATUS_META = {
  pending: { label: { vi: 'Chờ duyệt', en: 'Pending review' }, cls: 'bg-amber-100 text-amber-800' },
  approved: { label: { vi: 'Đã duyệt', en: 'Approved' }, cls: 'bg-sky-100 text-sky-800' },
  refunded: { label: { vi: 'Đã hoàn tiền', en: 'Refunded' }, cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: { vi: 'Từ chối', en: 'Rejected' }, cls: 'bg-rose-100 text-rose-800' }
};

export default function OperatorReturnsPanel({ embedded = false }) {
  const showToast = useNotice();
  const { lang, locale, t } = usePortalLang();
  const statusLabel = (s) => STATUS_META[s]?.label?.[lang] || s;
  const reasonLabel = (r) => REASON_LABELS[r]?.[lang] || r;
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const latest = useRef(0);
  const [claims, setClaims] = useState([]);
  const [filter, setFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState({});
  const [refundInputs, setRefundInputs] = useState({});
  const [faultInputs, setFaultInputs] = useState({});
  const [dispositionInputs, setDispositionInputs] = useState({});
  const [busyId, setBusyId] = useState('');
  const [lightbox, setLightbox] = useState(null);

  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status: filter, page: String(page) });
      if (search.trim()) qs.set('search', search.trim());
      const d = await apiRequest(`/api/returns?${qs.toString()}`);
      if (id !== latest.current) return;
      setPagination(d.pagination);
      setPage(d.pagination.page);
      const list = d.returns || [];
      setClaims(list);
      setRefundInputs((prev) => {
        const next = { ...prev };
        for (const c of list) {
          if (next[c._id] === undefined) {
            next[c._id] = String(Number(c.requestedRefundUSD || 0).toFixed(2));
          }
        }
        return next;
      });
      setFaultInputs((prev) => {
        const next = { ...prev };
        for (const c of list) {
          if (next[c._id] === undefined) next[c._id] = c.faultParty || 'unassigned';
        }
        return next;
      });
      setDispositionInputs((prev) => {
        const next = { ...prev };
        for (const c of list) {
          if (next[c._id] === undefined) next[c._id] = c.inventoryDisposition || 'none';
        }
        return next;
      });
    } catch (err) {
      if (id === latest.current) { setClaims([]); showToast(err.message, 'error'); }
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [filter, search, showToast, page]);

  useEffect(() => { load(); }, [load]);

  const resolve = async (claim, status) => {
    if (busyId) return;
    const rawNote = (notes[claim._id] || '').trim();
    if (status === 'rejected' && rawNote.length < 3) {
      showToast(t('Vui lòng nhập lý do từ chối khiếu nại (tối thiểu 3 ký tự).', 'Please enter a rejection reason (at least 3 characters).'), 'error');
      return;
    }
    setBusyId(claim._id);
    try {
      const label = statusLabel(status);
      const body = {
        status,
        resolutionNote: rawNote || t(`Đã cập nhật sang "${label}"`, `Updated to "${label}"`),
        faultParty: faultInputs[claim._id] || claim.faultParty || 'unassigned',
        inventoryDisposition: dispositionInputs[claim._id] || claim.inventoryDisposition || 'none'
      };
      if (status === 'refunded') {
        body.refundedAmountUSD = Number(refundInputs[claim._id] ?? claim.requestedRefundUSD);
      }
      await apiRequest(`/api/returns/${claim._id}`, {
        method: 'PATCH',
        body
      });
      showToast(t(
        `Đã xử lý yêu cầu đổi trả đơn ${claim.orderNumber}: ${label}`,
        `Processed return request for ${claim.orderNumber}: ${label}`
      ));
      load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className={embedded ? 'space-y-4' : 'portal-content space-y-5'}>
      <header className="flex flex-wrap items-center justify-between gap-3">
        {!embedded ? (
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl flex items-center gap-2">
            <RotateCcw className="text-[var(--portal-accent)]" /> {t('Đổi trả & Hoàn tiền', 'Returns & Refunds')}
          </h1>
        ) : (
          <h2 className="text-base font-semibold text-slate-900">
            {t(`Hàng đợi xử lý đổi trả (${pagination?.total ?? claims.length})`, `Returns queue (${pagination?.total ?? claims.length})`)}
          </h2>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setPage(1);
              setSearch(searchInput);
            }}
            className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          >
            <Search size={13} className="text-slate-400" />
            <input
              aria-label={t('Tìm theo mã đơn', 'Search by order number')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('Tìm mã đơn (VD: VB-2026…)', 'Search order #…')}
              className="w-40 px-2 py-1.5 outline-none"
            />
          </form>
          <select aria-label={t('Lọc trạng thái đổi trả', 'Filter return status')} value={filter} onChange={(e) => { setPage(1); setFilter(e.target.value); }} className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium bg-white">
            <option value="all">{t('Tất cả', 'All')}</option>
            <option value="pending">{t('Chờ duyệt', 'Pending review')}</option>
            <option value="approved">{t('Đã duyệt', 'Approved')}</option>
            <option value="refunded">{t('Đã hoàn tiền', 'Refunded')}</option>
            <option value="rejected">{t('Từ chối', 'Rejected')}</option>
          </select>
          <button type="button" onClick={load} aria-label={t('Tải lại', 'Reload')} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <RefreshCw size={15} />
          </button>
        </div>
      </header>

      <div className="space-y-3">
        {loading ? (
          <div className="card-glass p-6 text-sm text-slate-500">{t('Đang tải danh sách khiếu nại…', 'Loading return claims…')}</div>
        ) : claims.length === 0 ? (
          <div className="card-glass p-8 text-center text-sm text-slate-500">{t('Chưa có yêu cầu đổi trả nào.', 'No return requests found.')}</div>
        ) : (
          claims.map((c) => {
            const sm = STATUS_META[c.status] || { cls: 'bg-slate-100 text-slate-700' };
            const isBusy = busyId === c._id;
            const ctx = c.orderContext;
            const confirmedRefund = c.refundedAmountUSD !== null && c.refundedAmountUSD !== undefined ? c.refundedAmountUSD : null;
            return (
              <article key={c._id} className="card-glass p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">{c.orderNumber}</span>
                    <span className="text-slate-600">{reasonLabel(c.reason)}</span>
                    {ctx && (
                      <span className="text-slate-500">
                        · {ctx.buyerName} ({ctx.destinationCountry}) · {t('Trạng thái đơn', 'Order')}: <strong>{ctx.orderStatus}</strong>
                      </span>
                    )}
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full font-medium shrink-0 ${sm.cls}`}>
                    {statusLabel(c.status)}
                  </span>
                </div>

                <p className="text-sm text-slate-700">{c.description}</p>

                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 font-semibold ${c.resolutionType === 'exchange' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-700'}`}>
                    {c.resolutionType === 'exchange' ? t('Khách muốn đổi hàng mới', 'Buyer wants an exchange') : t('Khách muốn hoàn tiền', 'Buyer wants a refund')}
                  </span>
                  {c.returnTrackingNumber ? (
                    <span className="text-slate-600">{t('Mã vận đơn gửi trả', 'Return tracking')}: <strong className="font-mono">{c.returnTrackingNumber}</strong></span>
                  ) : c.status === 'approved' ? (
                    <span className="text-amber-700">{t('Chờ khách gửi mã vận đơn hoàn hàng', 'Awaiting buyer return tracking number')}</span>
                  ) : null}
                </div>

                {ctx && (
                  <div className="grid gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <div className="font-semibold text-slate-700">
                        {c.claimedItems?.length > 0
                          ? t('Sản phẩm khách khiếu nại:', 'Claimed line items:')
                          : t('Toàn bộ sản phẩm trong đơn:', 'Order line items:')}
                      </div>
                      {(c.claimedItems?.length > 0 ? c.claimedItems : ctx.items || []).map((it, idx) => (
                        <div key={idx} className="flex justify-between gap-2 text-slate-600">
                          <span>{it.sellerName ? `[${it.sellerName}] ` : ''}{lang === 'vi' ? it.nameVi : it.nameEn} × {it.qty}</span>
                          <span className="font-mono tabular-nums">${Number(it.requestedAmountUSD ?? it.lineTotalUSD ?? 0).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1 text-slate-700 tabular-nums">
                      <div>{t('Tổng đã thu của đơn', 'Order total collected')}: <strong>${Number(ctx.totalUSD || 0).toFixed(2)}</strong></div>
                      <div>{t('Đã hoàn trước đó', 'Prior refunded')}: <strong>${Number(ctx.priorRefundedUSD || 0).toFixed(2)}</strong></div>
                      <div>{t('Còn có thể hoàn tối đa', 'Remaining refundable')}: <strong className="text-emerald-700">${Number(ctx.remainingRefundableUSD || 0).toFixed(2)}</strong></div>
                      <div className="text-slate-500">{t('Ngày gửi', 'Submitted')}: {new Date(c.createdAt).toLocaleString(locale)}</div>
                    </div>
                  </div>
                )}

                {c.evidenceImages?.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-700">{t('Ảnh bằng chứng người mua:', 'Buyer evidence photos:')}</div>
                    <div className="flex flex-wrap gap-2">
                      {c.evidenceImages.map((imgUrl, idx) => (
                        <button
                          key={imgUrl}
                          type="button"
                          onClick={() => setLightbox({ images: c.evidenceImages, initialIndex: idx, alt: c.orderNumber })}
                          className="h-16 w-16 overflow-hidden rounded-lg border border-slate-300 bg-white hover:border-[#0d5c66]"
                        >
                          <img src={imgUrl} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {c.sellerResponses?.length > 0 && (
                  <div className="space-y-2">
                    {c.sellerResponses.map((sr, idx) => (
                      <div key={idx} className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-1.5 text-amber-950">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                          <span className="inline-flex items-center gap-1">
                            <ShieldAlert size={13} />
                            {sr.sellerName} · {sr.decision === 'agree' ? t('Đồng ý hoàn tiền', 'Agreed') : t('Phản biện', 'Disputed')}
                          </span>
                          <span className="text-[11px] font-normal text-amber-800">{new Date(sr.respondedAt).toLocaleString(locale)}</span>
                        </div>
                        <p>{sr.comment}</p>
                        {sr.evidenceImages?.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {sr.evidenceImages.map((u, imgIdx) => (
                              <button
                                key={u}
                                type="button"
                                onClick={() => setLightbox({ images: sr.evidenceImages, initialIndex: imgIdx, alt: sr.sellerName })}
                                className="h-14 w-14 overflow-hidden rounded-lg border border-amber-300 bg-white"
                              >
                                <img src={u} alt="" className="h-full w-full object-cover" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-4 font-semibold text-slate-900 tabular-nums">
                  <span>{t('Khách đề nghị hoàn', 'Requested refund')}: ${Number(c.requestedRefundUSD || 0).toFixed(2)}</span>
                  {c.status === 'refunded' && (
                    <span className="text-emerald-700">
                      {t('Số tiền thực hoàn', 'Refunded amount')}: ${Number(confirmedRefund ?? c.requestedRefundUSD ?? 0).toFixed(2)}
                    </span>
                  )}
                </div>

                {c.resolutionNote && (
                  <p className="rounded-lg bg-slate-50 p-2.5 text-slate-600">
                    {t(`Ghi chú xử lý (${c.resolvedByName})`, `Resolution note (${c.resolvedByName})`)}: {c.resolutionNote}
                  </p>
                )}

                {['pending', 'approved'].includes(c.status) && (
                  <div className="space-y-2.5 pt-3 border-t border-slate-100">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <label className="space-y-1 font-medium text-slate-700">
                        <span>{t('Bên chịu lỗi', 'Fault party')}</span>
                        <select
                          value={faultInputs[c._id] || 'unassigned'}
                          disabled={isBusy}
                          onChange={(e) => setFaultInputs((prev) => ({ ...prev, [c._id]: e.target.value }))}
                          className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                        >
                          <option value="unassigned">{t('Theo tỷ lệ đơn', 'Proportional (default)')}</option>
                          <option value="seller">{t('Lỗi xưởng / đóng gói', 'Workshop fault')}</option>
                          <option value="carrier">{t('Lỗi hãng vận chuyển (Sàn chịu)', 'Carrier fault (Platform)')}</option>
                          <option value="customs">{t('Sự cố hải quan (Sàn chịu)', 'Customs (Platform)')}</option>
                          <option value="platform">{t('Sàn hỗ trợ', 'Platform absorbed')}</option>
                        </select>
                      </label>
                      <label className="space-y-1 font-medium text-slate-700">
                        <span>{t('Xử lý tồn kho hoàn', 'Inventory disposition')}</span>
                        <select
                          value={dispositionInputs[c._id] || 'none'}
                          disabled={isBusy}
                          onChange={(e) => setDispositionInputs((prev) => ({ ...prev, [c._id]: e.target.value }))}
                          className="w-full border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                        >
                          <option value="none">{t('Không hoàn kho (giữ hàng)', 'No restock (keep item)')}</option>
                          <option value="restock">{t('Nhập lại tồn kho', 'Restock returned items')}</option>
                          <option value="damaged_writeoff">{t('Hàng hỏng / hủy bỏ', 'Damaged write-off')}</option>
                        </select>
                      </label>
                      <label className="space-y-1 font-medium text-slate-700">
                        <span>{t('Thực hoàn (USD)', 'Refund amount (USD)')}</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={c.requestedRefundUSD}
                          disabled={isBusy}
                          value={refundInputs[c._id] ?? String(c.requestedRefundUSD)}
                          onChange={(e) => setRefundInputs((prev) => ({ ...prev, [c._id]: e.target.value }))}
                          className="w-full border border-slate-300 rounded-lg px-2 py-1.5 font-mono tabular-nums"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        aria-label={t('Ghi chú quyết định xử lý', 'Resolution note')}
                        value={notes[c._id] || ''}
                        onChange={(e) => setNotes((prev) => ({ ...prev, [c._id]: e.target.value }))}
                        placeholder={t('Ghi chú quyết định xử lý (bắt buộc khi từ chối)…', 'Resolution note (required when rejecting)…')}
                        disabled={isBusy}
                        className="flex-1 min-w-52 border border-slate-300 rounded-lg px-2.5 py-1.5"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {c.status === 'pending' && (
                          <button type="button" disabled={isBusy} onClick={() => resolve(c, 'approved')} className="portal-primary !min-h-8 !py-1.5 !px-3 !text-xs disabled:opacity-50 whitespace-nowrap">
                            {t('Duyệt hoàn', 'Approve return')}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => resolve(c, 'refunded')}
                          className={
                            c.status === 'approved'
                              ? 'portal-primary !min-h-8 !py-1.5 !px-3 !text-xs disabled:opacity-50 whitespace-nowrap'
                              : 'px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 font-medium hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap'
                          }
                        >
                          {t('Xác nhận thực hoàn', 'Confirm refund')}
                        </button>
                        <button type="button" disabled={isBusy} onClick={() => resolve(c, 'rejected')} className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-700 font-medium hover:bg-rose-50 disabled:opacity-50 whitespace-nowrap">
                          {t('Từ chối', 'Reject')}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
      {pagination && <OrderQueuePagination pagination={pagination} loading={loading} setPage={setPage} unitVi="khiếu nại" unitEn="claims" />}

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          initialIndex={lightbox.initialIndex}
          alt={lightbox.alt}
          lang={lang}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
