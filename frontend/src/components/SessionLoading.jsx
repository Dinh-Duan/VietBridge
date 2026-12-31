import React, { useState } from 'react';

export default function SessionLoading({ lang = 'vi', onRetry }) {
  const vi = lang === 'vi';
  const [retrying, setRetrying] = useState(false);

  async function retry() {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  }

  return onRetry ? (
    <div className="space-y-3 p-8 text-center text-sm text-slate-700">
      <p role="alert">{vi ? 'Chưa kiểm tra được phiên đăng nhập.' : 'The sign-in session could not be checked.'}</p>
      <button type="button" disabled={retrying} className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-semibold disabled:opacity-60" onClick={retry}>
        {retrying ? (vi ? 'Đang kiểm tra…' : 'Checking…') : (vi ? 'Thử lại' : 'Retry')}
      </button>
    </div>
  ) : (
    <p role="status" className="p-8 text-center text-sm text-slate-600">{vi ? 'Đang kiểm tra phiên đăng nhập…' : 'Checking your sign-in session…'}</p>
  );
}
