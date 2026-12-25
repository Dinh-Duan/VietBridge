import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';

const REASON_LABELS = {
  damaged_in_transit: 'Hư hỏng khi vận chuyển',
  wrong_item: 'Giao sai sản phẩm',
  not_as_described: 'Không đúng mô tả',
  missing_parts: 'Thiếu phụ kiện/món',
  customs_issue: 'Vấn đề hải quan'
};

export default function OperatorReturnsPanel() {
  const showToast = useNotice();
  const [claims, setClaims] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiRequest(`/api/returns?status=${filter}`);
      setClaims(d.returns || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filter, showToast]);

  useEffect(() => { load(); }, [load]);

  const resolve = async (claim, status) => {
    try {
      await apiRequest(`/api/returns/${claim._id}`, {
        method: 'PATCH',
        body: { status, resolutionNote: (notes[claim._id] || '').trim() || `Đã cập nhật sang ${status}` }
      });
      showToast(`Đã xử lý yêu cầu đổi trả đơn ${claim.orderNumber}: ${status}`);
      load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl flex items-center gap-2">
          <RotateCcw className="text-cyan-700" /> Đổi trả & Hoàn tiền
        </h1>
        <div className="flex items-center gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="border rounded-xl px-3 py-2 text-xs font-bold bg-white">
            <option value="all">Tất cả</option>
            <option value="pending">Chờ duyệt</option>
            <option value="approved">Đã duyệt</option>
            <option value="refunded">Đã hoàn tiền</option>
            <option value="rejected">Từ chối</option>
          </select>
          <button type="button" onClick={load} className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50">
            <RefreshCw size={16} />
          </button>
        </div>
      </header>

      <div className="space-y-3">
        {loading ? (
          <div className="card-glass p-6 text-sm text-slate-500">Đang tải danh sách khiếu nại…</div>
        ) : claims.length === 0 ? (
          <div className="card-glass p-8 text-center text-sm text-slate-500">Chưa có yêu cầu đổi trả nào.</div>
        ) : (
          claims.map((c) => (
            <article key={c._id} className="card-glass p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-sm font-extrabold text-slate-900">{c.orderNumber}</span>
                  <span className="ml-2 text-slate-600">{REASON_LABELS[c.reason] || c.reason}</span>
                </div>
                <span className={`px-2.5 py-0.5 rounded-full font-bold uppercase ${
                  c.status === 'approved' || c.status === 'refunded' ? 'bg-emerald-100 text-emerald-800'
                    : c.status === 'rejected' ? 'bg-rose-100 text-rose-800'
                      : 'bg-amber-100 text-amber-800'
                }`}>
                  {c.status}
                </span>
              </div>
              <p className="text-slate-700">{c.description}</p>
              <div className="font-bold text-brand-800">Số tiền yêu cầu hoàn: ${Number(c.requestedRefundUSD || 0).toFixed(2)}</div>
              {c.resolutionNote && <p className="rounded-lg bg-slate-50 p-2.5 text-slate-600">Ghi chú xử lý ({c.resolvedByName}): {c.resolutionNote}</p>}
              {['pending', 'approved'].includes(c.status) && (
                <div className="flex flex-wrap gap-2 pt-2 border-t">
                  <input
                    value={notes[c._id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [c._id]: e.target.value }))}
                    placeholder="Ghi chú quyết định xử lý…"
                    className="flex-1 min-w-48 border rounded-lg px-2.5 py-1.5"
                  />
                  {c.status === 'pending' && (
                    <button type="button" onClick={() => resolve(c, 'approved')} className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold">Duyệt hoàn</button>
                  )}
                  <button type="button" onClick={() => resolve(c, 'refunded')} className="px-3 py-1.5 rounded-lg bg-sky-600 text-white font-bold">Đánh dấu đã hoàn</button>
                  <button type="button" onClick={() => resolve(c, 'rejected')} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold">Từ chối</button>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
