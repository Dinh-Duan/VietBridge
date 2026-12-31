import React from 'react';
import { usePortalLang } from '../../context/PortalLangContext.jsx';

export default function OrderQueuePagination({ pagination, loading, setPage }) {
  const { t } = usePortalLang();
  const { page, pageSize, total, totalPages } = pagination;
  if (totalPages < 2) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);

  return (
    <nav aria-label={t('Phân trang đơn hàng', 'Order pagination')} className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
      <span aria-live="polite" className="tabular-nums">
        {t(`Hiển thị ${first}–${last} / ${total} đơn`, `Showing ${first}–${last} of ${total} orders`)}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-disabled={loading || page <= 1}
          onClick={() => { if (!loading && page > 1) setPage(page - 1); }}
          className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 font-medium aria-disabled:opacity-40"
        >
          {t('Trước', 'Previous')}
        </button>
        <span className="font-medium tabular-nums">{t(`Trang ${page} / ${totalPages}`, `Page ${page} of ${totalPages}`)}</span>
        <button
          type="button"
          aria-disabled={loading || page >= totalPages}
          onClick={() => { if (!loading && page < totalPages) setPage(page + 1); }}
          className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 font-medium aria-disabled:opacity-40"
        >
          {t('Sau', 'Next')}
        </button>
      </div>
    </nav>
  );
}
