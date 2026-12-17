import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileDown, ShieldCheck, RefreshCw } from 'lucide-react';
import { useNotice } from '../../context/NoticeContext.jsx';
import { apiRequest } from '../../utils/api.js';

const STATUSES = ['paid', 'processing', 'packed', 'customs_clearance', 'cleared', 'in_transit', 'delivered', 'cancelled'];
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

export default function OperatorPortalPage({ customsOnly = false }) {
  const showToast = useNotice();
  const [orders, setOrders] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const query = new URLSearchParams({ status: statusFilter, limit: '50' });
      if (customsOnly) query.set('queue', 'customs');
      const d = await apiRequest(`/api/orders?${query}`);
      setOrders(d.orders || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [customsOnly, statusFilter, showToast]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleStatusChange = async (order, nextStatus) => {
    try {
      await apiRequest(`/api/orders/${order._id}/status`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          customsHours: nextStatus === 'cleared' ? Math.max(8, order.customsHours || 14) : order.customsHours
        }
      });
      showToast(`Đã cập nhật đơn ${order.orderNumber}: ${STATUS_LABELS[nextStatus]}`);
      loadOrders();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          {customsOnly ? 'Hàng chờ và đã thông quan' : 'Đơn xuất khẩu'}
        </h1>
        <div className="flex items-center gap-2">
          <select
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold bg-white"
          >
            <option value="all">Tất cả trạng thái</option>
            {(customsOnly ? CUSTOMS_STATUSES : STATUSES).map((s) => (
              <option key={s} value={s}>{STATUS_LABELS[s]}</option>
            ))}
          </select>
          <button onClick={loadOrders} aria-label="Tải lại danh sách" className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50">
            <RefreshCw className="w-4 h-4 text-slate-600" />
          </button>
        </div>
      </header>

      <div className="card-glass overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
            <tr>
              <th className="p-3">Đơn hàng / người mua</th>
              <th className="p-3">Tuyến / hãng vận chuyển</th>
              <th className="p-3">Cân thực / quy đổi / tính cước</th>
              <th className="p-3">Thông quan / vận chuyển</th>
              <th className="p-3">Trạng thái</th>
              <th className="p-3">Chứng từ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="p-8 text-center text-slate-500">Đang tải đơn xuất khẩu…</td></tr>
            ) : orders.length === 0 ? (
              <tr><td colSpan={6} className="p-8 text-center text-slate-500">Chưa có đơn ở trạng thái đã chọn.</td></tr>
            ) : (
              orders.map((o) => {
                const docNum = o.documentNumber || `INV-${o.orderNumber.replace(/^VB-/, '')}`;
                return (
                  <tr key={o._id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-mono font-bold text-slate-900">{o.orderNumber}</div>
                      <div className="text-slate-500">{o.buyerName}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-bold text-slate-900">VN → {o.destinationCountry} ({o.incoterms})</div>
                      <div className="text-slate-500">{o.carrierName}</div>
                    </td>
                    <td className="p-3 font-mono text-slate-600">
                      {o.actualWeightKg} / {o.volumetricWeightKg} / <strong>{o.chargeableWeightKg}kg</strong>
                    </td>
                    <td className="p-3 text-slate-700">
                      Customs: <strong>{o.customsHours}h</strong><br />
                      Transit: <strong>{(o.transitHours / 24).toFixed(1)}d</strong>
                    </td>
                    <td className="p-3">
                      <select
                        aria-label={`Trạng thái đơn ${o.orderNumber}`}
                        value={o.status}
                        onChange={(e) => handleStatusChange(o, e.target.value)}
                        className="border border-slate-300 rounded-lg px-2 py-1 text-xs font-bold bg-white"
                      >
                        {!STATUSES.includes(o.status) && <option value={o.status}>{STATUS_LABELS[o.status] || o.status}</option>}
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>{STATUS_LABELS[s]}</option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3 space-x-2">
                      <a
                        href={`/api/documents/${docNum}/pdf`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700"
                      >
                        <FileDown className="w-3.5 h-3.5" /> PDF
                      </a>
                      <Link
                        to={`/operator/verify/${docNum}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-brand-300 text-brand-700 font-semibold hover:bg-brand-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" /> Xác minh
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
