import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Clock, Eye, RefreshCw, Search, Wallet, X, XCircle } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';

const PAYOUT_STATUS_META = {
  pending: { label: 'Chờ duyệt', cls: 'bg-amber-100 text-amber-800' },
  approved: { label: 'Đã duyệt chi', cls: 'bg-sky-100 text-sky-800' },
  paid: { label: 'Đã chuyển khoản', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Từ chối', cls: 'bg-rose-100 text-rose-800' }
};

const fmtUSD = (val) =>
  `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function AdminPayoutsPanel() {
  const showToast = useNotice();
  const [payouts, setPayouts] = useState([]);
  const [summary, setSummary] = useState({
    pendingCount: 0,
    approvedCount: 0,
    paidCount: 0,
    rejectedCount: 0,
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
      setError(err.message || 'Không tải được danh sách yêu cầu rút tiền.');
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, showToast, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleResolve = async (payout, nextStatus) => {
    if (busyId) return;
    setBusyId(payout._id);
    try {
      const noteText = (notes[payout._id] || '').trim();
      const res = await apiRequest(`/api/payouts/${payout._id}`, {
        method: 'PATCH',
        body: { status: nextStatus, resolutionNote: noteText }
      });
      const label = PAYOUT_STATUS_META[nextStatus]?.label || nextStatus;
      showToast(`Đã cập nhật yêu cầu rút tiền của ${payout.sellerName} sang "${label}".`);
      setNotes((prev) => ({ ...prev, [payout._id]: '' }));
      if (detailPayout?._id === payout._id && res?.payout) {
        setDetailPayout({ ...detailPayout, ...res.payout });
      }
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card-glass p-4 space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Clock size={14} className="text-amber-600" /> Chờ duyệt
          </div>
          <div className="text-2xl font-extrabold text-amber-700 tabular-nums">{summary.pendingCount}</div>
          <div className="text-[11px] text-slate-500">Yêu cầu đang chờ kiểm tra</div>
        </div>
        <div className="card-glass p-4 space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <CheckCircle2 size={14} className="text-sky-600" /> Đã duyệt chi
          </div>
          <div className="text-2xl font-extrabold text-sky-700 tabular-nums">{summary.approvedCount}</div>
          <div className="text-[11px] text-slate-500">Chờ xác nhận chuyển khoản</div>
        </div>
        <div className="card-glass p-4 space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Wallet size={14} className="text-emerald-600" /> Đã chuyển khoản
          </div>
          <div className="text-2xl font-extrabold text-emerald-700 tabular-nums">{summary.paidCount}</div>
          <div className="text-[11px] text-slate-500">Tổng đã chi: {fmtUSD(summary.paidTotalUSD)}</div>
        </div>
        <div className="card-glass p-4 space-y-1">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Banknote size={14} className="text-indigo-600" /> Tổng tiền đang chờ chi
          </div>
          <div className="text-2xl font-extrabold text-indigo-700 tabular-nums">{fmtUSD(summary.pendingHoldAmountUSD)}</div>
          <div className="text-[11px] text-slate-500">Gồm Chờ duyệt + Đã duyệt chi</div>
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
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo tên xưởng, ngân hàng, chủ tài khoản…"
            className="w-full px-2 py-1.5 outline-none"
          />
        </form>
        <select
          aria-label="Lọc trạng thái rút tiền"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="border border-slate-300 rounded-xl px-3 py-1.5 font-bold bg-white"
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="pending">Chờ duyệt</option>
          <option value="approved">Đã duyệt chi</option>
          <option value="paid">Đã chuyển khoản</option>
          <option value="rejected">Từ chối</option>
        </select>
        <button
          type="button"
          onClick={load}
          className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50"
          aria-label="Tải lại yêu cầu rút tiền"
        >
          <RefreshCw size={14} />
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={load} className="rounded-lg bg-rose-700 px-3 py-1 font-bold text-white">
            Thử lại
          </button>
        </div>
      )}

      <div className="card-glass overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
            <tr>
              <th className="p-3">Xưởng / Ngày tạo</th>
              <th className="p-3">Tài khoản nhận</th>
              <th className="p-3 text-right">Số tiền (USD)</th>
              <th className="p-3">Trạng thái</th>
              <th className="p-3">Ghi chú & Thao tác đối soát</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-500">Đang tải danh sách yêu cầu rút tiền…</td></tr>
            ) : payouts.length === 0 ? (
              <tr><td colSpan={5} className="p-6 text-center text-slate-500">Chưa có yêu cầu rút tiền nào phù hợp bộ lọc.</td></tr>
            ) : (
              payouts.map((p) => {
                const meta = PAYOUT_STATUS_META[p.status] || { label: p.status, cls: 'bg-slate-100 text-slate-700' };
                const isBusy = busyId === p._id;
                return (
                  <tr key={p._id} className="hover:bg-slate-50 align-top">
                    <td className="p-3 whitespace-nowrap">
                      <div className="font-bold text-slate-900">{p.sellerName}</div>
                      <div className="text-[11px] text-slate-500">{new Date(p.createdAt).toLocaleString('vi-VN')}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">
                        {p.bankName} · <span className="font-mono">{p.accountNoMasked || '****'}</span>
                      </div>
                      <div className="text-[11px] text-slate-500">{p.accountHolder}</div>
                      {p.note && <div className="text-[11px] text-slate-600 mt-0.5">Ghi chú xưởng: {p.note}</div>}
                    </td>
                    <td className="p-3 text-right font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                      {fmtUSD(p.amountUSD)}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <span className={`inline-block px-2.5 py-0.5 rounded-full font-bold ${meta.cls}`}>
                        {meta.label}
                      </span>
                      {p.resolvedByName && (
                        <div className="text-[10px] text-slate-500 mt-1">
                          {p.resolvedByName} · {p.resolvedAt ? new Date(p.resolvedAt).toLocaleDateString('vi-VN') : ''}
                        </div>
                      )}
                    </td>
                    <td className="p-3 space-y-2 min-w-[260px]">
                      {p.resolutionNote && (
                        <div className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                          Ghi chú duyệt: {p.resolutionNote}
                        </div>
                      )}
                      {['pending', 'approved'].includes(p.status) && (
                        <input
                          value={notes[p._id] || ''}
                          onChange={(e) => setNotes((prev) => ({ ...prev, [p._id]: e.target.value }))}
                          placeholder="Nhập ghi chú đối soát / mã giao dịch mô phỏng…"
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
                          <Eye size={12} /> Chi tiết
                        </button>
                        {p.status === 'pending' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResolve(p, 'approved')}
                            className="inline-flex items-center gap-1 rounded-lg bg-sky-700 px-2.5 py-1 font-bold text-white hover:bg-sky-800 disabled:opacity-50"
                          >
                            <CheckCircle2 size={12} /> {isBusy ? 'Đang xử lý…' : 'Duyệt chi'}
                          </button>
                        )}
                        {p.status === 'approved' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResolve(p, 'paid')}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                          >
                            <Banknote size={12} /> {isBusy ? 'Đang xử lý…' : 'Đã chuyển khoản'}
                          </button>
                        )}
                        {['pending', 'approved'].includes(p.status) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleResolve(p, 'rejected')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                          >
                            <XCircle size={12} /> Từ chối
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
          <span>Hiển thị {payouts.length} / {pagination.total} yêu cầu</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40"
            >
              ← Trước
            </button>
            <span className="font-bold">Trang {pagination.page} / {pagination.totalPages}</span>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40"
            >
              Sau →
            </button>
          </div>
        </div>
      )}

      {detailPayout && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl space-y-4 text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-extrabold text-slate-900">Chi tiết đối soát rút tiền</h2>
                <p className="text-slate-500">{detailPayout.sellerName}</p>
              </div>
              <button type="button" aria-label="Đóng" onClick={() => setDetailPayout(null)} className="p-1 text-slate-500 hover:text-slate-800">
                <X size={18} />
              </button>
            </div>
            <dl className="space-y-2">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Số tiền yêu cầu</dt>
                <dd className="font-extrabold text-emerald-700 tabular-nums">{fmtUSD(detailPayout.amountUSD)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Trạng thái</dt>
                <dd className="font-bold">{PAYOUT_STATUS_META[detailPayout.status]?.label || detailPayout.status}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Ngân hàng</dt>
                <dd className="font-semibold">{detailPayout.bankName}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Số tài khoản đầy đủ</dt>
                <dd className="font-mono font-bold">{detailPayout.accountNo}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Chủ tài khoản</dt>
                <dd className="font-semibold uppercase">{detailPayout.accountHolder}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Ngày tạo</dt>
                <dd>{new Date(detailPayout.createdAt).toLocaleString('vi-VN')}</dd>
              </div>
              {detailPayout.note && (
                <div>
                  <dt className="text-slate-500 mb-0.5">Ghi chú của xưởng</dt>
                  <dd className="rounded-lg bg-slate-50 p-2">{detailPayout.note}</dd>
                </div>
              )}
              {detailPayout.resolutionNote && (
                <div>
                  <dt className="text-slate-500 mb-0.5">Ghi chú quyết toán ({detailPayout.resolvedByName})</dt>
                  <dd className="rounded-lg bg-slate-50 p-2">{detailPayout.resolutionNote}</dd>
                </div>
              )}
            </dl>
            <p className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-900">
              Lưu ý đồ án: Chuyển khoản ngân hàng được mô phỏng trên sổ đối soát nội bộ, không thực hiện trích nợ tài khoản thật.
            </p>
            <div className="flex justify-end">
              <button type="button" onClick={() => setDetailPayout(null)} className="rounded-xl bg-slate-100 px-4 py-2 font-semibold">
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
