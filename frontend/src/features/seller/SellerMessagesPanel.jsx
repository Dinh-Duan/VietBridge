import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { MessageCircle, RefreshCw, Send } from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import { apiRequest, getFallbackProductImage } from '../../utils/api.js';

export default function SellerMessagesPanel() {
  const { user } = useAuth();
  const showToast = useNotice();
  const { lang, locale, t } = usePortalLang();
  const [searchParams, setSearchParams] = useSearchParams();
  const targetConvId = searchParams.get('conversationId') || '';

  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(targetConvId);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const activeConvRef = useRef(activeConvId);
  const bottomRef = useRef(null);

  useEffect(() => {
    activeConvRef.current = activeConvId;
  }, [activeConvId]);

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiRequest('/api/messages/conversations');
      setConversations(data.conversations || []);
      return data.conversations || [];
    } catch (err) {
      showToast(err.message, 'error');
      return [];
    } finally {
      setLoadingList(false);
    }
  }, [showToast]);

  const loadThread = useCallback(async (convId) => {
    if (!convId) return;
    setLoadingThread(true);
    try {
      const data = await apiRequest(`/api/messages/conversations/${encodeURIComponent(convId)}`);
      setActiveConv(data.conversation);
      setMessages(data.messages || []);
      setConversations((prev) =>
        prev.map((c) => (String(c._id) === String(convId) ? { ...c, unreadCount: 0 } : c))
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingThread(false);
    }
  }, [showToast]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const list = await loadConversations();
      if (cancelled) return;
      const initialId = targetConvId || (list[0]?._id ? String(list[0]._id) : '');
      if (initialId) {
        setActiveConvId(initialId);
        await loadThread(initialId);
      }
    })();
    return () => { cancelled = true; };
  }, [targetConvId, loadConversations, loadThread]);

  useEffect(() => {
    if (!user) return undefined;
    const socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('realtime:connected', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('chat:message', ({ conversationId, message }) => {
      if (!message?._id) return;
      if (String(conversationId) === String(activeConvRef.current)) {
        setMessages((prev) => (prev.some((m) => String(m._id) === String(message._id)) ? prev : [...prev, message]));
        if (message.senderRole !== 'seller') {
          apiRequest(`/api/messages/conversations/${encodeURIComponent(conversationId)}/read`, { method: 'PATCH' }).catch(() => {});
        }
      }
      loadConversations();
    });
    return () => {
      socket.disconnect();
    };
  }, [user, loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const selectConversation = (convId) => {
    const id = String(convId);
    setActiveConvId(id);
    setSearchParams({ conversationId: id }, { replace: true });
    loadThread(id);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    if (!activeConvId || !draft.trim() || sending) return;
    setSending(true);
    try {
      const res = await apiRequest(`/api/messages/conversations/${encodeURIComponent(activeConvId)}/messages`, {
        method: 'POST',
        body: { body: draft.trim() }
      });
      setMessages((prev) => (prev.some((m) => String(m._id) === String(res.message._id)) ? prev : [...prev, res.message]));
      setDraft('');
      await loadConversations();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl flex items-center gap-2">
            <MessageCircle className="text-[#944320]" /> {t('Tin nhắn trực tiếp với khách hàng', 'Direct Buyer Messages')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {socketConnected ? t('Trực tuyến · Tin nhắn đồng bộ tức thì', 'Online · Messages sync in real time') : t('Đang đồng bộ hội thoại…', 'Syncing conversations…')}
            {totalUnread > 0 ? ` · ${totalUnread} ${t('tin nhắn chưa đọc', totalUnread === 1 ? 'unread message' : 'unread messages')}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => { loadConversations(); if (activeConvId) loadThread(activeConvId); }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold hover:bg-slate-50"
        >
          <RefreshCw size={14} /> {t('Làm mới', 'Refresh')}
        </button>
      </header>

      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] items-stretch">
        <aside className="card-glass flex flex-col overflow-hidden max-h-[36rem]">
          <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-800">
            {t('Hội thoại khách mua', 'Buyer Conversations')} ({conversations.length})
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loadingList ? (
              <p className="p-4 text-xs text-slate-500">{t('Đang tải danh sách…', 'Loading conversations…')}</p>
            ) : conversations.length === 0 ? (
              <p className="p-5 text-xs text-slate-500">
                {t(
                  'Chưa có khách hàng nào nhắn tin trực tiếp cho xưởng. Khi khách nhắn từ trang sản phẩm hoặc trang xưởng, hội thoại sẽ hiển thị ngay tại đây.',
                  'No direct buyer messages yet. When a buyer messages you from a product or workshop page, the conversation will appear here.'
                )}
              </p>
            ) : (
              conversations.map((c) => {
                const selected = String(c._id) === String(activeConvId);
                return (
                  <button
                    key={c._id}
                    type="button"
                    onClick={() => selectConversation(c._id)}
                    className={`w-full px-4 py-3 text-left transition ${
                      selected ? 'bg-amber-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="truncate text-sm text-slate-900">{c.partnerName}</strong>
                      {c.unreadCount > 0 && (
                        <span className="rounded-full bg-amber-700 px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">{t('Thị trường', 'Market')}: {c.partnerSubtitle}</div>
                    {c.lastMessageText && (
                      <p className="mt-1 truncate text-xs text-slate-600">{c.lastMessageText}</p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section className="card-glass flex flex-col overflow-hidden min-h-[28rem] max-h-[36rem]">
          {!activeConv ? (
            <div className="grid flex-1 place-items-center p-8 text-center text-sm text-slate-500">
              {t('Chọn một cuộc trò chuyện bên trái để trả lời khách hàng.', 'Select a conversation on the left to reply to a buyer.')}
            </div>
          ) : (
            <>
              <header className="flex items-center justify-between gap-2 border-b border-slate-200 bg-amber-50/40 px-5 py-3">
                <div>
                  <div className="font-bold text-slate-900">{activeConv.partnerName}</div>
                  <div className="text-xs text-slate-500">{t('Khách quốc tế', 'International Buyer')} · {activeConv.partnerSubtitle}</div>
                </div>
              </header>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
                {loadingThread ? (
                  <p className="py-6 text-center text-xs text-slate-500">{t('Đang tải lịch sử tin nhắn…', 'Loading message history…')}</p>
                ) : messages.length === 0 ? (
                  <p className="py-6 text-center text-xs text-slate-500">{t('Chưa có tin nhắn nào trong hội thoại này.', 'No messages in this conversation yet.')}</p>
                ) : (
                  messages.map((m) => {
                    const isMine = String(m.senderId) === String(user?.id || user?._id);
                    return (
                      <div key={m._id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                            isMine
                              ? 'bg-[#944320] text-white rounded-br-sm'
                              : 'bg-white border border-slate-200 text-slate-800 rounded-bl-sm'
                          }`}
                        >
                          {m.productRef?.slug && (
                            <Link
                              to={`/${lang}/products/${m.productRef.slug}`}
                              className={`mb-2 flex items-center gap-2.5 rounded-xl p-2 text-xs ${
                                isMine ? 'bg-white/15 text-white' : 'bg-amber-50 text-slate-900 hover:bg-amber-100'
                              }`}
                            >
                              <img
                                src={m.productRef.image || getFallbackProductImage()}
                                alt=""
                                className="h-10 w-10 rounded-md object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="truncate font-bold">
                                  {lang === 'vi'
                                    ? (m.productRef.nameVi || m.productRef.nameEn)
                                    : (m.productRef.nameEn || m.productRef.nameVi)}
                                </div>
                                <div className="opacity-85">${Number(m.productRef.priceUSD || 0).toFixed(2)} USD</div>
                              </div>
                            </Link>
                          )}
                          <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                        </div>
                        <span className="mt-1 text-[10px] text-slate-400">
                          {m.senderName} · {new Date(m.createdAt).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-slate-200 bg-white p-3">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={t('Nhập tin nhắn phản hồi khách hàng…', 'Type a reply to the buyer…')}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-amber-700"
                  maxLength={2000}
                />
                <button type="submit" disabled={sending || !draft.trim()} className="portal-primary !py-2 shrink-0">
                  <Send size={15} /> {t('Gửi', 'Send')}
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
