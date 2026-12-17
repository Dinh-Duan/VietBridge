import React, { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FileDown, ShieldCheck, Package, MapPin, ChevronRight } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import { formatLocalAmount } from '../cartPricing.js';

const RouteMap = lazy(() => import('../components/RouteMap.jsx'));

const statuses = {
  pending_payment: ['Chờ thanh toán', 'Awaiting payment'],
  paid: ['Đã thanh toán', 'Paid'],
  processing: ['Đang xử lý', 'Processing'],
  packed: ['Đã đóng gói', 'Packed'],
  customs_clearance: ['Đang thông quan', 'In customs'],
  cleared: ['Đã thông quan', 'Cleared customs'],
  in_transit: ['Đang vận chuyển', 'In transit'],
  delivered: ['Đã giao', 'Delivered'],
  cancelled: ['Đã hủy', 'Cancelled']
};

export default function OrdersPage() {
  const { user, lang, countries, t } = useStorefront();
  const vi = lang === 'vi';
  const [params, setParams] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const userId = user?.id;
  const selectedOrder = orders.find((order) => order.orderNumber === params.get('order')) || orders[0];
  const statusLabel = (status) => statuses[status]?.[vi ? 0 : 1] || status;
  const date = (value) => new Date(value).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { dateStyle: 'medium' });
  const total = (order) => formatLocalAmount(order.totalLocal ?? order.totalUSD, order.currency, lang);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setOrders([]);
    apiRequest('/api/orders/mine', { signal: controller.signal })
      .then((data) => setOrders(data.orders || []))
      .catch((err) => { if (err.name !== 'AbortError') setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [userId, attempt]);

  if (!user) {
    return (
      <div className="shop-container py-14 text-center">
        <h1 className="shop-title mb-5 text-4xl">{t.nav.orders}</h1>
        <Link to={`/${lang}/auth`} state={{ from: `/${lang}/orders${params.size ? '?' + params.toString() : ''}` }} className="shop-button">
          {lang === 'vi' ? 'Đăng nhập để xem đơn hàng' : 'Sign in to view your export orders'}
        </Link>
      </div>
    );
  }

  const destCfg = selectedOrder
    ? countries.find((c) => c.code === selectedOrder.destinationCountry)
    : null;
  const docNumber = selectedOrder && (selectedOrder.documentNumber || `INV-${selectedOrder.orderNumber.replace(/^VB-/, '')}`);

  return (
    <div className="shop-container space-y-6 py-8 sm:py-12">
      <h1 className="shop-title text-4xl sm:text-5xl">{t.nav.orders}</h1>

      {loading ? (
        <p role="status" className="text-slate-600">{t.common.loading}</p>
      ) : error ? (
        <div className="shop-panel space-y-4 p-8 text-center" role="alert">
          <p>{vi ? 'Chưa tải được đơn hàng.' : 'Orders could not be loaded.'}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="shop-button">{vi ? 'Thử lại' : 'Retry'}</button>
        </div>
      ) : orders.length === 0 ? (
        <div className="shop-panel space-y-4 p-10 text-center">
          <p>{vi ? 'Bạn chưa có đơn hàng nào.' : 'You have no orders yet.'}</p>
          <Link to={`/${lang}/catalog`} className="shop-button">{t.nav.catalog}</Link>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-3">
            {orders.map((o) => (
                <button
                  type="button"
                  key={o._id}
                  aria-pressed={selectedOrder?._id === o._id}
                  onClick={() => setParams({ order: o.orderNumber }, { replace: true })}
                  className={`shop-panel block w-full p-4 text-left transition ${
                    selectedOrder?._id === o._id ? '!border-brand-700 ring-1 ring-brand-700' : 'hover:!border-brand-500'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-mono font-bold text-sm text-slate-900">{o.orderNumber}</span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase bg-emerald-100 text-emerald-800">
                      {statusLabel(o.status)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 flex items-center justify-between">
                    <span>
                      {date(o.createdAt)} · {o.destinationCountry}
                    </span>
                    <strong className="text-brand-700 text-sm">
                      {total(o)}
                    </strong>
                  </div>
                  <span className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand-800">{vi ? 'Xem chi tiết' : 'Order details'} <ChevronRight size={14} /></span>
                </button>
            ))}
          </div>

          {selectedOrder && (
            <section className="shop-panel space-y-5 p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <div className="text-xs text-slate-500">{vi ? 'Theo dõi đơn hàng' : 'Shipment tracking'}</div>
                  <div className="text-xl font-extrabold text-slate-900 font-mono">{selectedOrder.orderNumber}</div>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <div>Incoterms: <strong>{selectedOrder.incoterms}</strong></div>
                  <div>{vi ? 'Vận chuyển' : 'Carrier'}: <strong>{selectedOrder.carrierName}</strong></div>
                </div>
              </div>

              {destCfg && (
                <Suspense fallback={<p role="status" className="text-sm text-slate-600">{t.common.loading}</p>}>
                  <RouteMap
                    destinationName={destCfg.name[lang]}
                    destinationCoords={destCfg.coordinates}
                    hubName={destCfg.customsHubName}
                    carrier={selectedOrder.carrier}
                    height={230}
                  />
                </Suspense>
              )}

              <div>
                <h3 className="text-xs font-bold text-slate-700 uppercase mb-2 flex items-center gap-1.5">
                  <Package className="w-4 h-4 text-brand-600" /> {vi ? 'Sản phẩm trong đơn' : 'Order items'}
                </h3>
                <div className="divide-y divide-slate-100 text-xs">
                  {selectedOrder.items.map((it, idx) => (
                    <div key={idx} className="py-2 flex justify-between">
                      <div>
                        <div className="font-bold text-slate-900">{lang === 'vi' ? it.nameVi : it.nameEn} × {it.qty}</div>
                        <div className="text-slate-500">HS {it.hsCode} • {it.sellerName} ({it.originProvince})</div>
                      </div>
                      <div className="font-bold text-slate-900">${it.lineTotalUSD.toFixed(2)}</div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold text-slate-700 uppercase mb-2 flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-brand-600" /> {vi ? 'Tiến độ giao hàng' : 'Delivery timeline'}
                </h3>
                <div className="space-y-2 border-l-2 border-brand-200 pl-4 ml-1 text-xs">
                  {selectedOrder.timeline?.map((step, i) => (
                    <div key={i}>
                      <div className="font-bold text-slate-900">{statusLabel(step.status)} · {step.location}</div>
                      <div className="text-slate-500">{step.note} · {date(step.timestamp)}</div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <a href={`/api/documents/${docNumber}/pdf`} className="shop-button"><FileDown size={16} /> {vi ? 'Tải chứng từ' : 'Download documents'}</a>
                <Link to={`/${lang}/verify/${docNumber}`} className="shop-button-outline"><ShieldCheck size={16} /> {t.nav.verify}</Link>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
