import React, { useEffect, useState } from 'react';
import { FileDown, Package, RefreshCw, RotateCcw, Search, Wallet } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import OperatorReturnsPanel from '../ops/OperatorReturnsPanel.jsx';
import OrderQueuePagination from '../ops/OrderQueuePagination.jsx';
import useOrderQueue from '../ops/useOrderQueue.js';
import AdminPayoutsPanel from './AdminPayoutsPanel.jsx';

const STATUS_LABELS = {
  pending_payment: { vi: 'Chờ thanh toán', en: 'Pending payment' },
  paid: { vi: 'Đã thanh toán', en: 'Paid' },
  processing: { vi: 'Đang xử lý', en: 'Processing' },
  packed: { vi: 'Đã đóng gói', en: 'Packed' },
  customs_clearance: { vi: 'Đang thông quan', en: 'Customs clearance' },
  lost: {vi:'Thất lạc',en:'Lost'},
  cancel_requested: {vi:'Chờ duyệt hủy',en:'Cancellation requested'},
  cleared: { vi: 'Đã thông quan', en: 'Customs cleared' },
  in_transit: { vi: 'Đang vận chuyển', en: 'In transit' },
  delivered: { vi: 'Đã giao', en: 'Delivered' },
  cancelled: { vi: 'Đã hủy', en: 'Cancelled' }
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

export default function AdminOperationsPanel() {
  const { vi, locale, t } = usePortalLang();
  const [tab, setTab] = useState('orders');
  const [countries, setCountries] = useState([]);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [countryFilter, setCountryFilter] = useState('all');
  const { orders, pagination, loading, error, setPage, reload } = useOrderQueue({
    status: statusFilter, country: countryFilter, search, enabled: tab === 'orders'
  });

  useEffect(() => {
    apiRequest('/api/pricing/countries')
      .then((d) => setCountries(d.countries || []))
      .catch(() => {});
  }, []);

  const statusLabel = (status) => {
    const entry = STATUS_LABELS[status];
    return entry ? (vi ? entry.vi : entry.en) : status;
  };

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            {t('Đơn hàng, Đổi trả & Đối soát', 'Orders, Returns & Payouts')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t(
              'Giám sát đơn xuất khẩu, xử lý khiếu nại hoàn tiền và phê duyệt yêu cầu rút tiền của xưởng.',
              'Monitor export orders, resolve refund claims, and approve workshop payout requests.'
            )}
          </p>
        </div>
        <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => { setPage(1); setTab('orders'); }}
            aria-pressed={tab === 'orders'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'orders' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <Package size={14} /> {t('Đơn hàng toàn sàn', 'All Platform Orders')}
          </button>
          <button
            type="button"
            onClick={() => setTab('returns')}
            aria-pressed={tab === 'returns'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'returns' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <RotateCcw size={14} /> {t('Đổi trả & Hoàn tiền', 'Returns & Refunds')}
          </button>
          <button
            type="button"
            onClick={() => setTab('payouts')}
            aria-pressed={tab === 'payouts'}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${tab === 'payouts' ? 'bg-[#1d4d3a] text-white font-semibold' : 'text-slate-600 hover:bg-slate-50'}`}
          >
            <Wallet size={14} /> {t('Đối soát & Rút tiền', 'Payouts & Settlement')}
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
            <form onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(searchInput.trim()); }} className="flex items-center rounded-lg border border-slate-300 bg-white px-2.5 flex-1 min-w-48">
              <Search size={14} className="text-slate-400" />
              <input
                value={searchInput}
                aria-label={t('Tìm mã đơn, tên hoặc email khách hàng', 'Search order number, customer name, or email')}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={t('Tìm mã đơn, tên hoặc email khách…', 'Search order #, customer name, or email…')}
                className="w-full px-2 py-1.5 outline-none"
              />
            </form>
            <select aria-label={t('Lọc theo quốc gia', 'Filter by country')} value={countryFilter} onChange={(e) => { setPage(1); setCountryFilter(e.target.value); }} className="border border-slate-300 rounded-lg px-3 py-1.5 font-medium bg-white">
              <option value="all">{t('Tất cả quốc gia', 'All countries')}</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {vi ? (c.name?.vi || c.name?.en) : (c.name?.en || c.name?.vi)}
                </option>
              ))}
            </select>
            <select aria-label={t('Lọc theo trạng thái', 'Filter by status')} value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }} className="border border-slate-300 rounded-lg px-3 py-1.5 font-medium bg-white">
              <option value="all">{t('Tất cả trạng thái', 'All statuses')}</option>
              {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{vi ? v.vi : v.en}</option>)}
            </select>
            <button type="button" onClick={reload} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50" aria-label={t('Tải lại', 'Reload')}>
              <RefreshCw size={14} />
            </button>
          </div>

          <div className="card-glass overflow-x-auto">
            <table role="table" aria-busy={loading} className="portal-responsive-table w-full lg:min-w-[740px] text-left text-xs">
              <thead className="sr-only border-b border-slate-200 bg-slate-50 font-medium text-slate-600 lg:not-sr-only">
                <tr>
                  <th className="p-3">{t('Mã đơn / Ngày', 'Order # / Date')}</th>
                  <th className="p-3">{t('Khách hàng', 'Customer')}</th>
                  <th className="p-3">{t('Tuyến / Hãng', 'Route / Carrier')}</th>
                  <th className="p-3">{t('Tổng tiền', 'Total')}</th>
                  <th className="p-3">{t('Trạng thái', 'Status')}</th>
                  <th className="p-3">{t('Chứng từ', 'Documents')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">{t('Đang tải danh sách đơn…', 'Loading orders…')}</td></tr>
                ) : error ? (
                  <tr><td colSpan={6} className="p-6 text-center"><span role="alert">{error}</span>{' '}<button type="button" onClick={reload} className="font-semibold underline">{t('Thử lại', 'Retry')}</button></td></tr>
                ) : orders.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">{t('Không tìm thấy đơn phù hợp.', 'No matching orders found.')}</td></tr>
                ) : (
                  orders.map((o) => {
                    const docNum = o.documentNumber || `INV-${String(o.orderNumber || '').replace(/^VB-/, '')}`;
                    const decimals = ['VND', 'JPY', 'KRW'].includes(o.currency) ? 0 : 2;
                    const localFormatted = Number(o.totalLocal || 0).toLocaleString('en-US', {
                      minimumFractionDigits: decimals,
                      maximumFractionDigits: decimals
                    });
                    const displayStatus = o.cancellationMode === 'pending' ? 'cancel_requested' : o.status;
                    const badgeCls = STATUS_BADGE_CLASSES[displayStatus] || 'bg-slate-100 text-slate-700';
                    return (
                      <tr key={o._id} role="row" className="portal-record hover:bg-slate-50">
                        <td role="cell" className="portal-record-primary p-3">
                          <div className="font-mono font-semibold text-slate-900">{o.orderNumber}</div>
                          <div className="text-xs text-slate-500 tabular-nums">{new Date(o.createdAt).toLocaleDateString(locale)}</div>
                        </td>
                        <td role="cell" className="p-3">
                          <span className="portal-record-label">{t('Khách hàng', 'Customer')}</span>
                          <div className="font-medium text-slate-900">{o.buyerName}</div>
                          <div className="text-xs text-slate-500">{o.buyerEmail}</div>
                        </td>
                        <td role="cell" className="p-3 lg:whitespace-nowrap">
                          <span className="portal-record-label">{t('Tuyến / Hãng vận chuyển', 'Route / Carrier')}</span>
                          <div>VN → <strong>{o.destinationCountry}</strong> ({o.incoterms})</div>
                          <div className="text-xs text-slate-500">{o.carrierName}</div>
                        </td>
                        <td role="cell" className="p-3 font-semibold text-[#1d4d3a] tabular-nums lg:whitespace-nowrap">
                          <span className="portal-record-label">{t('Tổng đơn', 'Order total')}</span>
                          {Number(o.refundedUSD || 0) > 0 ? (
                            <div className="space-y-0.5">
                              <div>{t('Đã thu', 'Collected')} ${Number(o.totalUSD || 0).toFixed(2)}</div>
                              <div className="text-[11px] font-medium text-rose-700">
                                {t('Đã hoàn', 'Refunded')} ${Number(o.refundedUSD).toFixed(2)} · {t('Còn', 'Net')} ${Number(o.netUSD ?? Math.max(0, o.totalUSD - o.refundedUSD)).toFixed(2)}
                              </div>
                            </div>
                          ) : (
                            <>
                              ${Number(o.totalUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              <div className="text-xs font-normal text-slate-500">{localFormatted} {o.currency}</div>
                            </>
                          )}
                        </td>
                        <td role="cell" className="portal-record-status p-3 lg:whitespace-nowrap">
                          <span className={`px-2.5 py-0.5 rounded-full font-medium ${badgeCls}`}>
                            {statusLabel(displayStatus)}
                          </span>
                        </td>
                        <td role="cell" className="portal-record-actions p-3">
                          {o.status === 'cancelled' || ['pending','failed'].includes(o.postCheckout?.documentStatus) ? '—' :
                          <a href={`/api/documents/${docNum}/pdf`} className="inline-flex items-center gap-1 font-medium text-[#1d4d3a] hover:underline">
                            <FileDown size={13} /> PDF
                          </a>}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <OrderQueuePagination pagination={pagination} loading={loading || Boolean(error)} setPage={setPage} />
        </div>
      )}
    </div>
  );
}
