import React from 'react';
import { usePortalLang } from '../context/PortalLangContext.jsx';

export function paginateList(items, page, pageSize) {
  const total = Array.isArray(items) ? items.length : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: (items || []).slice(start, start + pageSize),
    page: safePage,
    pageSize,
    total,
    totalPages
  };
}

export default function TablePagination({
  page,
  pageSize,
  total,
  setPage,
  loading = false,
  unitVi = 'mục',
  unitEn = 'items',
  className = ''
}) {
  const { t } = usePortalLang();
  const totalPages = Math.max(1, Math.ceil((total || 0) / pageSize));
  if (totalPages < 2) return null;
  const safePage = Math.min(Math.max(1, page), totalPages);
  const first = (safePage - 1) * pageSize + 1;
  const last = Math.min(safePage * pageSize, total);

  return (
    <nav
      aria-label={t('Phân trang danh sách', 'List pagination')}
      className={`flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600 ${className}`.trim()}
    >
      <span aria-live="polite" className="tabular-nums">
        {t(`Hiển thị ${first}–${last} / ${total} ${unitVi}`, `Showing ${first}–${last} of ${total} ${unitEn}`)}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={loading || safePage <= 1}
          onClick={() => setPage(safePage - 1)}
          className="min-h-8 rounded-lg border border-slate-300 bg-white px-3 font-medium hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ← {t('Trước', 'Prev')}
        </button>
        <span className="font-semibold tabular-nums">
          {t(`Trang ${safePage} / ${totalPages}`, `Page ${safePage} of ${totalPages}`)}
        </span>
        <button
          type="button"
          disabled={loading || safePage >= totalPages}
          onClick={() => setPage(safePage + 1)}
          className="min-h-8 rounded-lg border border-slate-300 bg-white px-3 font-medium hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {t('Sau', 'Next')} →
        </button>
      </div>
    </nav>
  );
}
