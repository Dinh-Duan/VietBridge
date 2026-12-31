import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { apiRequest } from '../../../utils/api.js';

export default function NotificationBell({ lang = 'vi' }) {
  const vi = lang === 'vi';
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const root = useRef(null);
  const button = useRef(null);
  const panel = useRef(null);
  const panelId = useId();
  const { pathname, search } = useLocation();

  const loadNotifications = useCallback(async () => {
    try {
      const data = await apiRequest('/api/notifications');
      setItems(data.notifications || []);
      setUnread(data.unreadCount || 0);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
    const id = setInterval(loadNotifications, 45_000);
    return () => clearInterval(id);
  }, [loadNotifications]);

  useEffect(() => {
    setOpen(false);
  }, [pathname, search]);

  useLayoutEffect(() => {
    if (!open) return;
    const position = () => {
      if (!button.current || !panel.current) return;
      const anchor = button.current.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = document.documentElement.clientHeight;
      if (anchor.bottom <= 0 || anchor.top >= viewportHeight) {
        setOpen(false);
        return;
      }
      const gutter = 12;
      const width = Math.min(320, viewportWidth - gutter * 2);
      const below = viewportHeight - anchor.bottom - gutter * 2;
      const above = anchor.top - gutter * 2;
      const flip = below < 220 && above > below;
      Object.assign(panel.current.style, {
        width: `${width}px`,
        left: `${Math.max(gutter, Math.min(anchor.right - width, viewportWidth - width - gutter))}px`,
        top: flip ? 'auto' : `${anchor.bottom + gutter}px`,
        bottom: flip ? `${viewportHeight - anchor.top + gutter}px` : 'auto',
        maxHeight: `${Math.max(0, flip ? above : below)}px`
      });
    };
    const outside = (event) => {
      if (!root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onScroll = (event) => {
      if (event.target instanceof Node && panel.current?.contains(event.target)) return;
      position();
    };
    position();
    window.addEventListener('resize', position);
    window.addEventListener('scroll', onScroll, true);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const markRead = async (n) => {
    setOpen(false);
    if (!n.isRead) {
      await apiRequest(`/api/notifications/${n._id}/read`, { method: 'PATCH' }).then(loadNotifications).catch(() => {});
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      if (panel.current?.contains(document.activeElement)) button.current?.focus();
      await loadNotifications();
    } catch {
      setLoadError(true);
    }
  };

  return (
    <div ref={root} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        aria-label={vi ? 'Thông báo' : 'Notifications'}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className="relative grid size-10 place-items-center rounded-lg text-[#1d3026] hover:bg-[#edf2ea]"
      >
        <Bell size={19} aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div ref={panel} id={panelId} className="fixed z-50 flex flex-col overflow-hidden rounded-xl border border-[#e3e4d9] bg-white shadow-lg">
          <div className="flex items-center justify-between border-b bg-[#f7f8f4] px-3.5 py-2.5 text-xs">
            <strong className="text-slate-900">{vi ? 'Thông báo' : 'Notifications'} ({unread})</strong>
            {unread > 0 && (
              <button type="button" onClick={markAllRead} className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline">
                <CheckCheck size={13} /> {vi ? 'Đọc hết' : 'Mark all'}
              </button>
            )}
          </div>
          <div className="min-h-0 max-h-80 overflow-y-auto divide-y divide-slate-100">
            {loadError && (
              <p role="alert" className="p-3 text-xs text-slate-700">
                {vi ? 'Chưa cập nhật được thông báo.' : 'Notifications could not be refreshed.'}{' '}
                <button type="button" className="font-semibold underline" onClick={loadNotifications}>{vi ? 'Thử lại' : 'Retry'}</button>
              </p>
            )}
            {items.length === 0 && !loadError ? (
              <p className="p-5 text-center text-xs text-slate-500">{vi ? 'Chưa có thông báo nào.' : 'No notifications yet.'}</p>
            ) : (
              items.map((n) => (
                <div key={n._id} className={`p-3 text-xs transition ${n.isRead ? 'bg-white' : 'bg-emerald-50/60'}`}>
                  {n.link ? (
                    <Link to={n.link} onClick={() => markRead(n)} className="block space-y-0.5">
                      <div className="font-bold text-slate-900">{n.title}</div>
                      <div className="text-slate-600 line-clamp-2">{n.message}</div>
                      <div className="text-[10px] text-slate-400">{new Date(n.createdAt).toLocaleString(vi ? 'vi-VN' : 'en-US')}</div>
                    </Link>
                  ) : (
                    <button type="button" onClick={() => { button.current?.focus(); markRead(n); }} className="w-full text-left space-y-0.5">
                      <div className="font-bold text-slate-900">{n.title}</div>
                      <div className="text-slate-600 line-clamp-2">{n.message}</div>
                      <div className="text-[10px] text-slate-400">{new Date(n.createdAt).toLocaleString(vi ? 'vi-VN' : 'en-US')}</div>
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
