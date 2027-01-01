import React from 'react';
import TablePagination from '../../components/TablePagination.jsx';

export default function OrderQueuePagination({ pagination, loading, setPage, unitVi = 'đơn', unitEn = 'orders' }) {
  if (!pagination) return null;
  const { page, pageSize, total } = pagination;
  return (
    <TablePagination
      page={page}
      pageSize={pageSize}
      total={total}
      loading={loading}
      setPage={setPage}
      unitVi={unitVi}
      unitEn={unitEn}
    />
  );
}
