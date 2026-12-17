import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const NoticeContext = createContext(null);

export function NoticeProvider({ children }) {
  const [notice, setNotice] = useState(null);
  const timer = useRef(null);

  const showToast = useCallback((message, type = 'success') => {
    clearTimeout(timer.current);
    setNotice({ message, type });
    timer.current = setTimeout(() => setNotice(null), 4000);
  }, []);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <NoticeContext.Provider value={showToast}>
      {children}
      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          className={`fixed bottom-5 right-5 z-[70] max-w-[calc(100vw-2.5rem)] rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-lg ${notice.type === 'error' ? 'bg-rose-700' : 'bg-slate-900'}`}
        >
          {notice.message}
        </div>
      )}
    </NoticeContext.Provider>
  );
}

export function useNotice() {
  return useContext(NoticeContext);
}
