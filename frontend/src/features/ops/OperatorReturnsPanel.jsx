import OrderQueuePagination from './OrderQueuePagination.jsx';
import React, { useRef, useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';

const REASON_LABELS = {
  shipment_issue: { vi:'Sự cố vận chuyển', en:'Shipping issue' },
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
  const { lang, t } = usePortalLang();
  const statusLabel = (s) => STATUS_META[s]?.label?.[lang] || s;
  const reasonLabel = (r) => REASON_LABELS[r]?.[lang] || r;
  const [page,setPage] = useState(1);
  const [pagination,setPagination] = useState(null);
  const latest = useRef(0);
  const [claims, setClaims] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState({});
  const [refundInputs, setRefundInputs] = useState({});
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const d = await apiRequest(`/api/returns?status=${filter}&page=${page}`);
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
    } catch (err) {
      if (id === latest.current) { setClaims([]); showToast(err.message, 'error'); }
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [filter, showToast, page]);

  useEffect(() => { load(); }, [load]);

  const resolve = async (claim, status) => {
    if (busyId) return;
    setBusyId(claim._id);
    try {
      const label = statusLabel(status);
      const body = {
        status,
        resolutionNote: (notes[claim._id] || '').trim() || t(`Đã cập nhật sang "${label}"`, `Updated to "${label}"`)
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
        <div className="flex items-center gap-2">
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
            const confirmedRefund = c.refundedAmountUSD !== null && c.refundedAmountUSD !== undefined ? c.refundedAmountUSD : null;
            return (
              <article key={c._id} className="card-glass p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-mono text-sm font-semibold text-slate-900">{c.orderNumber}</span>
                    <span className="ml-2 text-slate-600">{reasonLabel(c.reason)}</span>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full font-medium shrink-0 ${sm.cls}`}>
                    {statusLabel(c.status)}
                  </span>
                </div>
                <p className="text-slate-700">{c.description}</p>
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
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
                    <input
                      aria-label={t('Ghi chú quyết định xử lý', 'Resolution note')}
                      value={notes[c._id] || ''}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [c._id]: e.target.value }))}
                      placeholder={t('Ghi chú quyết định xử lý…', 'Resolution note…')}
                      disabled={isBusy}
                      className="flex-1 min-w-44 border border-slate-300 rounded-lg px-2.5 py-1.5"
                    />
                    <label className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <span>{t('Thực hoàn (USD):', 'Refund amount (USD):')}</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        max={c.requestedRefundUSD}
                        disabled={isBusy}
                        value={refundInputs[c._id] ?? String(c.requestedRefundUSD)}
                        onChange={(e) => setRefundInputs((prev) => ({ ...prev, [c._id]: e.target.value }))}
                        className="w-24 border border-slate-300 rounded-lg px-2 py-1.5 font-mono tabular-nums"
                      />
                    </label>
                    {c.status === 'pending' && (
                      <button type="button" disabled={isBusy} onClick={() => resolve(c, 'approved')} className="portal-primary !min-h-8 !py-1.5 !px-3 !text-xs disabled:opacity-50">
                        {t('Duyệt hoàn', 'Approve return')}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => resolve(c, 'refunded')}
                      className={
                        c.status === 'approved'
                          ? 'portal-primary !min-h-8 !py-1.5 !px-3 !text-xs disabled:opacity-50'
                          : 'px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 font-medium hover:bg-slate-50 disabled:opacity-50'
                      }
                    >
                      {t('Xác nhận thực hoàn', 'Confirm refund')}
                    </button>
                    <button type="button" disabled={isBusy} onClick={() => resolve(c, 'rejected')} className="px-3 py-1.5 rounded-lg border border-rose-200 bg-white text-rose-700 font-medium hover:bg-rose-50 disabled:opacity-50">
                      {t('Từ chối', 'Reject')}
                    </button>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
      {pagination && <OrderQueuePagination pagination={pagination} loading={loading} setPage={setPage} />}
    </div>
  );
}
