import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown, RefreshCw, Search, ShieldCheck, SlidersHorizontal, X, Ban } from 'lucide-react';
import { useNotice } from '../../context/NoticeContext.jsx';
import { apiRequest } from '../../utils/api.js';

const STATUSES = ['paid', 'processing', 'packed', 'customs_clearance', 'cleared', 'in_transit', 'delivered', 'cancelled'];
const POST_PACKED_STATUSES = ['packed', 'customs_clearance', 'cleared', 'in_transit', 'delivered'];
const CUSTOMS_STATUSES = ['customs_clearance', 'cleared'];
const STATUS_LABELS = {
  paid: 'Đã thanh toán',
  processing: 'Đang xử lý',
  packed: 'Đã đóng gói',
  customs_clearance: 'Đang thông quan',
  cleared: 'Đã thông quan',
  in_transit: 'Đang vận chuyển',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy',
  pending_payment: 'Chờ thanh toán'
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
  cancelled: 'bg-rose-50 text-rose-800 border border-rose-200'
};

const OPS_PAGE_SIZE = 15;

export default function OperatorPortalPage({ customsOnly = false }) {
  const showToast = useNotice();
  const [orders, setOrders] = useState([]);
  const [countries, setCountries] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [activeOrder, setActiveOrder] = useState(null);
  const [detailForm, setDetailForm] = useState({ status: 'packed', location: '', note: '', customsHours: '', transitHours: '' });

  useEffect(() => {
    apiRequest('/api/pricing/countries')
      .then((d) => setCountries(d.countries || []))
      .catch(() => {});
  }, []);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ status: statusFilter, limit: '60' });
      if (customsOnly) query.set('queue', 'customs');
      if (countryFilter !== 'all') query.set('country', countryFilter);
      if (appliedSearch.trim()) query.set('search', appliedSearch.trim());
      const d = await apiRequest(`/api/orders?${query}`);
      setOrders(d.orders || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [customsOnly, statusFilter, countryFilter, appliedSearch, showToast]);

  useEffect(() => {
    setPage(1);
    loadOrders();
  }, [loadOrders]);

  const openDetailModal = (order) => {
    setActiveOrder(order);
    setDetailForm({
      status: order.status,
      location: order.timeline?.[order.timeline.length - 1]?.location || 'VietBridge Export Hub (HCMC)',
      note: '',
      customsHours: String(order.customsHours ?? ''),
      transitHours: String(order.transitHours ?? '')
    });
  };

  const handleDetailSubmit = async (e) => {
    e.preventDefault();
    if (!activeOrder) return;
    try {
      await apiRequest(`/api/orders/${activeOrder._id}/status`, {
        method: 'PATCH',
        body: {
          status: detailForm.status,
          location: detailForm.location.trim() || undefined,
          note: detailForm.note.trim() || undefined,
          customsHours: detailForm.customsHours === '' ? undefined : Number(detailForm.customsHours),
          transitHours: detailForm.transitHours === '' ? undefined : Number(detailForm.transitHours)
        }
      });
      showToast(`Đã cập nhật mốc vận chuyển đơn ${activeOrder.orderNumber}`);
      setActiveOrder(null);
      loadOrders();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleCancelOrder = async (order) => {
    const reason = window.prompt(`Nhập lý do hủy đơn ${order.orderNumber} (tồn kho sẽ được hoàn lại):`, 'Kiểm tra vận hành yêu cầu hủy');
    if (reason === null) return;
    try {
      await apiRequest(`/api/orders/${order._id}/cancel`, {
        method: 'POST',
        body: { reason }
      });
      showToast(`Đã hủy đơn ${order.orderNumber} và hoàn tồn kho.`);
      loadOrders();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            {customsOnly ? 'Hàng chờ và đã thông quan' : 'Đơn xuất khẩu'}
          </h1>
          {!loading && (
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums">{orders.length} đơn phù hợp bộ lọc</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={(e) => { e.preventDefault(); setAppliedSearch(searchInput); }} className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5">
            <Search className="w-4 h-4 text-slate-400" />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm mã đơn / khách…"
              className="px-2 py-1.5 text-xs outline-none w-44"
            />
          </form>
          <select
            aria-label="Lọc theo quốc gia"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium bg-white"
          >
            <option value="all">Tất cả quốc gia</option>
            {countries.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name.vi}</option>)}
          </select>
          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium bg-white"
          >
            <option value="all">Tất cả trạng thái</option>
            {(customsOnly ? CUSTOMS_STATUSES : STATUSES).map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
          <button type="button" onClick={loadOrders} aria-label="Tải lại danh sách" className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <RefreshCw className="w-4 h-4 text-slate-600" />
          </button>
        </div>
      </header>

      {(() => {
        const totalPages = Math.max(1, Math.ceil(orders.length / OPS_PAGE_SIZE));
        const safePage = Math.min(page, totalPages);
        const pagedOrders = orders.slice((safePage - 1) * OPS_PAGE_SIZE, safePage * OPS_PAGE_SIZE);
        return (
          <>
      <div className="card-glass overflow-x-auto">
        <table className="w-full min-w-[820px] text-left text-xs">
          <thead className="border-b border-slate-200 font-medium">
            <tr>
              <th className="p-3">Đơn hàng / Người mua</th>
              <th className="p-3">Tuyến / Hãng vận chuyển</th>
              <th className="p-3">Cân thực / Quy đổi / Tính cước</th>
              <th className="p-3">Thông quan / Vận chuyển</th>
              <th className="p-3">Trạng thái</th>
              <th className="p-3">Thao tác & Chứng từ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="p-8 text-center text-slate-500">Đang tải đơn xuất khẩu…</td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-slate-500">Chưa có đơn phù hợp bộ lọc.</td></tr>
            ) : (
              pagedOrders.map((o) => {
                const docNum = o.documentNumber || `INV-${o.orderNumber.replace(/^VB-/, '')}`;
                const isTerminal = ['delivered', 'cancelled'].includes(o.status);
                const canCancel = !isTerminal;
                const wp = o.workshopProgress;
                const badgeCls = STATUS_BADGE_CLASSES[o.status] || 'bg-slate-100 text-slate-700';
                return (
                  <tr key={o._id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-mono font-semibold text-slate-900">{o.orderNumber}</div>
                      <div className="text-slate-500">{o.buyerName}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-medium text-slate-900">VN → {o.destinationCountry} ({o.incoterms})</div>
                      <div className="text-slate-500">{o.carrierName}</div>
                    </td>
                    <td className="p-3 font-mono text-slate-600 tabular-nums">
                      {o.actualWeightKg} / {o.volumetricWeightKg} / <strong className="text-slate-900">{o.chargeableWeightKg}kg</strong>
                    </td>
                    <td className="p-3 text-slate-700 tabular-nums">
                      Thông quan: <strong>{o.customsHours}h</strong><br />
                      Vận chuyển: <strong>{(o.transitHours / 24).toFixed(1)} ngày</strong>
                    </td>
                    <td className="p-3">
                      <div className="space-y-1">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap ${badgeCls}`}>
                          {STATUS_LABELS[o.status] || o.status}
                        </span>
                        {wp && wp.totalWorkshops > 1 && ['paid', 'processing', 'packed'].includes(o.status) && (
                          <div className={`text-xs font-medium ${wp.allReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {wp.readyCount}/{wp.totalWorkshops} xưởng đã đóng gói
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="p-3 space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={isTerminal}
                        title={isTerminal ? 'Đơn ở trạng thái cuối không thể cập nhật thêm' : 'Cập nhật mốc vận chuyển'}
                        onClick={() => openDetailModal(o)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 font-medium hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" /> Cập nhật
                      </button>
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
                        <ShieldCheck className="w-3.5 h-3.5" /> Xác minh
                      </Link>
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => handleCancelOrder(o)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-medium hover:bg-rose-50"
                        >
                          <Ban className="w-3.5 h-3.5" /> Hủy
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-slate-600 px-1">
          <span className="tabular-nums">
            Hiển thị {(safePage - 1) * OPS_PAGE_SIZE + 1}–{Math.min(safePage * OPS_PAGE_SIZE, orders.length)} / {orders.length} đơn
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-medium disabled:opacity-40"
            >
              Trước
            </button>
            <span className="font-medium tabular-nums">Trang {safePage} / {totalPages}</span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-medium disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </div>
      )}
          </>
        );
      })()}

      {activeOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleDetailSubmit} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl space-y-4 text-sm">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-slate-900">Cập nhật hành trình đơn</h2>
                <p className="font-mono text-xs text-slate-500">{activeOrder.orderNumber} · {activeOrder.buyerName}</p>
              </div>
              <button type="button" onClick={() => setActiveOrder(null)} className="p-1 text-slate-500 hover:text-slate-800">
                <X size={18} />
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">Trạng thái mới</label>
                {activeOrder.workshopProgress?.totalWorkshops > 1 &&
                  ['paid', 'processing'].includes(activeOrder.status) &&
                  !activeOrder.workshopProgress.allReady && (
                    <p className="mb-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                      Đơn gồm <strong>{activeOrder.workshopProgress.totalWorkshops} xưởng</strong> (mới{' '}
                      <strong>{activeOrder.workshopProgress.readyCount}/{activeOrder.workshopProgress.totalWorkshops}</strong> bàn giao).
                      Chỉ mở các mốc từ “Đã đóng gói” trở đi khi đủ tất cả xưởng xác nhận.
                    </p>
                  )}
                <select value={detailForm.status} onChange={(e) => setDetailForm({ ...detailForm, status: e.target.value })} className="w-full border rounded-xl px-3 py-2">
                  {STATUSES.map((s) => {
                    const blockedByWorkshops =
                      activeOrder.workshopProgress?.totalWorkshops > 1 &&
                      ['paid', 'processing'].includes(activeOrder.status) &&
                      !activeOrder.workshopProgress.allReady &&
                      POST_PACKED_STATUSES.includes(s);
                    return (
                      <option key={s} value={s} disabled={blockedByWorkshops}>
                        {STATUS_LABELS[s]}{blockedByWorkshops ? ' (chờ đủ xưởng bàn giao)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">Vị trí hiện tại</label>
                <input value={detailForm.location} onChange={(e) => setDetailForm({ ...detailForm, location: e.target.value })} placeholder="VD: Tan Son Nhat Customs / Narita Hub" className="w-full border rounded-xl px-3 py-2" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">Ghi chú vận hành</label>
                <input value={detailForm.note} onChange={(e) => setDetailForm({ ...detailForm, note: e.target.value })} placeholder="VD: Đã niêm phong kiện hàng và thông quan xuất khẩu" className="w-full border rounded-xl px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">Số giờ thông quan</label>
                <input type="number" step="0.5" min="0" value={detailForm.customsHours} onChange={(e) => setDetailForm({ ...detailForm, customsHours: e.target.value })} className="w-full border rounded-xl px-3 py-2" />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Số giờ vận chuyển {detailForm.transitHours !== '' && Number.isFinite(Number(detailForm.transitHours)) ? `(≈ ${(Number(detailForm.transitHours) / 24).toFixed(1)} ngày)` : ''}
                </label>
                <input type="number" step="0.5" min="0" value={detailForm.transitHours} onChange={(e) => setDetailForm({ ...detailForm, transitHours: e.target.value })} className="w-full border rounded-lg px-3 py-2" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t">
              <button type="button" onClick={() => setActiveOrder(null)} className="px-4 py-2 rounded-xl bg-slate-100 font-semibold">Đóng</button>
              <button type="submit" className="px-5 py-2 rounded-xl portal-primary">Lưu cập nhật</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
