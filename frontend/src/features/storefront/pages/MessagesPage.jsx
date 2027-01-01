import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { MessageCircle, Send, Store, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest, getFallbackProductImage } from '../../../utils/api.js';

export default function MessagesPage() {
  const { user, lang, formatPrice, showToast } = useStorefront();
  const vi = lang === 'vi';
  const prefix = `/${lang}`;
  const [searchParams, setSearchParams] = useSearchParams();
  const targetSellerId = searchParams.get('sellerId') || '';
  const targetProductId = searchParams.get('productId') || '';
  const targetConvId = searchParams.get('conversationId') || '';

  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(targetConvId);
  const [activeConv, setActiveConv] = useState(null);
  const [messages, setMessages] = useState([]);
  const [attachedProduct, setAttachedProduct] = useState(null);
  const [draft, setDraft] = useState('');
  const [loadingList, setLoadingList] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const bottomRef = useRef(null);
  const activeConvRef = useRef(activeConvId);

  useEffect(() => {
    activeConvRef.current = activeConvId;
  }, [activeConvId]);

  const loadConversations = useCallback(async () => {
    try {
      const data = await apiRequest('/api/messages/conversations');
      setConversations(data.conversations || []);
      return data.conversations || [];
    } catch {
      setConversations([]);
      return [];
    } finally {
      setLoadingList(false);
    }
  }, []);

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
      window.dispatchEvent(new Event('vb:messages-read'));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoadingThread(false);
    }
  }, [showToast]);

  // Bootstrap: load list & auto-open conversation if ?sellerId=... or ?conversationId=...
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      const list = await loadConversations();
      if (cancelled) return;
      if (targetSellerId) {
        try {
          const opened = await apiRequest('/api/messages/conversations', {
            method: 'POST',
            body: { sellerId: targetSellerId, ...(targetProductId ? { productId: targetProductId } : {}) }
          });
          if (cancelled) return;
          if (opened.productContext) setAttachedProduct(opened.productContext);
          const convId = String(opened.conversation._id);
          setActiveConvId(convId);
          setSearchParams({ conversationId: convId }, { replace: true });
          await loadConversations();
          await loadThread(convId);
          return;
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
      const initialId = targetConvId || (list[0]?._id ? String(list[0]._id) : '');
      if (initialId) {
        setActiveConvId(initialId);
        await loadThread(initialId);
      }
    })();
    return () => { cancelled = true; };
  }, [user, targetSellerId, targetProductId, targetConvId, loadConversations, loadThread, setSearchParams, showToast]);

  // Realtime Socket.IO listener for incoming chat messages
  useEffect(() => {
    if (!user) return undefined;
    const socket = io({ withCredentials: true, transports: ['websocket', 'polling'] });
    socket.on('realtime:connected', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('chat:message', ({ conversationId, message }) => {
      if (!message?._id) return;
      if (String(conversationId) === String(activeConvRef.current)) {
        setMessages((prev) => (prev.some((m) => String(m._id) === String(message._id)) ? prev : [...prev, message]));
        if (message.senderRole !== 'customer') {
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

  const handleSelectConversation = (convId) => {
    const id = String(convId);
    setActiveConvId(id);
    setAttachedProduct(null);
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
        body: {
          body: draft.trim(),
          ...(attachedProduct?.productId ? { productId: attachedProduct.productId } : {})
        }
      });
      setMessages((prev) => (prev.some((m) => String(m._id) === String(res.message._id)) ? prev : [...prev, res.message]));
      setDraft('');
      setAttachedProduct(null);
      await loadConversations();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSending(false);
    }
  };

  if (!user) {
    return (
      <div className="shop-container py-14 text-center space-y-5">
        <h1 className="shop-title text-4xl">{vi ? 'Tin nhắn với xưởng' : 'Workshop messages'}</h1>
        <p className="text-sm text-slate-600">
          {vi ? 'Đăng nhập để trao đổi trực tiếp 1-1 với xưởng về đóng gói, tùy chỉnh và giao vận quốc tế.' : 'Sign in to chat 1-on-1 directly with Vietnamese workshops about packing, customization, and export shipping.'}
        </p>
        <Link
          to={`${prefix}/auth`}
          state={{ from: `${prefix}/messages${searchParams.toString() ? `?${searchParams.toString()}` : ''}` }}
          className="shop-button"
        >
          {vi ? 'Đăng nhập để nhắn tin' : 'Sign in to chat'}
        </Link>
      </div>
    );
  }

  return (
    <div className="shop-container py-8 sm:py-10 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="shop-title text-3xl sm:text-4xl flex items-center gap-2.5">
            <MessageCircle size={30} className="text-brand-800" />
            {vi ? 'Tin nhắn trực tiếp với xưởng' : 'Direct workshop chat'}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {socketConnected
              ? (vi ? 'Trực tuyến · Tin nhắn đồng bộ tức thì' : 'Online · Messages sync live')
              : (vi ? 'Đang đồng bộ hội thoại…' : 'Syncing conversations…')}
          </p>
        </div>
        <Link to={`${prefix}/workshops`} className="shop-button-outline text-xs">
          <Store size={15} /> {vi ? 'Tìm thêm xưởng' : 'Browse workshops'}
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] items-stretch">
        {/* Conversation List */}
        <aside className="shop-panel flex flex-col overflow-hidden max-h-[36rem]">
          <div className="border-b border-[#e3e4d9] px-4 py-3 text-sm font-semibold text-slate-800">
            {vi ? `Hội thoại (${conversations.length})` : `Conversations (${conversations.length})`}
          </div>
          <div className="flex-1 overflow-y-auto divide-y divide-[#eceee4]">
            {loadingList ? (
              <p className="p-4 text-xs text-slate-500">{vi ? 'Đang tải…' : 'Loading…'}</p>
            ) : conversations.length === 0 ? (
              <div className="p-5 text-xs text-slate-500 space-y-3">
                <p>{vi ? 'Bạn chưa có cuộc trò chuyện nào với xưởng.' : 'No workshop conversations yet.'}</p>
                <Link to={`${prefix}/workshops`} className="font-bold text-brand-800 hover:underline inline-block">
                  {vi ? 'Chọn một xưởng để bắt đầu →' : 'Visit a workshop to start chatting →'}
                </Link>
              </div>
            ) : (
              conversations.map((c) => {
                const selected = String(c._id) === String(activeConvId);
                return (
                  <button
                    key={c._id}
                    type="button"
                    onClick={() => handleSelectConversation(c._id)}
                    className={`w-full px-4 py-3 text-left transition ${
                      selected ? 'bg-[#edf2ea]' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="truncate text-sm text-slate-900">{c.partnerName}</strong>
                      {c.unreadCount > 0 && (
                        <span className="rounded-full bg-[#234332] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500">{c.partnerSubtitle}</div>
                    {c.lastMessageText && (
                      <p className="mt-1 truncate text-xs text-slate-600">{c.lastMessageText}</p>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Active Chat Thread */}
        <section className="shop-panel flex flex-col overflow-hidden min-h-[28rem] max-h-[36rem]">
          {!activeConv ? (
            <div className="grid flex-1 place-items-center p-8 text-center text-sm text-slate-500">
              <div className="space-y-2">
                <MessageCircle size={32} className="mx-auto text-brand-700 opacity-60" />
                <p>{vi ? 'Chọn một xưởng bên trái hoặc bấm "Nhắn tin cho xưởng" ở trang sản phẩm.' : 'Select a workshop on the left or click "Message workshop" on any product.'}</p>
              </div>
            </div>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e3e4d9] bg-[#f7f8f4] px-5 py-3">
                <div>
                  <Link to={`${prefix}/workshops/${activeConv.sellerId}`} className="font-bold text-slate-900 hover:text-brand-800 hover:underline">
                    {activeConv.partnerName}
                  </Link>
                  <div className="text-xs text-slate-500">{activeConv.partnerSubtitle}, Vietnam</div>
                </div>
                <Link to={`${prefix}/workshops/${activeConv.sellerId}`} className="text-xs font-bold text-brand-800 hover:underline">
                  {vi ? 'Xem gian hàng xưởng →' : 'Visit workshop →'}
                </Link>
              </header>

              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#fcfcf9]">
                {loadingThread ? (
                  <p className="text-center text-xs text-slate-500 py-6">{vi ? 'Đang tải tin nhắn…' : 'Loading messages…'}</p>
                ) : messages.length === 0 ? (
                  <p className="text-center text-xs text-slate-500 py-8">
                    {vi ? 'Hãy gửi lời chào hoặc hỏi xưởng về quy cách đóng gói, thời gian giao hàng quốc tế.' : 'Say hello or ask the workshop about export packaging, customization, or lead times.'}
                  </p>
                ) : (
                  messages.map((m) => {
                    const isMine = String(m.senderId) === String(user.id || user._id);
                    return (
                      <div key={m._id} className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}>
                        <div
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                            isMine
                              ? 'bg-[#234332] text-white rounded-br-sm'
                              : 'bg-white border border-[#e3e4d9] text-slate-800 rounded-bl-sm'
                          }`}
                        >
                          {m.productRef?.slug && (
                            <Link
                              to={`${prefix}/products/${m.productRef.slug}`}
                              className={`mb-2 flex items-center gap-2.5 rounded-xl p-2 text-xs ${
                                isMine ? 'bg-white/10 text-white hover:bg-white/15' : 'bg-[#f4f7f1] text-slate-800 hover:bg-[#e7ecdf]'
                              }`}
                            >
                              <img
                                src={m.productRef.image || getFallbackProductImage()}
                                alt=""
                                className="h-10 w-10 rounded-md object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="truncate font-bold">{vi ? m.productRef.nameVi : m.productRef.nameEn}</div>
                                <div className="opacity-85">{formatPrice(m.productRef.priceUSD)}</div>
                              </div>
                            </Link>
                          )}
                          <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                        </div>
                        <span className="mt-1 text-[10px] text-slate-400">
                          {m.senderName} · {new Date(m.createdAt).toLocaleTimeString(vi ? 'vi-VN' : 'en-US', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={bottomRef} />
              </div>

              {attachedProduct && (
                <div className="flex items-center justify-between gap-2 border-t border-[#e3e4d9] bg-[#f4f7f1] px-4 py-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <img src={attachedProduct.image || getFallbackProductImage()} alt="" className="h-9 w-9 rounded object-cover shrink-0" />
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-900">{vi ? attachedProduct.nameVi : attachedProduct.nameEn}</div>
                      <div className="text-slate-600">{formatPrice(attachedProduct.priceUSD)}</div>
                    </div>
                  </div>
                  <button type="button" onClick={() => setAttachedProduct(null)} className="p-1 text-slate-500 hover:text-slate-800" aria-label={vi ? 'Bỏ sản phẩm đính kèm' : 'Remove attached product'}>
                    <X size={15} />
                  </button>
                </div>
              )}

              {activeConv?.partnerActive === false ? (
                <div className="border-t border-amber-200 bg-amber-50 px-4 py-3 text-center text-xs font-medium text-amber-900">
                  {vi ? 'Tài khoản xưởng hiện tạm ngừng hoạt động. Không thể gửi thêm tin nhắn.' : 'This workshop account is currently inactive. New messages are disabled.'}
                </div>
              ) : (
                <form onSubmit={handleSend} className="flex items-center gap-2 border-t border-[#e3e4d9] bg-white p-3">
                  <input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder={vi ? 'Nhập tin nhắn cho xưởng…' : 'Write a message to the workshop…'}
                    className="shop-field flex-1"
                    maxLength={2000}
                  />
                  <button type="submit" disabled={sending || !draft.trim()} className="shop-button shrink-0">
                    <Send size={15} /> {vi ? 'Gửi' : 'Send'}
                  </button>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
