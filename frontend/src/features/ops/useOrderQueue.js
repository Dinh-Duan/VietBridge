import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../utils/api.js';

const PAGE_SIZE = 15;
const initialResult = {
  orders: [],
  pagination: { page: 1, pageSize: PAGE_SIZE, total: 0, totalPages: 1 }
};

export default function useOrderQueue({ status, country, search, customsOnly = false, enabled = true }) {
  const page = useRef(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState(initialResult);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  function reload() {
    setRevision((value) => value + 1);
  }

  function setPage(nextPage) {
    if (page.current === nextPage) return;
    page.current = nextPage;
    reload();
  }

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const requestedPage = page.current;
    const query = new URLSearchParams({ page: requestedPage, limit: PAGE_SIZE });
    if (status !== 'all') query.set('status', status);
    if (country !== 'all') query.set('country', country);
    if (search) query.set('search', search);
    if (customsOnly) query.set('queue', 'customs');
    setLoading(true);
    setError('');
    apiRequest(`/api/orders?${query}`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted || page.current !== requestedPage) return;
        page.current = data.pagination.page;
        setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('Chưa tải được danh sách đơn hàng.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [status, country, search, customsOnly, enabled, revision]);

  return { ...result, loading, error, setPage, reload };
}
