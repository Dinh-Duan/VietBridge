import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, CheckCircle2, Image as ImageIcon, Star, ThumbsUp, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, uploadImages } from '../../../utils/api.js';
import ImageLightbox from './ImageLightbox.jsx';

export default function ProductReviews({ productSlug }) {
  const { user, lang, showToast } = useStorefront();
  const vi = lang === 'vi';
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({
    avg: 0,
    count: 0,
    breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
    verifiedCount: 0,
    withImagesCount: 0
  });
  const [loading, setLoading] = useState(true);
  const [starFilter, setStarFilter] = useState(0);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [withImagesOnly, setWithImagesOnly] = useState(false);
  const [sortBy, setSortBy] = useState('newest');

  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [uploadedImages, setUploadedImages] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lightboxState, setLightboxState] = useState(null);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (starFilter >= 1 && starFilter <= 5) qs.set('rating', String(starFilter));
      if (verifiedOnly) qs.set('verifiedOnly', 'true');
      if (withImagesOnly) qs.set('withImages', 'true');
      if (sortBy && sortBy !== 'newest') qs.set('sort', sortBy);
      const queryStr = qs.toString() ? `?${qs.toString()}` : '';
      const data = await apiRequest(`/api/products/${encodeURIComponent(productSlug)}/reviews${queryStr}`);
      setReviews(data.reviews || []);
      setSummary((prev) => ({ ...prev, ...(data.summary || {}) }));
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, [productSlug, starFilter, verifiedOnly, withImagesOnly, sortBy]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const handlePhotoUpload = async (e) => {
    const selected = e.target.files;
    if (!selected?.length) return;
    const remainingSlots = Math.max(0, 4 - uploadedImages.length);
    if (remainingSlots === 0) {
      showToast(vi ? 'Tối đa 4 ảnh cho mỗi đánh giá.' : 'Maximum 4 photos per review.', 'error');
      return;
    }
    setUploading(true);
    try {
      const urls = await uploadImages(Array.from(selected).slice(0, remainingSlots));
      setUploadedImages((prev) => [...prev, ...urls].slice(0, 4));
      showToast(vi ? `Đã tải lên ${urls.length} ảnh.` : `Uploaded ${urls.length} photo(s).`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setSubmitting(true);
    try {
      const data = await apiRequest(`/api/products/${encodeURIComponent(productSlug)}/reviews`, {
        method: 'POST',
        body: { rating, title, comment, images: uploadedImages }
      });
      setSummary((prev) => ({ ...prev, ...(data.summary || {}) }));
      setTitle('');
      setComment('');
      setUploadedImages([]);
      showToast(vi ? 'Đã gửi đánh giá sản phẩm!' : 'Review submitted!');
      await loadReviews();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleHelpful = async (reviewId) => {
    if (!user) {
      showToast(vi ? 'Vui lòng đăng nhập để bình chọn hữu ích.' : 'Please sign in to mark a review helpful.', 'error');
      return;
    }
    try {
      const data = await apiRequest(`/api/products/reviews/${reviewId}/helpful`, { method: 'POST' });
      setReviews((prev) =>
        prev.map((r) =>
          r._id === reviewId ? { ...r, helpfulCount: data.helpfulCount, viewerHelpful: data.helpful } : r
        )
      );
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const totalCount = Math.max(1, summary.count || 0);

  return (
    <section id="product-reviews" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="shop-title text-2xl sm:text-3xl">{vi ? 'Đánh giá từ khách mua quốc tế' : 'Global buyer reviews'}</h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-slate-600">
            <span className="inline-flex items-center gap-1 font-bold text-amber-600">
              <Star size={16} className="fill-amber-400 text-amber-500" />
              {Number(summary.avg || 0).toFixed(1)} / 5
            </span>
            <span>· {summary.count} {vi ? 'đánh giá' : 'reviews'}</span>
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600">
          <span>{vi ? 'Sắp xếp' : 'Sort'}:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="shop-field !min-h-9 !w-auto !py-1 text-xs"
          >
            <option value="newest">{vi ? 'Mới nhất' : 'Newest'}</option>
            <option value="helpful">{vi ? 'Hữu ích nhất' : 'Most helpful'}</option>
            <option value="rating_desc">{vi ? 'Sao cao → thấp' : 'Highest rating'}</option>
            <option value="rating_asc">{vi ? 'Sao thấp → cao' : 'Lowest rating'}</option>
          </select>
        </label>
      </div>

      {/* Star Breakdown + Filter Pills */}
      <div className="shop-panel p-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-[15rem_minmax(0,1fr)] md:items-center">
          <div className="space-y-1.5">
            {[5, 4, 3, 2, 1].map((star) => {
              const cnt = summary.breakdown?.[star] || 0;
              const pct = summary.count ? Math.round((cnt / totalCount) * 100) : 0;
              const active = starFilter === star;
              return (
                <button
                  key={star}
                  type="button"
                  onClick={() => setStarFilter((prev) => (prev === star ? 0 : star))}
                  className={`flex w-full items-center gap-2 rounded-md px-1.5 py-0.5 text-xs transition ${
                    active ? 'bg-[#edf2ea] font-bold text-brand-900' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="w-8 text-left">{star} ★</span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
                    <span className="block h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="w-7 text-right tabular-nums text-slate-500">{cnt}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => { setStarFilter(0); setVerifiedOnly(false); setWithImagesOnly(false); }}
              className={`rounded-full px-3 py-1.5 font-bold transition ${
                starFilter === 0 && !verifiedOnly && !withImagesOnly
                  ? 'bg-[#234332] text-white'
                  : 'bg-[#f4f7f1] text-slate-700 hover:bg-[#e7ecdf]'
              }`}
            >
              {vi ? `Tất cả (${summary.count})` : `All (${summary.count})`}
            </button>
            <button
              type="button"
              onClick={() => setVerifiedOnly((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-bold transition ${
                verifiedOnly ? 'bg-[#234332] text-white' : 'bg-[#f4f7f1] text-slate-700 hover:bg-[#e7ecdf]'
              }`}
            >
              <CheckCircle2 size={13} />
              {vi ? `Đã mua hàng (${summary.verifiedCount || 0})` : `Verified (${summary.verifiedCount || 0})`}
            </button>
            <button
              type="button"
              onClick={() => setWithImagesOnly((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 font-bold transition ${
                withImagesOnly ? 'bg-[#234332] text-white' : 'bg-[#f4f7f1] text-slate-700 hover:bg-[#e7ecdf]'
              }`}
            >
              <ImageIcon size={13} />
              {vi ? `Có hình ảnh (${summary.withImagesCount || 0})` : `With photos (${summary.withImagesCount || 0})`}
            </button>
            {starFilter > 0 && (
              <button
                type="button"
                onClick={() => setStarFilter(0)}
                className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1.5 font-bold text-amber-900"
              >
                {starFilter}★ <X size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-5 shop-panel p-5 space-y-3 h-fit">
          <h3 className="text-sm font-bold">{vi ? 'Viết đánh giá của bạn' : 'Write a review'}</h3>
          {!user ? (
            <div className="space-y-3 text-sm text-slate-600">
              <p>{vi ? 'Đăng nhập để chia sẻ trải nghiệm về sản phẩm và chất lượng đóng gói.' : 'Sign in to share your feedback on product quality and packaging.'}</p>
              <Link to={`/${lang}/auth`} className="shop-button-outline">{vi ? 'Đăng nhập' : 'Sign in'}</Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="flex items-center gap-1" role="group" aria-label={vi ? 'Chọn số sao' : 'Select rating'}>
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRating(value)}
                    aria-label={`${value} star`}
                    className="p-1"
                  >
                    <Star
                      size={22}
                      className={value <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-semibold text-slate-600">{rating}/5</span>
              </div>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={vi ? 'Tiêu đề ngắn (tùy chọn)' : 'Short headline (optional)'}
                className="shop-field"
              />
              <textarea
                required
                rows={3}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={vi ? 'Nhận xét về chất lượng, đóng gói xuất khẩu…' : 'Share feedback on quality, export packaging…'}
                className="shop-field min-h-[5.5rem] py-2"
              />
              <div className="space-y-2">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#cbd2c8] bg-[#f7f8f4] px-3 py-2 text-xs font-semibold text-brand-900 hover:border-brand-600">
                  <Camera size={15} />
                  <span>
                    {uploading
                      ? (vi ? 'Đang tải ảnh…' : 'Uploading…')
                      : (vi ? `Thêm ảnh thực tế (${uploadedImages.length}/4)` : `Add photos (${uploadedImages.length}/4)`)}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    disabled={uploading || uploadedImages.length >= 4}
                    onChange={handlePhotoUpload}
                    className="sr-only"
                  />
                </label>
                {uploadedImages.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {uploadedImages.map((url, idx) => (
                      <div key={url} className="relative h-14 w-14 overflow-hidden rounded-lg border border-slate-200">
                        <img src={url} alt="" className="h-full w-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setUploadedImages((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white"
                          aria-label={vi ? 'Xóa ảnh' : 'Remove photo'}
                        >
                          <X size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <button type="submit" disabled={submitting || uploading} className="shop-button w-full">
                {submitting ? (vi ? 'Đang gửi…' : 'Submitting…') : (vi ? 'Gửi đánh giá' : 'Submit review')}
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-7 space-y-3">
          {loading ? (
            <p className="shop-panel p-6 text-sm text-slate-500">{vi ? 'Đang tải đánh giá…' : 'Loading reviews…'}</p>
          ) : reviews.length === 0 ? (
            <p className="shop-panel p-6 text-sm text-slate-500">
              {starFilter || verifiedOnly || withImagesOnly
                ? (vi ? 'Không có đánh giá nào khớp bộ lọc đã chọn.' : 'No reviews match the selected filters.')
                : (vi ? 'Chưa có đánh giá nào. Hãy là người đầu tiên!' : 'No reviews yet. Be the first to review!')}
            </p>
          ) : (
            reviews.map((r) => (
              <article key={r._id} className="shop-panel p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star key={s} size={13} className={s <= r.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-200'} />
                      ))}
                    </span>
                    <strong className="text-sm text-slate-900">{r.authorName}</strong>
                    <span className="text-xs text-slate-500">· {r.country}</span>
                  </div>
                  {r.verifiedPurchase && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                      <CheckCircle2 size={12} /> {vi ? 'Đã mua hàng' : 'Verified buyer'}
                    </span>
                  )}
                </div>
                {r.title && <h4 className="text-sm font-bold text-slate-800">{r.title}</h4>}
                <p className="text-sm text-slate-600 leading-relaxed">{r.comment}</p>
                {r.images?.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {r.images.map((imgUrl, idx) => (
                      <button
                        key={`${r._id}-img-${idx}`}
                        type="button"
                        onClick={() => setLightboxState({ images: r.images, initialIndex: idx, alt: r.title || r.authorName })}
                        className="h-16 w-16 overflow-hidden rounded-lg border border-slate-200 hover:border-brand-600"
                      >
                        <img src={imgUrl} alt="" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
                {r.sellerReply?.text && (
                  <div className="rounded-xl border border-[#d9e4d3] bg-[#f4f7f1] p-3 text-xs text-[#1d3026] space-y-1">
                    <div className="font-bold text-brand-900">
                      {vi ? 'Phản hồi từ xưởng' : 'Workshop response'} · {r.sellerReply.repliedByName}
                    </div>
                    <p className="leading-relaxed text-slate-700">{r.sellerReply.text}</p>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 pt-1 text-[11px] text-slate-400">
                  <span>
                    {new Date(r.createdAt).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { dateStyle: 'medium' })}
                  </span>
                  <button
                    type="button"
                    onClick={() => toggleHelpful(r._id)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      r.viewerHelpful
                        ? 'border-brand-700 bg-[#edf2ea] text-brand-900'
                        : 'border-slate-200 text-slate-600 hover:border-brand-500 hover:text-brand-800'
                    }`}
                  >
                    <ThumbsUp size={12} />
                    {vi ? 'Hữu ích' : 'Helpful'} ({r.helpfulCount || 0})
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      </div>

      {lightboxState && (
        <ImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.initialIndex}
          alt={lightboxState.alt}
          onClose={() => setLightboxState(null)}
        />
      )}
    </section>
  );
}
