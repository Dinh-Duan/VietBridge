import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Clock, Eye, RefreshCw, Search, Wallet, X, XCircle } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import ModalDialog from '../../components/ModalDialog.jsx';

const PAYOUT_STATUS_META = {
  pending: { labelVi: 'Chờ duyệt', labelEn: 'Pending review', cls: 'bg-amber-100 text-amber-800' },
  approved: { labelVi: 'Đã duyệt chi', labelEn: 'Approved', cls: 'bg-sky-100 text-sky-800' },
  paid: { labelVi: 'Đã chuyển khoản', labelEn: 'Paid', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { labelVi: 'Từ chối', labelEn: 'Rejected', cls: 'bg-rose-100 text-rose-800' },
  cancelled: { labelVi: 'Xưởng đã hủy', labelEn: 'Cancelled', cls: 'bg-slate-100 text-slate-600' }
};

const fmtUSD = (val) =>
  `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function AdminPayoutsPanel() {
  const showToast = useNotice();
  const { locale, t } = usePortalLang();
  const [payouts, setPayouts] = useState([]);
  const [summary, setSummary] = useState({
    pendingCount: 0,
    approvedCount: 0,
    paidCount: 0,
    rejectedCount: 0,
    cancelledCount: 0,
    pendingHoldAmountUSD: 0,
    paidTotalUSD: 0
  });
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState({});
  const [busyId, setBusyId] = useState('');
  const [detailPayout, setDetailPayout] = useState(null);
  const [overrideTarget, setOverrideTarget] = useState(null);
  const [overrideNote, setOverrideNote] = useState('');

  const statusLabel = (status) => {
    const meta = PAYOUT_STATUS_META[status];
    return meta ? t(meta.labelVi, meta.labelEn) : status;
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiRequest(`/api/payouts?${qs.toString()}`);
      setPayouts(res.payouts || []);
      if (res.summary) setSummary(res.summary);
      if (res.pagination) setPagination(res.pagination);
    } catch (err) {
      setError(err.message || '__LOAD_ERROR__');
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, showToast, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleResolve = async (payout, nextStatus, opts = {}) => {
    if (busyId) return;
    const noteText = String(opts.note ?? notes[payout._id] ?? '').trim();
    if (nextStatus === 'rejected' && noteText.length < 3) {
      showToast(
        t(
          'Vui lòng nhập lý do từ chối yêu cầu rút tiền (tối thiểu 3 ký tự).',
          'Please enter a rejection reason (at least 3 characters).'
        ),
        'error'
      );
      return;
    }
    setBusyId(payout._id);
    try {
      const res = await apiRequest(`/api/payouts/${payout._id}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          resolutionNote: noteText,
          ...(opts.overrideDisputeHold ? { overrideDisputeHold: true } : {})
        }
      });
      const label = statusLabel(nextStatus);
      showToast(
        t(
          `Đã cập nhật yêu cầu rút tiền của ${payout.sellerName} sang "${label}".`,
          `Updated payout request for ${payout.sellerName} to "${label}".`
        )
      );
      setNotes((prev) => ({ ...prev, [payout._id]: '' }));
      setOverrideTarget(null);
      setOverrideNote('');
      if (detailPayout?._id === payout._id && res?.payout) {
        setDetailPayout({ ...detailPayout, ...res.payout });
      }
      await load();
    } catch (err) {
      if (err.code === 'DISPUTE_HOLD_EXCEEDED') {
        setOverrideTarget({ payout, nextStatus, message: err.message });
        setOverrideNote(noteText);
      } else {
        showToast(err.message, 'error');
        if (err.status === 400 || err.status === 409) {
          await load();
        }
      }
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-glass p-4 space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Clock size={14} className="text-amber-600" /> {t('Chờ duyệt', 'Pending review')}
          </div>
          <div className="text-2xl font-semibold text-amber-700 tabular-nums">{summary.pendingCount}</div>
          <div className="text-[11px] text-slate-500">{t('Yêu cầu đang chờ kiểm tra', 'Requests awaiting verification')}</div>
        </div>
        <div className="card-glass p-4 space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-sky-600" /> {t('Đã duyệt chi', 'Approved')}
          </div>
          <div className="text-2xl font-semibold text-sky-700 tabular-nums">{summary.approvedCount}</div>
          <div className="text-[11px] text-slate-500">{t('Chờ xác nhận chuyển khoản', 'Awaiting transfer confirmation')}</div>
        </div>
        <div className="card-glass p-4 space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Wallet size={14} className="text-emerald-600" /> {t('Đã chuyển khoản', 'Paid')}
          </div>
          <div className="text-2xl font-semibold text-emerald-700 tabular-nums">{summary.paidCount}</div>
          <div className="text-[11px] text-slate-500">{t('Tổng đã chi:', 'Total disbursed:')} {fmtUSD(summary.paidTotalUSD)}</div>
        </div>
        <div className="card-glass p-4 space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Banknote size={14} className="text-[#1d4d3a]" /> {t('Tổng tiền đang chờ chi', 'Total pending disbursement')}
          </div>
          <div className="text-2xl font-semibold text-[#1d4d3a] tabular-nums">{fmtUSD(summary.pendingHoldAmountUSD)}</div>
          <div className="text-[11px] text-slate-500">{t('Gồm Chờ duyệt + Đã duyệt chi', 'Includes Pending + Approved')}</div>
        </div>
      </div>

      <div className="card-glass p-4 flex flex-wrap items-center gap-2 text-xs">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput);
          }}
          className="flex items-center rounded-xl border border-slate-300 bg-white px-2.5 flex-1 min-w-52"
        >
          <Search size={14} className="text-slate-400" />
          <input
            aria-label={t('Tìm theo tên xưởng, ngân hàng hoặc chủ tài khoản', 'Search by workshop, bank, or account holder')}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('Tìm theo tên xưởng, ngân hàng, chủ tài khoản…', 'Search by workshop, bank, or account holder…')}
            className="w-full px-2 py-1.5 outline-none"
          />
        </form>
        <select
          aria-label={t('Lọc trạng thái rút tiền', 'Filter payout status')}
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="border border-slate-300 rounded-xl px-3 py-1.5 font-bold bg-white"
        >
          <option value="all">{t('Tất cả trạng thái', 'All statuses')}</option>
          <option value="pending">{t('Chờ duyệt', 'Pending review')}</option>
          <option value="approved">{t('Đã duyệt chi', 'Approved')}</option>
          <option value="paid">{t('Đã chuyển khoản', 'Paid')}</option>
          <option value="rejected">{t('Từ chối', 'Rejected')}</option>
          <option value="cancelled">{t('Xưởng đã hủy', 'Cancelled by workshop')}</option>
        </select>
        <button
          type="button"
          onClick={load}
          className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50"
          aria-label={t('Tải lại yêu cầu rút tiền', 'Reload payout requests')}
        >
          <RefreshCw size={14} />
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{error === '__LOAD_ERROR__' ? t('Không tải được danh sách yêu cầu rút tiền.', 'Failed to load payout requests.') : error}</span>
          <button type="button" onClick={load} className="rounded-lg bg-rose-700 px-3 py-1 font-bold text-white">
            {t('Thử lại', 'Retry')}
          </button>
        </div>
      )}

      <div className="card-glass overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
            <tr>
              <th className="p-3">{t('Xưởng / Ngày tạo', 'Workshop / Created')}</th>
              <th className="p-3">{t('Tài khoản nhận', 'Receiving account')}</th>
              <th className="p-3 text-right">{t('Số tiền (USD)', 'Amount (USD)')}</th>
              <th className="p-3">{t('Trạng thái', 'Status')}</th>
              <th className="p-3">{t('Ghi chú & Thao tác đối soát', 'Notes & Settlement Actions')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-500">{t('Đang tải danh sách yêu cầu rút tiền…', 'Loading payout requests…')}</td></tr>
            ) : payouts.length === 0 ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-500">{t('Chưa có yêu cầu rút tiền nào phù hợp bộ lọc.', 'No payout requests match the current filter.')}</td></tr>
            ) : (
              payouts.map((p) => {
                const meta = PAYOUT_STATUS_META[p.status] || { cls: 'bg-slate-100 text-slate-700' };
                const isBusy = busyId === p._id;
                return (
                  <tr key={p._id} className="hover:bg-slate-50 align-top">
                    <td className="p-3 whitespace-nowrap">
                      <div className="font-bold text-slate-900">{p.sellerName}</div>
                      <div className="text-[11px] text-slate-500">{new Date(p.createdAt).toLocaleString(locale)}</div>
                      {p.sellerFinance && (
                        <div className="mt-1 space-y-0.5 text-[10px] tabular-nums">
                          <div className="text-slate-600">{t('Khả dụng:', 'Avail:')} <strong>{fmtUSD(p.sellerFinance.availableBalanceUSD)}</strong></div>
                          {(p.sellerFinance.disputeHoldUSD || 0) > 0 && (
                            <div className="font-semibold text-amber-800">
                              {t('Phong tỏa:', 'Dispute hold:')} {fmtUSD(p.sellerFinance.disputeHoldUSD)} ({p.sellerFinance.openDisputesCount})
                            </div>
                          )}
                          {(p.sellerFinance.deficitUSD || 0) > 0 && (
                            <div className="font-semibold text-rose-700">
                              {t('Âm quỹ:', 'Deficit:')} {fmtUSD(p.sellerFinance.deficitUSD)}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">
                        {p.bankName} · <span className="font-mono">{p.accountNoMasked || '****'}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{p.accountHolder}</div>
                      {p.note && <div className="text-[11px] text-slate-600 mt-0.5">{t('Ghi chú xưởng:', 'Workshop note:')} {p.note}</div>}
                    </td>
                    <td className="p-3 text-right font-semibold text-[#1d4d3a] tabular-nums whitespace-nowrap">
                      {fmtUSD(p.amountUSD)}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full font-bold ${meta.cls}`}>
                        {statusLabel(p.status)}
                      </span>
                      {p.resolvedByName && (
                        <div className="text-[10px] text-slate-500 mt-1">
                          {p.resolvedByName} · {p.resolvedAt ? new Date(p.resolvedAt).toLocaleDateString(locale) : ''}
                        </div>
                      )}
                    </td>
                    <td className="p-3 space-y-2 min-w-[260px]">
                      {p.resolutionNote && (
                        <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                          {t('Ghi chú duyệt:', 'Review note:')} {p.resolutionNote}
                        </div>
                      )}
                      {['pending', 'approved'].includes(p.status) && (
                        <input
                          value={notes[p._id] || ''}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [p._id]: e.target.value }))}
                          placeholder={t('Nhập ghi chú đối soát / mã giao dịch mô phỏng…', 'Enter settlement note or simulated transfer ref…')}
                          disabled={isBusy}
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5"
                        />
                      )}
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailPayout(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-semibold hover:bg-slate-100"
                        >
                          <Eye size={12} /> {t('Chi tiết', 'Details')}
                        </button>
                        {p.status === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResolve(p, 'approved')}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1 font-bold text-white hover:bg-sky-800 disabled:opacity-50"
                          >
                            <CheckCircle2 size={12} /> {isBusy ? t('Đang xử lý…', 'Processing…') : t('Duyệt chi', 'Approve')}
                          </button>
                        )}
                        {p.status === 'approved' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResolve(p, 'paid')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <Banknote size={12} /> {isBusy ? t('Đang xử lý…', 'Processing…') : t('Đã chuyển khoản', 'Mark as paid')}
                          </button>
                        )}
                        {['pending', 'approved'].includes(p.status) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResolve(p, 'rejected')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <XCircle size={12} /> {t('Từ chối', 'Reject')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 px-1">
          <span>
            {t(
              `Hiển thị ${payouts.length} / ${pagination.total} yêu cầu`,
              `Showing ${payouts.length} of ${pagination.total} requests`
            )}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40"
            >
              {t('← Trước', '← Prev')}
            </button>
            <span className="font-bold">
              {t(
                `Trang ${pagination.page} / ${pagination.totalPages}`,
                `Page ${pagination.page} of ${pagination.totalPages}`
              )}
            </span>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40"
            >
              {t('Sau →', 'Next →')}
            </button>
          </div>
        </div>
      )}

      {detailPayout && (
        <ModalDialog onClose={() => setDetailPayout(null)} aria-labelledby="payout-detail-title" className="portal-modal max-w-md">
          <div className="space-y-4 p-4 text-xs sm:p-6">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 id="payout-detail-title" className="text-base font-semibold text-slate-900">{t('Chi tiết đối soát rút tiền', 'Payout Settlement Details')}</h2>
                <p className="text-slate-500">{detailPayout.sellerName}</p>
              </div>
              <button type="button" data-initial-focus aria-label={t('Đóng', 'Close')} onClick={() => setDetailPayout(null)} className="rounded-lg p-2 text-slate-500 hover:text-slate-800">
                <X size={18} />
              </button>
            </div>
            <dl className="space-y-2">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t('Số tiền yêu cầu', 'Requested amount')}</dt>
                <dd className="font-semibold text-[#1d4d3a] tabular-nums">{fmtUSD(detailPayout.amountUSD)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t('Trạng thái', 'Status')}</dt>
                <dd className="font-bold">{statusLabel(detailPayout.status)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t('Ngân hàng', 'Bank')}</dt>
                <dd className="font-semibold">{detailPayout.bankName}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t('Số tài khoản đầy đủ', 'Full account number')}</dt>
                <dd className="font-mono font-bold">{detailPayout.accountNo}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t('Chủ tài khoản', 'Account holder')}</dt>
                <dd className="font-semibold uppercase">{detailPayout.accountHolder}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">{t('Ngày tạo', 'Created at')}</dt>
                <dd>{new Date(detailPayout.createdAt).toLocaleString(locale)}</dd>
              </div>
              {detailPayout.sellerFinance && (
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1 tabular-nums">
                  <div className="font-bold text-slate-700">{t('Kiểm tra rủi ro xưởng', 'Workshop risk snapshot')}</div>
                  <div className="flex justify-between"><span>{t('Số dư khả dụng', 'Available balance')}</span><strong>{fmtUSD(detailPayout.sellerFinance.availableBalanceUSD)}</strong></div>
                  <div className="flex justify-between"><span>{t('Phong tỏa khiếu nại', 'Open dispute hold')}</span><strong className={detailPayout.sellerFinance.disputeHoldUSD > 0 ? 'text-amber-800' : ''}>{fmtUSD(detailPayout.sellerFinance.disputeHoldUSD)} ({detailPayout.sellerFinance.openDisputesCount})</strong></div>
                  <div className="flex justify-between"><span>{t('Khoản âm cần bù trừ', 'Deficit balance')}</span><strong className={detailPayout.sellerFinance.deficitUSD > 0 ? 'text-rose-700' : ''}>{fmtUSD(detailPayout.sellerFinance.deficitUSD)}</strong></div>
                </div>
              )}
              {detailPayout.note && (
                <div>
                  <dt className="text-slate-500 mb-0.5">{t('Ghi chú của xưởng', 'Workshop note')}</dt>
                  <dd className="rounded-lg bg-slate-50 p-2">{detailPayout.note}</dd>
                </div>
              )}
              {detailPayout.resolutionNote && (
                <div>
                  <dt className="text-slate-500 mb-0.5">{t('Ghi chú quyết toán', 'Settlement note')} ({detailPayout.resolvedByName})</dt>
                  <dd className="rounded-lg bg-slate-50 p-2">{detailPayout.resolutionNote}</dd>
                </div>
              )}
            </dl>
            <p className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900">
              {t(
                'Lưu ý đồ án: Chuyển khoản ngân hàng được mô phỏng trên sổ đối soát nội bộ, không thực hiện trích nợ tài khoản thật.',
                'Demo notice: Bank transfers are simulated in the internal settlement ledger; no real bank debits occur.'
              )}
            </p>
            <div className="flex justify-end">
              <button type="button" onClick={() => setDetailPayout(null)} className="rounded-xl bg-slate-100 px-4 py-2 font-semibold">
                {t('Đóng', 'Close')}
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
      {overrideTarget && (
        <ModalDialog onClose={() => setOverrideTarget(null)} aria-labelledby="payout-override-title" className="portal-modal max-w-md">
          <form
            className="space-y-4 p-4 text-xs sm:p-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (overrideNote.trim().length < 3) {
                showToast(t('Cần nhập lý do ghi đè (tối thiểu 3 ký tự).', 'Override justification is required (min 3 characters).'), 'error');
                return;
              }
              handleResolve(overrideTarget.payout, overrideTarget.nextStatus, {
                overrideDisputeHold: true,
                note: overrideNote
              });
            }}
          >
            <div className="space-y-1">
              <h2 id="payout-override-title" className="text-base font-semibold text-amber-900">
                {t('Xác nhận ghi đè phong tỏa tranh chấp', 'Confirm Dispute-Hold Override')}
              </h2>
              <p className="text-slate-600">{overrideTarget.message}</p>
            </div>
            <label className="block space-y-1 font-semibold">
              <span>{t('Lý do ghi đè (bắt buộc ghi AuditLog)', 'Override justification (audited)')}</span>
              <textarea
                required
                minLength={3}
                rows={3}
                value={overrideNote}
                onChange={(e) => setOverrideNote(e.target.value)}
                placeholder={t('VD: Đã xác minh lỗi thuộc hãng vận chuyển, cho phép chi trả.', 'e.g. Verified carrier fault; approved release.')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOverrideTarget(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold">
                {t('Hủy', 'Cancel')}
              </button>
              <button type="submit" disabled={Boolean(busyId)} className="rounded-lg bg-amber-700 px-3 py-1.5 font-bold text-white hover:bg-amber-800">
                {t('Ghi đè & Tiếp tục', 'Override & Continue')}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
