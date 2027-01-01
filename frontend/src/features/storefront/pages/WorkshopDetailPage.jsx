import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft, MapPin, MessageCircle, ShieldCheck, Star, Store, UserCheck, UserPlus, Users } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import ProductCard from '../components/ProductCard.jsx';

export default function WorkshopDetailPage() {
  const { sellerId } = useParams();
  const { requireBuyerAuth, lang, showToast } = useStorefront();
  const { refreshSession } = useAuth();
  const vi = lang === 'vi';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    apiRequest(`/api/workshops/${encodeURIComponent(sellerId)}`, { signal: controller.signal })
      .then((next) => { if (!controller.signal.aborted) setData(next); })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setData(null);
        if (err.status !== 404) setLoadError('failed');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [sellerId, attempt]);

  const toggleFollow = async () => {
    if (!requireBuyerAuth('theo dõi xưởng và làng nghề', 'follow workshops')) return;
    if (!data?.workshop || followBusy) return;
    setFollowBusy(true);
    const currentlyFollowing = Boolean(data.workshop.isFollowing);
    try {
      const res = await apiRequest(`/api/workshops/${encodeURIComponent(data.workshop._id)}/follow`, {
        method: currentlyFollowing ? 'DELETE' : 'POST'
      });
      setData((prev) =>
        prev
          ? {
              ...prev,
              workshop: {
                ...prev.workshop,
                isFollowing: res.following,
                followerCount: res.followerCount
              }
            }
          : prev
      );
      await refreshSession();
      showToast(
        res.following
          ? (vi ? `Đã theo dõi ${data.workshop.sellerName}` : `Following ${data.workshop.sellerName}`)
          : (vi ? `Đã bỏ theo dõi ${data.workshop.sellerName}` : `Unfollowed ${data.workshop.sellerName}`)
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setFollowBusy(false);
    }
  };

  if (loading) {
    return <div className="shop-container py-12 text-center text-slate-500">{vi ? 'Đang tải thông tin xưởng…' : 'Loading workshop…'}</div>;
  }
  if (!data?.workshop) {
    return (
      <div className="shop-container py-12 text-center space-y-4">
        <h1 className="shop-title text-3xl">
          {loadError ? (vi ? 'Chưa tải được thông tin xưởng' : 'Workshop could not be loaded') : (vi ? 'Không tìm thấy xưởng' : 'Workshop not found')}
        </h1>
        {loadError && <button type="button" onClick={() => setAttempt((value) => value + 1)} className="shop-button-outline mr-2">{vi ? 'Thử lại' : 'Retry'}</button>}
        <Link to={`/${lang}/workshops`} className="shop-button">{vi ? 'Xem danh bạ xưởng' : 'All workshops'}</Link>
      </div>
    );
  }

  const { workshop, products, recentReviews } = data;

  return (
    <div className="shop-container shop-page space-y-4 sm:space-y-5">
      <Link to={`/${lang}/workshops`} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-800 hover:underline">
        <ChevronLeft size={16} aria-hidden="true" /> {vi ? 'Về danh sách xưởng' : 'Back to workshops'}
      </Link>

      <header className="shop-panel overflow-hidden bg-[#eff3ea]">
        {workshop.workshopBanner && (
          <div className="h-40 sm:h-52 w-full overflow-hidden bg-[#dfe6d5]">
            <img src={workshop.workshopBanner} alt="" className="h-full w-full object-cover" />
          </div>
        )}
        <div className="space-y-3 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#234332] px-3 py-1 font-bold text-white">
              <ShieldCheck size={13} /> {vi ? 'Xưởng xác minh' : 'Verified Workshop'}
            </span>
            <span className="inline-flex items-center gap-1 text-slate-600 font-semibold">
              <MapPin size={13} /> {workshop.originProvince}, Vietnam
            </span>
            {workshop.avgRating !== null && workshop.avgRating !== undefined && Number(workshop.reviewCount || 0) > 0 && (
              <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-amber-700">
                <Star size={14} className="fill-amber-400 text-amber-500" /> {Number(workshop.avgRating).toFixed(1)} / 5
                <span className="font-normal text-slate-500">({workshop.reviewCount})</span>
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-slate-600 font-semibold">
              <Users size={13} /> {workshop.followerCount || 0} {vi ? 'người theo dõi' : 'followers'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={followBusy}
              onClick={toggleFollow}
              className={workshop.isFollowing ? 'shop-button-outline !border-brand-700 !bg-[#edf2ea] !text-brand-900' : 'shop-button'}
            >
              {workshop.isFollowing ? <UserCheck size={16} /> : <UserPlus size={16} />}
              {workshop.isFollowing
                ? (vi ? 'Đang theo dõi' : 'Following')
                : (vi ? 'Theo dõi xưởng' : 'Follow workshop')}
            </button>
            <Link
              to={`/${lang}/messages?sellerId=${encodeURIComponent(workshop._id)}`}
              onClick={(e) => {
                const target = `/${lang}/messages?sellerId=${encodeURIComponent(workshop._id)}`;
                if (!requireBuyerAuth('nhắn tin trực tiếp với xưởng', 'message this workshop', target)) {
                  e.preventDefault();
                }
              }}
              className="shop-button-outline"
            >
              <MessageCircle size={16} />
              {vi ? 'Nhắn tin cho xưởng' : 'Message workshop'}
            </Link>
          </div>
        </div>

        <h1 className="shop-page-title flex items-center gap-3">
          {workshop.workshopLogo ? (
            <img src={workshop.workshopLogo} alt="" className="h-12 w-12 rounded-xl border border-slate-200 bg-white object-cover shrink-0" />
          ) : (
            <Store size={34} className="text-brand-800 hidden sm:block" />
          )}
          {workshop.sellerName}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-700">
          {workshop.workshopBio?.[lang] || (vi ? 'Xưởng thủ công truyền thống chuyên sản xuất hàng xuất khẩu.' : 'Traditional Vietnamese craft workshop specializing in export-grade goods.')}
        </p>
        {workshop.moqPolicy?.[lang] && (
          <div className="rounded-xl border border-[#d6e0cf] bg-white/80 px-4 py-2.5 text-xs text-[#1d3026]">
            <strong>{vi ? 'Chính sách đặt sỉ / MOQ:' : 'Wholesale & MOQ Policy:'}</strong> {workshop.moqPolicy[lang]}
          </div>
        )}
        <div className="flex flex-wrap gap-6 pt-2 text-xs text-slate-600">
          <span>{vi ? 'Nghệ nhân đại diện' : 'Workshop lead'}: <strong className="text-slate-900">{workshop.ownerName}</strong></span>
          <span>{vi ? 'Sản phẩm đang bán' : 'Active listings'}: <strong className="text-slate-900">{workshop.productCount}</strong></span>
        </div>
        </div>
      </header>

      <section className="space-y-4">
        <h2 className="shop-title text-2xl sm:text-3xl">{vi ? 'Sản phẩm của xưởng' : 'Workshop catalog'}</h2>
        {products.length === 0 ? (
          <p className="shop-panel p-8 text-center text-sm text-slate-600">
            {vi ? 'Xưởng hiện chưa đăng bán sản phẩm nào.' : 'This workshop has no active products yet.'}
          </p>
        ) : (
          <div className="shop-product-grid">
            {products.map((p) => <ProductCard key={p._id} product={p} />)}
          </div>
        )}
      </section>

      {recentReviews?.length > 0 && (
        <section className="space-y-4">
          <h2 className="shop-title text-2xl sm:text-3xl">{vi ? 'Đánh giá gần đây về xưởng' : 'Recent buyer reviews'}</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {recentReviews.map((r) => (
              <article key={r._id} className="shop-panel p-4 space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-0.5 text-amber-500">
                      {[1, 2, 3, 4, 5].map((s) => <Star key={s} size={12} className={s <= r.rating ? 'fill-amber-400' : 'text-slate-200'} />)}
                    </span>
                    <strong className="text-slate-900">{r.authorName}</strong>
                    <span className="text-xs text-slate-400">· {r.country}</span>
                  </div>
                  {r.verifiedPurchase && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                      <CheckCircle2 size={11} /> {vi ? 'Đã mua' : 'Verified'}
                    </span>
                  )}
                </div>
                {r.title && <div className="font-bold text-slate-800">{r.title}</div>}
                <p className="text-xs text-slate-600">{r.comment}</p>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
