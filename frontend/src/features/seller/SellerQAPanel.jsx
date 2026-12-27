import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, MessageCircleQuestion, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';

export default function SellerQAPanel() {
  const showToast = useNotice();
  const [questions, setQuestions] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});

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

  const reply = async (q) => {
    const answer = (drafts[q._id] || '').trim();
    if (answer.length < 2) return;
    try {
      await apiRequest(`/api/products/questions/${q._id}/answer`, {
        method: 'PATCH',
        body: { answer }
      });
      showToast('Đã gửi câu trả lời tới khách hàng!');
      setDrafts((prev) => ({ ...prev, [q._id]: '' }));
      load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const filtered = questions.filter((q) => {
    if (filter === 'unanswered') return !q.answer;
    if (filter === 'answered') return Boolean(q.answer);
    return true;
  });

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl flex items-center gap-2">
            <MessageCircleQuestion className="text-amber-700" /> Hỏi & Đáp khách hàng (Q&A)
          </h1>
          <p className="text-xs text-slate-500 mt-1">Giải đáp trực tiếp câu hỏi về chất liệu, đóng gói xuất khẩu và đặt sỉ.</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="border rounded-xl px-3 py-2 text-xs font-bold bg-white">
            <option value="all">Tất cả ({questions.length})</option>
            <option value="unanswered">Chưa trả lời ({questions.filter((q) => !q.answer).length})</option>
            <option value="answered">Đã trả lời ({questions.filter((q) => q.answer).length})</option>
          </select>
          <button type="button" onClick={load} className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50" aria-label="Tải lại">
            <RefreshCw size={16} />
          </button>
        </div>
      </header>

      <div className="space-y-3">
        {loading ? (
          <div className="card-glass p-6 text-sm text-slate-500">Đang tải hộp thư Q&A…</div>
        ) : filtered.length === 0 ? (
          <div className="card-glass p-8 text-center text-sm text-slate-500">Chưa có câu hỏi nào ở mục này.</div>
        ) : (
          filtered.map((q) => (
            <article key={q._id} className="card-glass p-5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <strong className="text-sm text-slate-900">{q.productName?.vi || q.productName?.en}</strong>
                  {q.productSlug && (
                    <Link to={`/vi/products/${q.productSlug}`} className="inline-flex items-center gap-1 text-amber-800 hover:underline font-semibold">
                      Xem SP <ExternalLink size={12} />
                    </Link>
                  )}
                </div>
                <span className={`px-2.5 py-0.5 rounded-full font-bold ${q.answer ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                  {q.answer ? 'Đã trả lời' : 'Chờ phản hồi'}
                </span>
              </div>
              <div className="text-sm text-slate-800">
                <strong>Hỏi ({q.askerName}):</strong> {q.question}
              </div>
              {q.answer ? (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-emerald-950">
                  <strong>Trả lời ({q.answeredByName}):</strong> {q.answer}
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <input
                    value={drafts[q._id] || ''}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [q._id]: e.target.value }))}
                    placeholder="Nhập câu trả lời cho khách hàng…"
                    className="flex-1 min-w-56 border border-slate-300 rounded-lg px-3 py-2 bg-white"
                  />
                  <button type="button" onClick={() => reply(q)} className="portal-primary !py-2">Gửi trả lời</button>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
