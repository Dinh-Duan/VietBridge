import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ExternalLink, HelpCircle, MessageSquareReply, RefreshCw, Star } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { useDialog } from '../../context/DialogContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import ImageLightbox from '../storefront/components/ImageLightbox.jsx';
import TablePagination, { paginateList } from '../../components/TablePagination.jsx';

export default function SellerReviewsPanel() {
  const showToast = useNotice();
  const { confirm } = useDialog();
  const { lang, locale, t } = usePortalLang();
  const [view, setView] = useState('reviews');
  const [reviews, setReviews] = useState([]);
  const [summary, setSummary] = useState({ total: 0, avg: 0, unrepliedCount: 0, repliedCount: 0 });
  const [statusFilter, setStatusFilter] = useState('all');
  const [starFilter, setStarFilter] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');
  const [lightbox, setLightbox] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await apiRequest('/api/products/seller/reviews');
      setReviews(data.reviews || []);
      setSummary(data.summary || { total: 0, avg: 0, unrepliedCount: 0, repliedCount: 0 });
    } catch (err) {
      setLoadError(err.message || 'Failed to load reviews.');
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const submitReply = async (rev) => {
    const text = (drafts[rev._id] ?? rev.sellerReply?.text ?? '').trim();
    if (text.length < 2) {
      showToast(t('Vui lòng nhập nội dung phản hồi ít nhất 2 ký tự.', 'Please enter at least 2 characters for your reply.'), 'error');
      return;
    }
    setSavingId(rev._id);
    try {
      await apiRequest(`/api/products/reviews/${rev._id}/reply`, {
        method: 'PATCH',
        body: { text }
      });
      showToast(t('Đã gửi phản hồi đánh giá tới khách mua.', 'Review reply published.'));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[rev._id];
        return next;
      });
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingId('');
    }
  };

  const deleteReply = async (rev) => {
    const ok = await confirm({
      tone: 'danger',
      title: t('Xóa phản hồi đánh giá?', 'Delete workshop reply?'),
      message: t(
        'Phản hồi của xưởng cho đánh giá này sẽ bị gỡ khỏi trang sản phẩm.',
        'Your workshop reply to this review will be removed from the product page.'
      ),
      confirmLabel: t('Xóa phản hồi', 'Delete reply'),
      cancelLabel: t('Hủy', 'Cancel')
    });
    if (!ok) return;
    setSavingId(rev._id);
    try {
      await apiRequest(`/api/products/reviews/${rev._id}/reply`, { method: 'DELETE' });
      showToast(t('Đã xóa phản hồi.', 'Reply deleted.'));
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingId('');
    }
  };

  const filtered = reviews.filter((r) => {
    if (statusFilter === 'unreplied' && r.sellerReply?.text) return false;
    if (statusFilter === 'replied' && !r.sellerReply?.text) return false;
    if (starFilter > 0 && r.rating !== starFilter) return false;
    return true;
  });

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl flex items-center gap-2">
            <MessageSquareReply className="text-amber-700" /> {t('Đánh giá sản phẩm & Phản hồi', 'Product Reviews & Replies')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t('Điểm trung bình', 'Average rating')} <strong>{summary.avg}/5</strong> · {summary.total}{' '}
            {t('đánh giá', summary.total === 1 ? 'review' : 'reviews')} · {summary.unrepliedCount}{' '}
            {t('chưa phản hồi', 'unreplied')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t('Lọc trạng thái phản hồi', 'Filter reply status')}
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="border rounded-xl px-3 py-2 text-xs font-bold bg-white"
          >
            <option value="all">{t(`Tất cả (${summary.total})`, `All (${summary.total})`)}</option>
            <option value="unreplied">{t(`Chưa phản hồi (${summary.unrepliedCount})`, `Unreplied (${summary.unrepliedCount})`)}</option>
            <option value="replied">{t(`Đã phản hồi (${summary.repliedCount})`, `Replied (${summary.repliedCount})`)}</option>
          </select>
          <select
            aria-label={t('Lọc số sao', 'Filter by rating')}
            value={starFilter}
            onChange={(e) => { setStarFilter(Number(e.target.value)); setPage(1); }}
            className="border rounded-xl px-3 py-2 text-xs font-bold bg-white"
          >
            <option value={0}>{t('Mọi số sao', 'All ratings')}</option>
            {[5, 4, 3, 2, 1].map((s) => (
              <option key={s} value={s}>{s} {t('sao', s === 1 ? 'star' : 'stars')}</option>
            ))}
          </select>
          <button type="button" onClick={load} className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50" aria-label={t('Tải lại', 'Refresh')}>
            <RefreshCw size={16} />
          </button>
        </div>
      </header>

      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold">
        <button type="button" aria-pressed={view === 'reviews'} onClick={() => setView('reviews')} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${view === 'reviews' ? 'bg-amber-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
          <Star size={13} /> {t('Đánh giá', 'Reviews')}
        </button>
        <button type="button" aria-pressed={view === 'qa'} onClick={() => setView('qa')} className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 ${view === 'qa' ? 'bg-amber-700 text-white' : 'text-slate-600 hover:bg-slate-50'}`}>
          <HelpCircle size={13} /> {t('Hỏi đáp sản phẩm', 'Product Q&A')}
        </button>
      </div>

      {view === 'qa' ? <SellerQuestionsSection /> : (
      <div className="space-y-3">
        {loading ? (
          <div className="card-glass p-6 text-sm text-slate-500">{t('Đang tải đánh giá sản phẩm…', 'Loading product reviews…')}</div>
        ) : loadError ? (
          <div role="alert" className="card-glass p-6 text-sm text-rose-800 flex items-center justify-between gap-3">
            <span>{loadError}</span>
            <button type="button" onClick={load} className="rounded-lg bg-rose-700 px-3 py-1.5 font-bold text-white">{t('Thử lại', 'Retry')}</button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="card-glass p-8 text-center text-sm text-slate-500">{t('Không có đánh giá nào khớp bộ lọc.', 'No reviews match the current filter.')}</div>
        ) : (
          paginateList(filtered, page, 10).items.map((r) => {
            const hasReply = Boolean(r.sellerReply?.text);
            const editing = drafts[r._id] !== undefined;
            return (
              <article key={r._id} className="card-glass p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star key={s} size={13} className={s <= r.rating ? 'fill-amber-400 text-amber-500' : 'text-slate-200'} />
                      ))}
                    </span>
                    <strong className="text-sm text-slate-900">{r.productName?.[lang] || r.productName?.vi || r.productName?.en}</strong>
                    {r.productSlug && (
                      <Link to={`/${lang}/products/${r.productSlug}#product-reviews`} className="inline-flex items-center gap-1 text-amber-800 hover:underline font-semibold">
                        {t('Xem SP', 'View product')} <ExternalLink size={12} />
                      </Link>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {r.verifiedPurchase && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-bold text-emerald-700">
                        <CheckCircle2 size={12} /> {t('Đã mua', 'Verified purchase')}
                      </span>
                    )}
                    <span className={`px-2.5 py-0.5 rounded-full font-bold ${hasReply ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {hasReply ? t('Đã phản hồi', 'Replied') : t('Chờ phản hồi', 'Pending reply')}
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-slate-500">
                    <strong className="text-slate-800">{r.authorName}</strong> ({r.country}) · {new Date(r.createdAt).toLocaleDateString(locale)}
                  </div>
                  {r.title && <div className="text-sm font-bold text-slate-900">{r.title}</div>}
                  <p className="text-sm text-slate-700 leading-relaxed">{r.comment}</p>
                </div>

                {r.images?.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {r.images.map((url, idx) => (
                      <button
                        key={`${r._id}-img-${idx}`}
                        type="button"
                        onClick={() => setLightbox({ images: r.images, initialIndex: idx, alt: r.authorName })}
                        className="h-14 w-14 overflow-hidden rounded-lg border border-slate-200 hover:border-amber-600"
                      >
                        <img src={url} alt="" className="h-full w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}

                {hasReply && !editing ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5 text-emerald-950">
                      <div className="font-bold">{t('Phản hồi của xưởng', 'Workshop reply')} ({r.sellerReply.repliedByName}):</div>
                      <p className="text-sm">{r.sellerReply.text}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setDrafts((prev) => ({ ...prev, [r._id]: r.sellerReply.text }))}
                        className="text-xs font-bold text-amber-800 hover:underline"
                      >
                        {t('Chỉnh sửa', 'Edit')}
                      </button>
                      <button
                        type="button"
                        disabled={savingId === r._id}
                        onClick={() => deleteReply(r)}
                        className="text-xs font-bold text-rose-700 hover:underline disabled:opacity-50"
                      >
                        {t('Xóa phản hồi', 'Delete')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <input
                      maxLength={1000}
                      value={drafts[r._id] ?? ''}
                      onChange={(e) => setDrafts((prev) => ({ ...prev, [r._id]: e.target.value }))}
                      placeholder={t('Cảm ơn khách hàng hoặc giải đáp thêm về bảo quản, đóng gói…', 'Thank the buyer or share care and packaging details…')}
                      className="flex-1 min-w-60 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={savingId === r._id}
                      onClick={() => submitReply(r)}
                      className="portal-primary !py-2"
                    >
                      {savingId === r._id ? t('Đang gửi…', 'Sending…') : (hasReply ? t('Lưu phản hồi', 'Save Reply') : t('Gửi phản hồi', 'Send Reply'))}
                    </button>
                    {editing && (
                      <button
                        type="button"
                        onClick={() => setDrafts((prev) => { const n = { ...prev }; delete n[r._id]; return n; })}
                        className="rounded-lg border border-slate-300 px-3 py-2 font-semibold"
                      >
                        {t('Hủy', 'Cancel')}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })
        )}
        <TablePagination page={page} pageSize={10} total={filtered.length} setPage={setPage} loading={loading} unitVi="đánh giá" unitEn="reviews" />
      </div>
      )}

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          initialIndex={lightbox.initialIndex}
          alt={lightbox.alt}
          lang={lang}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}


function SellerQuestionsSection() {
  const showToast = useNotice();
  const { lang, locale, t } = usePortalLang();
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('unanswered');
  const [page, setPage] = useState(1);
  const [drafts, setDrafts] = useState({});
  const [savingId, setSavingId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/api/products/seller/questions');
      setQuestions(data.questions || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const submitAnswer = async (q) => {
    const answer = String(drafts[q._id] ?? q.answer ?? '').trim();
    if (answer.length < 3) {
      showToast(t('Câu trả lời cần ít nhất 3 ký tự.', 'Answers need at least 3 characters.'), 'error');
      return;
    }
    setSavingId(q._id);
    try {
      await apiRequest(`/api/products/questions/${q._id}/answer`, { method: 'PATCH', body: { answer } });
      showToast(t('Đã đăng câu trả lời công khai trên trang sản phẩm.', 'Answer published on the product page.'));
      setDrafts((prev) => { const next = { ...prev }; delete next[q._id]; return next; });
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingId('');
    }
  };

  const unansweredCount = questions.filter((q) => !q.answer).length;
  const visible = questions.filter((q) => (filter === 'unanswered' ? !q.answer : filter === 'answered' ? Boolean(q.answer) : true));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-slate-500">
          {t(`${unansweredCount} câu hỏi chưa trả lời · ${questions.length} tổng`, `${unansweredCount} unanswered · ${questions.length} total`)}
        </p>
        <div className="flex items-center gap-2">
          <select aria-label={t('Lọc câu hỏi', 'Filter questions')} value={filter} onChange={(e) => { setFilter(e.target.value); setPage(1); }} className="border rounded-xl px-3 py-2 text-xs font-bold bg-white">
            <option value="unanswered">{t('Chưa trả lời', 'Unanswered')}</option>
            <option value="answered">{t('Đã trả lời', 'Answered')}</option>
            <option value="all">{t('Tất cả', 'All')}</option>
          </select>
          <button type="button" onClick={load} className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50" aria-label={t('Tải lại', 'Refresh')}>
            <RefreshCw size={16} />
          </button>
        </div>
      </div>
      {loading ? (
        <div className="card-glass p-6 text-sm text-slate-500">{t('Đang tải câu hỏi…', 'Loading questions…')}</div>
      ) : visible.length === 0 ? (
        <div className="card-glass p-8 text-center text-sm text-slate-500">{t('Không có câu hỏi nào khớp bộ lọc.', 'No questions match the current filter.')}</div>
      ) : paginateList(visible, page, 10).items.map((q) => {
        const product = q.productId || {};
        const productName = product.name?.[lang] || product.name?.vi || product.name?.en || '—';
        const editing = drafts[q._id] !== undefined;
        return (
          <article key={q._id} className="card-glass p-5 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm text-slate-900">{productName}</strong>
                {product.slug && (
                  <Link to={`/${lang}/products/${product.slug}#product-qa`} className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:underline">
                    {t('Xem SP', 'View product')} <ExternalLink size={12} />
                  </Link>
                )}
              </div>
              <span className={`px-2.5 py-0.5 rounded-full font-bold ${q.answer ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                {q.answer ? t('Đã trả lời', 'Answered') : t('Chờ trả lời', 'Awaiting answer')}
              </span>
            </div>
            <div className="text-slate-500">
              <strong className="text-slate-800">{q.askerName}</strong> · {new Date(q.createdAt).toLocaleDateString(locale)}
            </div>
            <p className="text-sm text-slate-800">{q.question}</p>
            {q.answer && !editing ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex flex-wrap items-start justify-between gap-2">
                <p className="text-sm text-emerald-950">{q.answer}</p>
                <button type="button" onClick={() => setDrafts((prev) => ({ ...prev, [q._id]: q.answer }))} className="text-xs font-bold text-amber-800 hover:underline">
                  {t('Chỉnh sửa', 'Edit')}
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <input
                  aria-label={t('Câu trả lời', 'Answer')}
                  maxLength={1200}
                  value={drafts[q._id] ?? ''}
                  onChange={(e) => setDrafts((prev) => ({ ...prev, [q._id]: e.target.value }))}
                  placeholder={t('Trả lời công khai về chất liệu, kích thước, thời gian giao…', 'Public answer about materials, size, lead time…')}
                  className="flex-1 min-w-60 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
                <button type="button" disabled={savingId === q._id} onClick={() => submitAnswer(q)} className="portal-primary !py-2">
                  {savingId === q._id ? t('Đang gửi…', 'Sending…') : t('Đăng trả lời', 'Publish answer')}
                </button>
                {editing && (
                  <button type="button" onClick={() => setDrafts((prev) => { const n = { ...prev }; delete n[q._id]; return n; })} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold">
                    {t('Hủy', 'Cancel')}
                  </button>
                )}
              </div>
            )}
          </article>
        );
      })}
      <TablePagination page={page} pageSize={10} total={visible.length} setPage={setPage} loading={loading} unitVi="câu hỏi" unitEn="questions" />
    </div>
  );
}
