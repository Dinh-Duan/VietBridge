import React, { useCallback, useEffect, useState } from 'react';
import { FileDown, Package, RefreshCw, RotateCcw, Search, Wallet } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import OperatorReturnsPanel from '../ops/OperatorReturnsPanel.jsx';
import AdminPayoutsPanel from './AdminPayoutsPanel.jsx';

const STATUS_LABELS = {
  pending_payment: 'Chờ thanh toán',
  paid: 'Đã thanh toán',
  processing: 'Đang xử lý',
  packed: 'Đã đóng gói',
  customs_clearance: 'Đang thông quan',
  cleared: 'Đã thông quan',
  in_transit: 'Đang vận chuyển',
  delivered: 'Đã giao',
  cancelled: 'Đã hủy'
};

export default function AdminOperationsPanel() {
  const showToast = useNotice();
  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [countries, setCountries] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/api/pricing/countries')
      .then((d) => setCountries(d.countries || []))
      .catch(() => {});
  }, []);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (countryFilter !== 'all') qs.set('country', countryFilter);
      if (search.trim()) qs.set('search', search.trim());
      const d = await apiRequest(`/api/orders?${qs.toString()}`);
      setOrders(d.orders || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [countryFilter, search, showToast, statusFilter]);

  useEffect(() => {
    if (tab === 'orders') loadOrders();
  }, [loadOrders, tab]);

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Đơn hàng, Đổi trả & Đối soát</h1>
          <p className="text-xs text-slate-500 mt-1">Giám sát đơn xuất khẩu, xử lý khiếu nại hoàn tiền và phê duyệt yêu cầu rút tiền của xưởng.</p>
        </div>
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 text-xs font-bold">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'orders' ? 'bg-indigo-700 text-white' : 'text-slate-600'}`}
          >
            <Package size={14} /> Đơn hàng toàn sàn
          </button>
          <button
            type="button"
            onClick={() => setTab('returns')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'returns' ? 'bg-indigo-700 text-white' : 'text-slate-600'}`}
          >
            <RotateCcw size={14} /> Đổi trả & Hoàn tiền
          </button>
          <button
            type="button"
            onClick={() => setTab('payouts')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'payouts' ? 'bg-indigo-700 text-white' : 'text-slate-600'}`}
          >
            <Wallet size={14} /> Đối soát & Rút tiền
          </button>
        </div>
      </header>

      {tab === 'returns' ? (
        <div className="-m-4 sm:-m-6"><OperatorReturnsPanel /></div>
      ) : tab === 'payouts' ? (
        <AdminPayoutsPanel />
      ) : (
        <div className="space-y-4">
          <div className="card-glass p-4 flex flex-wrap items-center gap-2 text-xs">
            <form onSubmit={(e) => { e.preventDefault(); setSearch(searchInput); }} className="flex items-center rounded-xl border border-slate-300 bg-white px-2.5 flex-1 min-w-52">
              <Search size={14} className="text-slate-400" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm mã đơn, tên hoặc email khách…"
                className="w-full px-2 py-1.5 outline-none"
              />
            </form>
            <select aria-label="Lọc theo quốc gia" value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-1.5 font-bold bg-white">
              <option value="all">Tất cả quốc gia</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name.vi}</option>)}
            </select>
            <select aria-label="Lọc theo trạng thái" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-1.5 font-bold bg-white">
              <option value="all">Tất cả trạng thái</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button type="button" onClick={loadOrders} className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50" aria-label="Tải lại">
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="card-glass overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                <tr>
                  <th className="p-3">Mã đơn / Ngày</th>
                  <th className="p-3">Khách hàng</th>
                  <th className="p-3">Tuyến / Hãng</th>
                  <th className="p-3">Tổng tiền</th>
                  <th className="p-3">Trạng thái</th>
                  <th className="p-3">Chứng từ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">Đang tải danh sách đơn…</td></tr>
                ) : orders.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">Không tìm thấy đơn phù hợp.</td></tr>
                ) : (
                  orders.map((o) => {
                    const docNum = o.documentNumber || `INV-${String(o.orderNumber || '').replace(/^VB-/, '')}`;
                    return (
                      <tr key={o._id} className="hover:bg-slate-50">
                        <td className="p-3 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-900">{o.orderNumber}</div>
                          <div className="text-[11px] text-slate-400">{new Date(o.createdAt).toLocaleDateString('vi-VN')}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-900">{o.buyerName}</div>
                          <div className="text-[11px] text-slate-500">{o.buyerEmail}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div>VN → <strong>{o.destinationCountry}</strong> ({o.incoterms})</div>
                          <div className="text-[11px] text-slate-500">{o.carrierName}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap font-bold text-brand-700">
                          ${Number(o.totalUSD || 0).toFixed(2)}
                          <div className="text-[11px] font-normal text-slate-500">{Number(o.totalLocal || 0).toLocaleString()} {o.currency}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full font-bold ${
                            o.status === 'cancelled' ? 'bg-rose-100 text-rose-800'
                              : o.status === 'delivered' ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-indigo-50 text-indigo-800'
                          }`}>
                            {STATUS_LABELS[o.status] || o.status}
                          </span>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <a href={`/api/documents/${docNum}/pdf`} className="inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline">
                            <FileDown size={13} /> PDF
                          </a>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
