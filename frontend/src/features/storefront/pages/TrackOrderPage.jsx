import React, { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Search, ShieldCheck, Truck } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';

const RouteMap = lazy(() => import('../components/RouteMap.jsx'));

const shipmentStatusLabels = {
  pending_payment: ['Chờ thanh toán', 'Awaiting payment'],
  paid: ['Đã thanh toán', 'Paid'],
  processing: ['Đang xử lý', 'Processing'],
  packed: ['Đã đóng gói', 'Packed'],
  customs_clearance: ['Đang thông quan', 'In customs'],
  cleared: ['Đã thông quan', 'Cleared customs'],
  in_transit: ['Đang vận chuyển', 'In transit'],
  delivered: ['Đã giao', 'Delivered'],
  lost: ['Thất lạc','Lost'],
  cancelled: ['Đã hủy', 'Cancelled']
};

export default function TrackOrderPage() {
  const { lang, countries } = useStorefront();
  const vi = lang === 'vi';
  const statusText = (s) => shipmentStatusLabels[s]?.[vi ? 0 : 1] || s;
  const [orderNumber, setOrderNumber] = useState('');
  const [emailOrPostal, setEmailOrPostal] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shipment, setShipment] = useState(null);

  const handleTrack = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setShipment(null);
    try {
      const data = await apiRequest('/api/orders/track', {
        method: 'POST',
        body: { orderNumber: orderNumber.trim(), emailOrPostal: emailOrPostal.trim() }
      });
      setShipment(data.shipment);
    } catch (err) {
      if (err.status === 404 && vi) {
        setError('Không tìm thấy vận đơn khớp với mã đơn và email/mã bưu chính này.');
      } else if (err.status === 400 && vi) {
        setError('Vui lòng nhập đầy đủ mã đơn hàng và email hoặc mã bưu chính.');
      } else {
        setError(err.message);
      }
    } finally {
      setLoading(false);
    }
  };

  const destCfg = shipment ? countries.find((c) => c.code === shipment.destinationCountry) : null;

  return (
    <div className="shop-container max-w-4xl py-8 sm:py-12 space-y-6">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e7ecdf] px-3 py-1 text-xs font-bold text-brand-800">
          <Truck size={14} /> {vi ? 'Tra cứu vận đơn quốc tế' : 'Global shipment tracking'}
        </span>
        <h1 className="shop-title text-4xl sm:text-5xl">{vi ? 'Theo dõi đơn hàng' : 'Track your order'}</h1>
        <p className="text-sm text-slate-600">
          {vi
            ? 'Không cần đăng nhập — nhập mã đơn (VD: VB-2026-1001) kèm email hoặc mã bưu chính để xem hành trình thông quan & giao hàng.'
            : 'No sign-in required — enter your order number (e.g. VB-2026-1001) and email or postal code to view live customs & transit milestones.'}
        </p>
      </div>

      <form onSubmit={handleTrack} className="shop-panel p-5 grid gap-3 sm:grid-cols-[1fr_1fr_auto] items-end">
        <div>
          <label htmlFor="track-num" className="block text-xs font-bold mb-1">{vi ? 'Mã đơn hàng' : 'Order number'}</label>
          <input id="track-num" required value={orderNumber} onChange={(e) => setOrderNumber(e.target.value)} placeholder="VB-2026-1001" className="shop-field font-mono uppercase" />
        </div>
        <div>
          <label htmlFor="track-ver" className="block text-xs font-bold mb-1">{vi ? 'Email hoặc Mã bưu chính' : 'Email or Postal code'}</label>
          <input id="track-ver" required value={emailOrPostal} onChange={(e) => setEmailOrPostal(e.target.value)} placeholder="you@example.com / 10013" className="shop-field" />
        </div>
        <button type="submit" disabled={loading} className="shop-button">
          <Search size={16} /> {loading ? (vi ? 'Đang tra…' : 'Searching…') : (vi ? 'Tra cứu' : 'Track')}
        </button>
      </form>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}

      {shipment && (
        <section className="shop-panel p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
            <div>
              <div className="text-xs text-slate-500">{vi ? 'Vận đơn xuất khẩu' : 'Export shipment'}</div>
              <h2 className="font-mono text-2xl font-semibold text-slate-900">{shipment.orderNumber}</h2>
            </div>
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">
              {statusText(shipment.status)}
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-4 text-xs">
            <div className="rounded-lg bg-[#f7f8f4] p-3"><div className="text-slate-500">{vi ? 'Tuyến' : 'Route'}</div><strong className="text-slate-900">VN → {shipment.destinationCountry} ({shipment.incoterms})</strong></div>
            <div className="rounded-lg bg-[#f7f8f4] p-3"><div className="text-slate-500">{vi ? 'Hãng vận chuyển' : 'Carrier'}</div><strong className="text-slate-900">{shipment.carrierName}</strong>{shipment.trackingNumber && <div className="font-mono text-[11px] text-[#1d4d3a] mt-0.5">AWB: {shipment.trackingNumber}</div>}</div>
            <div className="rounded-lg bg-[#f7f8f4] p-3"><div className="text-slate-500">{vi ? 'Số lượng sản phẩm' : 'Items'}</div><strong className="text-slate-900">{shipment.itemsCount}</strong></div>
            <div className="rounded-lg bg-[#f7f8f4] p-3"><div className="text-slate-500">{vi ? 'Thông quan TB' : 'Customs hrs'}</div><strong className="text-slate-900">{shipment.customsHours}h</strong></div>
          </div>

          {destCfg && (
            <Suspense fallback={<p className="text-xs text-slate-500">{vi ? 'Đang tải bản đồ…' : 'Loading map…'}</p>}>
              <RouteMap
                destinationName={destCfg.name[lang]}
                destinationCoords={destCfg.coordinates}
                hubName={destCfg.customsHubName}
                carrier={shipment.carrier}
                height={230}
              />
            </Suspense>
          )}

          <div>
            <h3 className="text-sm font-semibold text-slate-800 mb-3 flex items-center gap-1.5">
              <MapPin size={15} className="text-brand-700" /> {vi ? 'Hành trình chi tiết' : 'Tracking timeline'}
            </h3>
            <div className="space-y-3 border-l-2 border-brand-200 pl-4 ml-1 text-xs">
              {shipment.timeline.map((step, idx) => (
                <div key={idx}>
                  <div className="font-bold text-slate-900">{statusText(step.status)} · {step.location}</div>
                  <div className="text-slate-600">{step.note}</div>
                  <div className="text-[11px] text-slate-400">{new Date(step.timestamp).toLocaleString(vi ? 'vi-VN' : 'en-US')}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 border-t pt-4">
            {shipment.documentNumber && <Link to={`/${lang}/verify/${shipment.documentNumber}`} className="shop-button-outline">
              <ShieldCheck size={16} /> {vi ? 'Xác minh chữ ký chứng từ QR' : 'Verify RSA invoice'}
            </Link>}
          </div>
        </section>
      )}
    </div>
  );
}
