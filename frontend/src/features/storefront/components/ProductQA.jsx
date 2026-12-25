import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircleQuestion, Send } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { apiRequest } from '../../../utils/api.js';

export default function ProductQA({ productSlug }) {
  const { lang, showToast } = useStorefront();
  const { user } = useAuth();
  const vi = lang === 'vi';
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newQ, setNewQ] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [answerDrafts, setAnswerDrafts] = useState({});

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest(`/api/products/${encodeURIComponent(productSlug)}/questions`);
      setQuestions(data.questions || []);
    } catch {
      setQuestions([]);
    } finally {
      setLoading(false);
    }
  }, [productSlug]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const askQuestion = async (e) => {
    e.preventDefault();
    if (newQ.trim().length < 4) return;
    setSubmitting(true);
    try {
      await apiRequest(`/api/products/${encodeURIComponent(productSlug)}/questions`, {
        method: 'POST',
        body: { question: newQ.trim() }
      });
      setNewQ('');
      showToast(vi ? 'Đã gửi câu hỏi tới xưởng!' : 'Question sent to the workshop!');
      await loadQuestions();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const submitAnswer = async (questionId) => {
    const answer = (answerDrafts[questionId] || '').trim();
    if (!answer) return;
    try {
      await apiRequest(`/api/products/questions/${questionId}/answer`, {
        method: 'PATCH',
        body: { answer }
      });
      setAnswerDrafts((prev) => ({ ...prev, [questionId]: '' }));
      showToast(vi ? 'Đã trả lời câu hỏi.' : 'Answer posted.');
      await loadQuestions();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <MessageCircleQuestion className="text-brand-700" size={24} />
        <h2 className="shop-title text-2xl sm:text-3xl">{vi ? 'Hỏi & Đáp cùng xưởng' : 'Product Q&A'}</h2>
        <span className="text-xs text-slate-500">({questions.length})</span>
      </div>

      <div className="shop-panel p-5 space-y-4">
        {user ? (
          <form onSubmit={askQuestion} className="flex flex-col sm:flex-row gap-2">
            <input
              required
              minLength={4}
              value={newQ}
              onChange={(e) => setNewQ(e.target.value)}
              placeholder={vi ? 'Đặt câu hỏi về chất liệu, đóng gói, chứng từ, đặt sỉ…' : 'Ask about materials, export packing, customs or bulk orders…'}
              className="shop-field flex-1"
            />
            <button type="submit" disabled={submitting} className="shop-button shrink-0">
              <Send size={15} /> {vi ? 'Gửi câu hỏi' : 'Ask'}
            </button>
          </form>
        ) : (
          <p className="text-sm text-slate-600">
            <Link to={`/${lang}/auth`} className="font-bold text-brand-800 hover:underline">{vi ? 'Đăng nhập' : 'Sign in'}</Link>
            {vi ? ' để đặt câu hỏi trực tiếp cho xưởng.' : ' to ask the workshop a question.'}
          </p>
        )}

        {loading ? (
          <p className="text-sm text-slate-500">{vi ? 'Đang tải…' : 'Loading…'}</p>
        ) : questions.length === 0 ? (
          <p className="text-sm text-slate-500">{vi ? 'Chưa có câu hỏi nào cho sản phẩm này.' : 'No questions yet.'}</p>
        ) : (
          <div className="divide-y divide-[#eceee4]">
            {questions.map((q) => (
              <div key={q._id} className="py-3 space-y-2 text-sm">
                <div>
                  <strong className="text-slate-900">Q: {q.question}</strong>
                  <span className="ml-2 text-xs text-slate-400">— {q.askerName}</span>
                </div>
                {q.answer ? (
                  <p className="rounded-lg bg-[#f4f7f1] px-3 py-2 text-xs text-[#1d3026]">
                    <strong>A ({q.answeredByName}):</strong> {q.answer}
                  </p>
                ) : user && ['seller', 'admin'].includes(user.role) ? (
                  <div className="flex gap-2">
                    <input
                      value={answerDrafts[q._id] || ''}
                      onChange={(e) => setAnswerDrafts((prev) => ({ ...prev, [q._id]: e.target.value }))}
                      placeholder={vi ? 'Trả lời khách hàng…' : 'Reply to buyer…'}
                      className="shop-field !min-h-9 text-xs"
                    />
                    <button type="button" onClick={() => submitAnswer(q._id)} className="shop-button !py-1.5 text-xs">
                      {vi ? 'Trả lời' : 'Reply'}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs italic text-slate-400">{vi ? 'Đang chờ xưởng phản hồi…' : 'Awaiting workshop reply…'}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
