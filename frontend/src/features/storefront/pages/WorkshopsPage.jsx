import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, ShieldCheck, Star, Store, Users } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, getFallbackProductImage } from '../../../utils/api.js';

export default function WorkshopsPage() {
  const { lang, t, formatPrice } = useStorefront();
  const vi = lang === 'vi';
  const [workshops, setWorkshops] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/api/workshops')
      .then((d) => setWorkshops(d.workshops || []))
      .catch(() => setWorkshops([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="shop-container py-8 sm:py-12 space-y-6">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e7ecdf] px-3 py-1 text-xs font-bold text-brand-800">
          <ShieldCheck size={14} /> {vi ? 'Làng nghề & Xưởng đã xác minh' : 'Verified Vietnamese Makers'}
        </span>
        <h1 className="shop-title text-4xl sm:text-5xl">{vi ? 'Danh bạ xưởng xuất khẩu' : 'Maker workshops'}</h1>
        <p className="max-w-2xl text-sm text-slate-600">
          {vi
            ? 'Kết nối trực tiếp với các hợp tác xã, làng nghề gốm Bát Tràng, mây tre Phú Vinh, lụa Vạn Phúc và đặc sản Cầu Đất.'
            : 'Buy directly from certified Vietnamese artisan cooperatives, ceramic kilns, silk guilds, and specialty coffee producers.'}
        </p>
      </div>

      {loading ? (
        <p className="shop-panel p-8 text-sm text-slate-500">{vi ? 'Đang tải danh sách xưởng…' : 'Loading workshops…'}</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {workshops.map((w) => {
            const fallback = getFallbackProductImage(w.categories?.[0]);
            return (
              <Link
                key={w._id}
                to={`/${lang}/workshops/${w._id}`}
                className="shop-panel group overflow-hidden flex flex-col hover:border-brand-600 transition"
              >
                <div className="aspect-[16/9] overflow-hidden bg-[#ebe9df]">
                  <img
                    src={w.coverImage || fallback}
                    onError={(e) => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }}
                    alt=""
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="p-4 flex flex-1 flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <MapPin size={13} /> {w.originProvince}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-600">
                      <Star size={13} className="fill-amber-400 text-amber-500" /> {w.avgRating}
                    </span>
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Store size={16} className="text-brand-700 shrink-0" /> {w.sellerName}
                  </h2>
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {w.workshopBio?.[lang] || (vi ? 'Xưởng thủ công đạt chuẩn xuất khẩu quốc tế.' : 'Export-grade Vietnamese craft workshop.')}
                  </p>
                  <div className="mt-auto pt-3 border-t border-[#eceee4] flex items-center justify-between text-xs">
                    <span className="text-slate-600">
                      <strong>{w.productCount}</strong> {vi ? 'SP' : 'items'} · <span className="inline-flex items-center gap-0.5"><Users size={12} /> <strong>{w.followerCount || 0}</strong></span> · {vi ? 'từ' : 'from'} <strong>{formatPrice(w.minPriceUSD)}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-brand-800">
                      {w.isFollowing ? (vi ? 'Đang theo dõi' : 'Following') : (vi ? 'Xem xưởng' : 'Visit')} <ArrowRight size={14} />
                    </span>
                  </div>
                  {w.categories?.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {w.categories.map((cat) => (
                        <span key={cat} className="rounded bg-[#edf2ea] px-2 py-0.5 text-[10px] font-semibold text-brand-900">
                          {t.categories[cat] || cat}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
