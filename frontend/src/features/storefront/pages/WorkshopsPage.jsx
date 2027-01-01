import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, ShieldCheck, Star, Store } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';

export default function WorkshopsPage() {
  const { lang, t, formatPrice } = useStorefront();
  const vi = lang === 'vi';
  const [workshops, setWorkshops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    apiRequest('/api/workshops', { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setWorkshops(data.workshops || []); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  return (
    <div className="shop-container shop-page space-y-4 sm:space-y-5">
      <header className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="shop-page-title">{vi ? 'Làng nghề & Xưởng thủ công' : 'Craft villages & workshops'}</h1>
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-800">
            <ShieldCheck size={14} aria-hidden="true" /> {vi ? 'Đối tác đã xác minh' : 'Verified Vietnamese Makers'}
          </span>
        </div>
        <p className="max-w-2xl text-sm text-slate-600">
          {vi
            ? 'Kết nối trực tiếp với các hợp tác xã, làng nghề gốm Bát Tràng, mây tre Phú Vinh, lụa Vạn Phúc và đặc sản Cầu Đất.'
            : 'Buy directly from certified Vietnamese artisan cooperatives, ceramic kilns, silk guilds, and specialty coffee producers.'}
        </p>
      </header>

      {loading ? (
        <p role="status" className="shop-panel p-8 text-sm text-slate-500">{vi ? 'Đang tải danh sách xưởng…' : 'Loading workshops…'}</p>
      ) : failed ? (
        <div className="shop-panel space-y-3 p-6">
          <p role="alert">{vi ? 'Chưa tải được danh sách xưởng.' : 'Workshops could not be loaded.'}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="shop-button-outline">{vi ? 'Thử lại' : 'Retry'}</button>
        </div>
      ) : workshops.length === 0 ? (
        <p className="shop-panel p-6">{vi ? 'Hiện chưa có làng nghề hoặc xưởng nào được hiển thị.' : 'No workshops are listed yet.'}</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {workshops.map((w) => {
            return (
              <Link
                key={w._id}
                to={`/${lang}/workshops/${w._id}`}
                className="shop-panel group overflow-hidden flex flex-col hover:border-brand-600 transition"
              >
                {w.workshopBanner && (
                  <div className="aspect-[16/9] overflow-hidden bg-[#ebe9df]">
                    <img src={w.workshopBanner} alt="" loading="lazy" className="h-full w-full object-cover" />
                  </div>
                )}
                <div className="p-4 flex flex-1 flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <MapPin size={13} /> {w.originProvince}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold tabular-nums text-amber-700">
                      {w.avgRating !== null && w.avgRating !== undefined && Number(w.reviewCount || 0) > 0 ? (
                        <>
                          <Star size={13} className="fill-amber-400 text-amber-500" /> {Number(w.avgRating).toFixed(1)}
                          <span className="font-normal text-slate-500">({w.reviewCount})</span>
                        </>
                      ) : (
                        <span className="font-normal text-slate-400">{vi ? 'Chưa có đánh giá' : 'No reviews'}</span>
                      )}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-slate-900 flex items-center gap-1.5">
                    <Store size={16} className="text-[#234c38] shrink-0" /> {w.sellerName}
                  </h2>
                  <p className="text-xs text-slate-600 line-clamp-2">
                    {w.workshopBio?.[lang]}
                  </p>
                  {w.categories?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {w.categories.map((cat) => (
                        <span key={cat} className="rounded bg-[#edf2ea] px-2 py-0.5 text-xs font-medium text-[#1d3026]">
                          {t.categories[cat] || cat}
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="mt-auto pt-3 border-t border-[#eceee4] flex items-center justify-between text-xs">
                    <span className="text-slate-600 tabular-nums">
                      <strong>{w.productCount}</strong> {vi ? 'SP' : 'items'} · <strong>{w.followerCount || 0}</strong> {vi ? 'theo dõi' : 'followers'}
                      {w.productCount > 0 && w.minPriceUSD > 0 ? (
                        <> · {vi ? 'từ' : 'from'} <strong>{formatPrice(w.minPriceUSD)}</strong></>
                      ) : null}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#234c38]">
                      {w.isFollowing ? (vi ? 'Đang theo dõi' : 'Following') : (vi ? 'Xem xưởng' : 'Visit')} <ArrowRight size={14} />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
