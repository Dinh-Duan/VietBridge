import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Star } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';

export default function ProductReviews({ productSlug }) {
  const { user, lang, showToast } = useStorefront();
  const vi = lang === 'vi';
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({ avg: 0, count: 0 });
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(5);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest(`/api/products/${encodeURIComponent(productSlug)}/reviews`);
      setReviews(data.reviews || []);
      setSummary(data.summary || { avg: 0, count: 0 });
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, [productSlug]);

  useEffect(() => {
    loadReviews();
  }, [loadReviews]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setSubmitting(true);
    try {
      const data = await apiRequest(`/api/products/${encodeURIComponent(productSlug)}/reviews`, {
        method: 'POST',
        body: { rating, title, comment }
      });
      setSummary(data.summary || summary);
      setTitle('');
      setComment('');
      showToast(vi ? 'Đã gửi đánh giá sản phẩm!' : 'Review submitted!');
      await loadReviews();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-5">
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
              <button type="submit" disabled={submitting} className="shop-button w-full">
                {submitting ? (vi ? 'Đang gửi…' : 'Submitting…') : (vi ? 'Gửi đánh giá' : 'Submit review')}
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-7 space-y-3">
          {loading ? (
            <p className="shop-panel p-6 text-sm text-slate-500">{vi ? 'Đang tải đánh giá…' : 'Loading reviews…'}</p>
          ) : reviews.length === 0 ? (
            <p className="shop-panel p-6 text-sm text-slate-500">{vi ? 'Chưa có đánh giá nào. Hãy là người đầu tiên!' : 'No reviews yet. Be the first to review!'}</p>
          ) : (
            reviews.map((r) => (
              <article key={r._id} className="shop-panel p-4 space-y-2">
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
                <div className="text-[11px] text-slate-400">
                  {new Date(r.createdAt).toLocaleDateString(vi ? 'vi-VN' : 'en-US', { dateStyle: 'medium' })}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
