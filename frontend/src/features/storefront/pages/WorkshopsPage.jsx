import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, ShieldCheck, Star, Store, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import ModalDialog from '../../../components/ModalDialog.jsx';

export default function WorkshopsPage() {
  const { user, requireBuyerAuth, lang, t, formatPrice, showToast } = useStorefront();
  const vi = lang === 'vi';
  const [workshops, setWorkshops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [applyOpen, setApplyOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [applyForm, setApplyForm] = useState({
    shopName: '',
    originProvince: '',
    category: 'handicrafts',
    description: ''
  });

  const handleApply = async (e) => {
    e.preventDefault();
    setApplying(true);
    try {
      await apiRequest('/api/workshops/apply', { method: 'POST', body: applyForm });
      setApplyOpen(false);
      setApplyForm({ shopName: '', originProvince: '', category: 'handicrafts', description: '' });
      showToast(vi ? 'Đã gửi hồ sơ mở xưởng. Quản trị viên sẽ xét duyệt sớm nhất!' : 'Workshop application submitted for admin review.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setApplying(false);
    }
  };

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
    <div className="shop-container py-8 sm:py-12 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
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
        {!user ? (
          <Link to="/seller/login?mode=register" className="shop-button">
            <Store size={16} /> {vi ? 'Đăng ký mở xưởng bán hàng' : 'Become a workshop'}
          </Link>
        ) : user.role === 'customer' ? (
          <button
            type="button"
            onClick={() => setApplyOpen(true)}
            className="shop-button"
          >
            <Store size={16} /> {vi ? 'Đăng ký mở xưởng bán hàng' : 'Become a workshop'}
          </button>
        ) : null}
      </div>

      {loading ? (
        <p role="status" className="shop-panel p-8 text-sm text-slate-500">{vi ? 'Đang tải danh sách xưởng…' : 'Loading workshops…'}</p>
      ) : failed ? (
        <div className="shop-panel space-y-3 p-6">
          <p role="alert">{vi ? 'Chưa tải được danh sách xưởng.' : 'Workshops could not be loaded.'}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="shop-button-outline">{vi ? 'Thử lại' : 'Retry'}</button>
        </div>
      ) : workshops.length === 0 ? (
        <p className="shop-panel p-6">{vi ? 'Chưa có xưởng trong danh bạ.' : 'No workshops are listed yet.'}</p>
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

      {applyOpen && (
        <ModalDialog onClose={() => !applying && setApplyOpen(false)} aria-labelledby="apply-workshop-title" className="portal-modal max-w-md">
          <form onSubmit={handleApply} className="space-y-4 p-4 text-sm sm:p-6">
            <div className="flex items-center justify-between border-b pb-3">
              <h2 id="apply-workshop-title" className="text-lg font-semibold text-slate-900">
                {vi ? 'Đăng ký mở xưởng bán hàng' : 'Workshop Seller Application'}
              </h2>
              <button type="button" data-initial-focus aria-label={vi ? 'Đóng' : 'Close'} onClick={() => setApplyOpen(false)} className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                <X size={18} />
              </button>
            </div>
            <label className="block space-y-1 text-xs font-semibold">
              <span>{vi ? 'Tên xưởng / Hợp tác xã' : 'Workshop / Co-op name'}</span>
              <input required minLength={2} value={applyForm.shopName} onChange={(e) => setApplyForm({ ...applyForm, shopName: e.target.value })} className="shop-field" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs font-semibold">
                <span>{vi ? 'Tỉnh / Thành phố' : 'Origin province'}</span>
                <input required minLength={2} value={applyForm.originProvince} onChange={(e) => setApplyForm({ ...applyForm, originProvince: e.target.value })} placeholder="Ha Noi" className="shop-field" />
              </label>
              <label className="block space-y-1 text-xs font-semibold">
                <span>{vi ? 'Ngành hàng chính' : 'Primary category'}</span>
                <select value={applyForm.category} onChange={(e) => setApplyForm({ ...applyForm, category: e.target.value })} className="shop-field">
                  <option value="handicrafts">{t.categories.handicrafts}</option>
                  <option value="ceramics">{t.categories.ceramics}</option>
                  <option value="coffee_tea">{t.categories.coffee_tea}</option>
                  <option value="silk_textiles">{t.categories.silk_textiles}</option>
                </select>
              </label>
            </div>
            <label className="block space-y-1 text-xs font-semibold">
              <span>{vi ? 'Giới thiệu năng lực sản xuất / chứng nhận OCOP' : 'Production capacity & certifications'}</span>
              <textarea rows={3} value={applyForm.description} onChange={(e) => setApplyForm({ ...applyForm, description: e.target.value })} className="shop-field py-2" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setApplyOpen(false)} className="shop-button-outline">{vi ? 'Hủy' : 'Cancel'}</button>
              <button type="submit" disabled={applying} className="shop-button">{applying ? (vi ? 'Đang gửi…' : 'Submitting…') : (vi ? 'Gửi hồ sơ' : 'Submit application')}</button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
