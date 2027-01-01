import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, CheckCircle2, Image as ImageIcon, Star, ThumbsUp, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, uploadImages } from '../../../utils/api.js';
import ImageLightbox from './ImageLightbox.jsx';

export default function ProductReviews({ productSlug }) {
  const { user, requireBuyerAuth, lang, showToast } = useStorefront();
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
      const list = data.reviews || [];
      setReviews(list);
      setSummary((prev) => ({ ...prev, ...(data.summary || {}) }));
      if (user?.id) {
        const mine = list.find((r) => String(r.userId) === String(user.id));
        if (mine) {
          setRating(mine.rating || 5);
          setTitle(mine.title || '');
          setComment(mine.comment || '');
          setUploadedImages(Array.isArray(mine.images) ? mine.images : []);
        }
      }
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, [productSlug, starFilter, verifiedOnly, withImagesOnly, sortBy, user?.id]);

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
      showToast(vi ? 'Đã gửi đánh giá sản phẩm.' : 'Review submitted.');
      await loadReviews();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleHelpful = async (reviewId) => {
    if (!requireBuyerAuth('bình chọn đánh giá hữu ích', 'mark reviews as helpful')) return;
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

  const hasReviews = Number(summary.count || 0) > 0;
  const totalCount = Math.max(1, summary.count || 0);
  const roundedStars = Math.round(Number(summary.avg || 0));
  const noActiveFilter = starFilter === 0 && !verifiedOnly && !withImagesOnly;

  return (
    <section id="product-reviews" className="space-y-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="shop-title text-2xl sm:text-3xl">
          {vi ? 'Đánh giá từ khách mua quốc tế' : 'Global buyer reviews'}
        </h2>
        {hasReviews && (
          <span className="text-xs text-slate-500 tabular-nums">
            {summary.count} {vi ? 'đánh giá' : summary.count === 1 ? 'review' : 'reviews'}
          </span>
        )}
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left Summary + Breakdown + Write Review (single cohesive panel) */}
        <aside className="shop-panel divide-y divide-[#eceee4] lg:col-span-4 lg:sticky lg:top-6">
          <div className="p-5 space-y-4">
            <div className="flex items-center gap-4">
              <div className="text-4xl font-semibold tracking-tight text-[#1d3026] tabular-nums leading-none">
                {hasReviews ? Number(summary.avg || 0).toFixed(1) : '—'}
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-0.5" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={15}
                      className={hasReviews && s <= roundedStars ? 'fill-amber-400 text-amber-500' : 'text-slate-200'}
                    />
                  ))}
                </div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {hasReviews
                    ? vi
                      ? `Dựa trên ${summary.count} đánh giá`
                      : `Based on ${summary.count} ${summary.count === 1 ? 'review' : 'reviews'}`
                    : vi
                      ? 'Chưa có đánh giá'
                      : 'No reviews yet'}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              {[5, 4, 3, 2, 1].map((star) => {
                const cnt = summary.breakdown?.[star] || 0;
                const pct = summary.count ? Math.round((cnt / totalCount) * 100) : 0;
                const active = starFilter === star;
                return (
                  <button
                    key={star}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStarFilter((prev) => (prev === star ? 0 : star))}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1 text-xs transition-colors ${
                      active
                        ? 'bg-[#edf2ea] font-semibold text-[#1d3026]'
                        : 'text-slate-700 hover:bg-[#f7f8f4]'
                    }`}
                  >
                    <span className="inline-flex w-8 items-center gap-1 tabular-nums">
                      <span>{star}</span>
                      <Star size={11} className="fill-amber-400 text-amber-500" aria-hidden="true" />
                    </span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#e8ebe2]">
                      <span
                        className="block h-full rounded-full bg-amber-500 transition-[width] duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                    <span className="w-6 text-right tabular-nums text-slate-500">{cnt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#1d3026]">
              {vi ? 'Chia sẻ đánh giá' : 'Write a review'}
            </h3>
            {!user ? (
              <div className="space-y-3">
                <p className="text-xs leading-relaxed text-slate-600">
                  {vi
                    ? 'Đăng nhập bằng tài khoản mua hàng để nhận xét về chất lượng thủ công và đóng gói xuất khẩu.'
                    : 'Sign in to share your feedback on craftsmanship and export packaging.'}
                </p>
                <Link
                  to={`/${lang}/auth`}
                  state={{ from: `/${lang}/products/${productSlug}` }}
                  className="shop-button-outline w-full"
                >
                  {vi ? 'Đăng nhập để đánh giá' : 'Sign in to review'}
                </Link>
              </div>
            ) : user.role !== 'customer' ? (
              <p className="text-xs leading-relaxed text-slate-600 rounded-lg bg-[#f4f7f1] p-3">
                {vi
                  ? 'Chỉ tài khoản khách mua hàng mới có thể gửi đánh giá sản phẩm.'
                  : 'Only customer accounts can submit product reviews.'}
              </p>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="flex items-center gap-1" role="group" aria-label={vi ? 'Chọn số sao' : 'Select rating'}>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRating(value)}
                      aria-label={`${value} ${vi ? 'sao' : 'stars'}`}
                      className="rounded p-1 hover:bg-[#f4f7f1]"
                    >
                      <Star
                        size={20}
                        className={value <= rating ? 'fill-amber-400 text-amber-500' : 'text-slate-300'}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-medium tabular-nums text-slate-600">{rating}/5</span>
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
                  placeholder={vi ? 'Nhận xét về chất lượng, đóng gói xuất khẩu…' : 'Share feedback on quality and export packaging…'}
                  className="shop-field min-h-[5.5rem] py-2"
                />
                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[#cbd2c8] bg-[#f7f8f4] px-3 py-2 text-xs font-medium text-[#1d3026] hover:border-[#234c38]">
                    <Camera size={15} aria-hidden="true" />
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
                        <div key={url} className="relative h-14 w-14 overflow-hidden rounded-lg border border-[#d9e0d5]">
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
        </aside>

        {/* Right Filter Toolbar + Unified Editorial Review List */}
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                aria-pressed={noActiveFilter}
                onClick={() => { setStarFilter(0); setVerifiedOnly(false); setWithImagesOnly(false); }}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  noActiveFilter
                    ? 'bg-[#234332] text-white'
                    : 'border border-[#dde2d5] bg-white text-slate-700 hover:bg-[#f4f7f1]'
                }`}
              >
                {vi ? `Tất cả (${summary.count})` : `All (${summary.count})`}
              </button>
              <button
                type="button"
                aria-pressed={verifiedOnly}
                onClick={() => setVerifiedOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  verifiedOnly
                    ? 'bg-[#234332] text-white'
                    : 'border border-[#dde2d5] bg-white text-slate-700 hover:bg-[#f4f7f1]'
                }`}
              >
                <CheckCircle2 size={13} aria-hidden="true" />
                {vi ? `Đã mua (${summary.verifiedCount || 0})` : `Verified (${summary.verifiedCount || 0})`}
              </button>
              <button
                type="button"
                aria-pressed={withImagesOnly}
                onClick={() => setWithImagesOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors ${
                  withImagesOnly
                    ? 'bg-[#234332] text-white'
                    : 'border border-[#dde2d5] bg-white text-slate-700 hover:bg-[#f4f7f1]'
                }`}
              >
                <ImageIcon size={13} aria-hidden="true" />
                {vi ? `Có ảnh (${summary.withImagesCount || 0})` : `With photos (${summary.withImagesCount || 0})`}
              </button>
              {starFilter > 0 && (
                <button
                  type="button"
                  onClick={() => setStarFilter(0)}
                  className="inline-flex items-center gap-1 rounded-lg bg-amber-100 px-2.5 py-1.5 font-medium text-amber-900 hover:bg-amber-200"
                >
                  <span>{starFilter}</span>
                  <Star size={11} className="fill-amber-600 text-amber-600" aria-hidden="true" />
                  <X size={12} aria-hidden="true" />
                </button>
              )}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600">
              <span>{vi ? 'Sắp xếp' : 'Sort'}</span>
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

          <div className="shop-panel divide-y divide-[#eceee4]">
            {loading ? (
              <p role="status" className="p-6 text-sm text-slate-500">
                {vi ? 'Đang tải đánh giá…' : 'Loading reviews…'}
              </p>
            ) : reviews.length === 0 ? (
              <p className="p-6 text-sm text-slate-500">
                {!noActiveFilter
                  ? (vi ? 'Không có đánh giá nào khớp bộ lọc đã chọn.' : 'No reviews match the selected filters.')
                  : (vi ? 'Chưa có đánh giá nào.' : 'No reviews yet.')}
              </p>
            ) : (
              reviews.map((r) => (
                <article key={r._id} className="p-5 sm:p-6 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="inline-flex items-center gap-0.5" aria-label={`${r.rating} / 5`}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            size={14}
                            className={s <= r.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-200'}
                            aria-hidden="true"
                          />
                        ))}
                      </span>
                      <span className="text-sm font-semibold text-[#1d3026]">{r.authorName}</span>
                      <span className="text-xs text-slate-500">{r.country}</span>
                      {r.verifiedPurchase && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#234c38]">
                          <CheckCircle2 size={13} aria-hidden="true" />
                          {vi ? 'Đã mua hàng' : 'Verified buyer'}
                        </span>
                      )}
                    </div>
                    <time className="text-xs text-slate-500 tabular-nums">
                      {new Date(r.createdAt).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { dateStyle: 'medium' })}
                    </time>
                  </div>

                  <div className="space-y-1.5">
                    {r.title && <h4 className="text-sm font-semibold text-[#1d3026]">{r.title}</h4>}
                    <p className="max-w-2xl text-sm leading-relaxed text-slate-700">{r.comment}</p>
                  </div>

                  {r.images?.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {r.images.map((imgUrl, idx) => (
                        <button
                          key={`${r._id}-img-${idx}`}
                          type="button"
                          onClick={() => setLightboxState({ images: r.images, initialIndex: idx, alt: r.title || r.authorName })}
                          className="h-16 w-16 overflow-hidden rounded-lg border border-[#d9e0d5] hover:border-[#234c38]"
                        >
                          <img src={imgUrl} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}

                  {r.sellerReply?.text && (
                    <div className="border-l-2 border-[#234c38] bg-[#f7f8f4] px-3.5 py-2.5 text-xs text-[#1d3026] space-y-1 rounded-r-lg">
                      <div className="font-semibold">
                        {vi ? 'Phản hồi từ xưởng' : 'Workshop response'} · {r.sellerReply.repliedByName}
                      </div>
                      <p className="leading-relaxed text-slate-700">{r.sellerReply.text}</p>
                    </div>
                  )}

                  <div className="pt-1">
                    {(() => {
                      const isOwnReview = Boolean(user?.id && String(r.userId) === String(user.id));
                      return (
                        <button
                          type="button"
                          disabled={isOwnReview}
                          title={isOwnReview ? (vi ? 'Bạn không thể tự bình chọn đánh giá của chính mình' : 'You cannot mark your own review as helpful') : undefined}
                          onClick={() => toggleHelpful(r._id)}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                            r.viewerHelpful
                              ? 'border-[#234c38] bg-[#edf2ea] text-[#1d3026]'
                              : 'border-[#e3e4d9] bg-white text-slate-600 hover:border-[#234c38]/50 hover:text-[#1d3026]'
                          }`}
                        >
                          <ThumbsUp size={12} aria-hidden="true" />
                          {vi ? 'Hữu ích' : 'Helpful'} ({r.helpfulCount || 0})
                        </button>
                      );
                    })()}
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      </div>

      {lightboxState && (
        <ImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.initialIndex}
          alt={lightboxState.alt}
          lang={lang}
          onClose={() => setLightboxState(null)}
        />
      )}
    </section>
  );
}
