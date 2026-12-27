import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { apiRequest } from '../../../utils/api.js';

export default function NotificationBell({ lang = 'vi' }) {
  const vi = lang === 'vi';
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await apiRequest('/api/notifications');
      setItems(data.notifications || []);
      setUnread(data.unreadCount || 0);
    } catch {
      // non-blocking
    }
  }, []);

  useEffect(() => {
    loadNotifications();
    const id = setInterval(loadNotifications, 45_000);
    return () => clearInterval(id);
  }, [loadNotifications]);

  const markRead = async (n) => {
    if (!n.isRead) {
      await apiRequest(`/api/notifications/${n._id}/read`, { method: 'PATCH' }).catch(() => {});
      setItems((prev) => prev.map((x) => (x._id === n._id ? { ...x, isRead: true } : x)));
      setUnread((c) => Math.max(0, c - 1));
    }
    setOpen(false);
  };

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
    setItems((prev) => prev.map((x) => ({ ...x, isRead: true })));
    setUnread(0);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          const next = !open;
          setOpen(next);
          if (next) loadNotifications();
        }}
        aria-label={vi ? 'Thông báo' : 'Notifications'}
        className="relative p-1.5 rounded-lg hover:bg-[#edf2ea] text-[#1d3026]"
      >
        <Bell size={19} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-[#e3e4d9] bg-white shadow-xl">
          <div className="flex items-center justify-between border-b bg-[#f7f8f4] px-3.5 py-2.5 text-xs">
            <strong className="text-slate-900">{vi ? 'Thông báo' : 'Notifications'} ({unread})</strong>
            {unread > 0 && (
              <button type="button" onClick={markAllRead} className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline">
                <CheckCheck size={13} /> {vi ? 'Đọc hết' : 'Mark all'}
              </button>
            )}
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {items.length === 0 ? (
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
                    <button type="button" onClick={() => markRead(n)} className="w-full text-left space-y-0.5">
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
