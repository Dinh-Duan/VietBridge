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

const ADMIN_ORDERS_PAGE_SIZE = 15;

export default function AdminOperationsPanel() {
  const showToast = useNotice();
  const [tab, setTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [countries, setCountries] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const [page, setPage] = useState(1);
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
    if (tab === 'orders') {
      setPage(1);
      loadOrders();
    }
  }, [loadOrders, tab]);

  const totalPages = Math.max(1, Math.ceil(orders.length / ADMIN_ORDERS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = orders.slice((safePage - 1) * ADMIN_ORDERS_PAGE_SIZE, safePage * ADMIN_ORDERS_PAGE_SIZE);

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Đơn hàng, Đổi trả & Đối soát</h1>
          <p className="text-xs text-slate-500 mt-1">Giám sát đơn xuất khẩu, xử lý khiếu nại hoàn tiền và phê duyệt yêu cầu rút tiền của xưởng.</p>
        </div>
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'orders' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <Package size={14} /> Đơn hàng toàn sàn
          </button>
          <button
            type="button"
            onClick={() => setTab('returns')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'returns' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <RotateCcw size={14} /> Đổi trả & Hoàn tiền
          </button>
          <button
            type="button"
            onClick={() => setTab('payouts')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'payouts' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <Wallet size={14} /> Đối soát & Rút tiền
          </button>
        </div>
      </header>

      {tab === 'returns' ? (
        <OperatorReturnsPanel embedded />
      ) : tab === 'payouts' ? (
        <AdminPayoutsPanel />
      ) : (
        <div className="space-y-4">
          <div className="card-glass p-4 flex flex-wrap items-center gap-2 text-xs">
            <form onSubmit={(e) => { e.preventDefault(); setSearch(searchInput); }} className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5 flex-1 min-w-52">
              <Search size={14} className="text-slate-400" />
              <input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm mã đơn, tên hoặc email khách…"
                className="w-full px-2 py-1.5 outline-none"
              />
            </form>
            <select aria-label="Lọc theo quốc gia" value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-1.5 font-medium bg-white">
              <option value="all">Tất cả quốc gia</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name.vi}</option>)}
            </select>
            <select aria-label="Lọc theo trạng thái" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="border border-slate-300 rounded-lg px-3 py-1.5 font-medium bg-white">
              <option value="all">Tất cả trạng thái</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button type="button" onClick={loadOrders} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50" aria-label="Tải lại">
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="card-glass overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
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
                  pagedOrders.map((o) => {
                    const docNum = o.documentNumber || `INV-${String(o.orderNumber || '').replace(/^VB-/, '')}`;
                    const decimals = ['VND', 'JPY', 'KRW'].includes(o.currency) ? 0 : 2;
                    const localFormatted = Number(o.totalLocal || 0).toLocaleString('en-US', {
                      minimumFractionDigits: decimals,
                      maximumFractionDigits: decimals
                    });
                    const badgeCls = STATUS_BADGE_CLASSES[o.status] || 'bg-slate-100 text-slate-700';
                    return (
                      <tr key={o._id} className="hover:bg-slate-50">
                        <td className="p-3 whitespace-nowrap">
                          <div className="font-mono font-semibold text-slate-900">{o.orderNumber}</div>
                          <div className="text-xs text-slate-500 tabular-nums">{new Date(o.createdAt).toLocaleDateString('vi-VN')}</div>
                        </td>
                        <td className="p-3">
                          <div className="font-medium text-slate-900">{o.buyerName}</div>
                          <div className="text-xs text-slate-500">{o.buyerEmail}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div>VN → <strong>{o.destinationCountry}</strong> ({o.incoterms})</div>
                          <div className="text-xs text-slate-500">{o.carrierName}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap font-semibold text-[#1d4d3a] tabular-nums">
                          ${Number(o.totalUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          <div className="text-xs font-normal text-slate-500">{localFormatted} {o.currency}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span className={`px-2.5 py-0.5 rounded-full font-medium ${badgeCls}`}>
                            {STATUS_LABELS[o.status] || o.status}
                          </span>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <a href={`/api/documents/${docNum}/pdf`} className="inline-flex items-center gap-1 font-medium text-[#1d4d3a] hover:underline">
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

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600 px-1">
              <span className="tabular-nums">
                Hiển thị {(safePage - 1) * ADMIN_ORDERS_PAGE_SIZE + 1}–{Math.min(safePage * ADMIN_ORDERS_PAGE_SIZE, orders.length)} / {orders.length} đơn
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
        </div>
      )}
    </div>
  );
}
