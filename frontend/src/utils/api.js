let refreshPromise = null;

async function attemptSilentRefresh() {
  if (!refreshPromise) {
    refreshPromise = fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include'
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function apiRequest(path, options = {}, _retried = false) {
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(path, {
    credentials: 'include',
    ...options,
    headers,
    body: isFormData
      ? options.body
      : options.body && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const canRefresh =
      res.status === 401 &&
      !_retried &&
      path !== '/api/auth/me' &&
      path !== '/api/auth/session' &&
      !path.startsWith('/api/auth/login') &&
      !path.startsWith('/api/auth/register') &&
      !path.startsWith('/api/auth/refresh') &&
      !path.startsWith('/api/auth/logout');

    if (canRefresh) {
      const refreshed = await attemptSilentRefresh();
      if (refreshed) {
        return apiRequest(path, options, true);
      }
    }

    if (res.status === 401 && ['UNAUTHORIZED', 'INVALID_TOKEN'].includes(data.error) && path !== '/api/auth/me' && path !== '/api/auth/session') {
      window.dispatchEvent(new Event('vb:session-expired'));
    }
    const err = new Error(data.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = data.error;
    err.data = data;
    throw err;
  }
  return data;
}

export async function uploadImages(fileList) {
  const files = Array.from(fileList || []).slice(0, 4);
  if (files.length === 0) return [];
  const formData = new FormData();
  for (const file of files) {
    formData.append('images', file);
  }
  const data = await apiRequest('/api/uploads/images', {
    method: 'POST',
    body: formData
  });
  return (data.files || []).map((f) => f.url);
}

export function formatMoneyFromUSD(amountUSD, currency = 'USD', fxData = null) {
  const rates = fxData?.rates || { USD: 1, VND: 25450, EUR: 0.925, GBP: 0.79, JPY: 154 };
  const currencies = fxData?.currencies || [];
  const meta = currencies.find((c) => c.code === currency) || {
    code: currency,
    symbol: currency === 'VND' ? '₫' : currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : currency === 'JPY' ? '¥' : '$',
    decimals: ['VND', 'JPY', 'KRW'].includes(currency) ? 0 : 2
  };
  const rate = Number(rates[currency] || 1);
  const val = Number(amountUSD || 0) * rate;
  const formatted = val.toLocaleString('en-US', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals
  });
  return currency === 'VND' ? `${formatted}₫` : `${meta.symbol}${formatted}`;
}

export function getFallbackProductImage(category) {
  const palette = {
    handicrafts: ['#0f3f31', '#d5f1e3', 'Vietnamese Rattan'],
    ceramics: ['#1e3a5f', '#dbeafe', 'Bat Trang Ceramics'],
    coffee_tea: ['#4a2511', '#fde68a', 'Specialty Coffee & Tea'],
    silk_textiles: ['#581c87', '#f3e8ff', 'Van Phuc Silk']
  };
  const [bg, fg, label] = palette[category] || ['#0f3f31', '#d5f1e3', 'VietBridge Export'];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="450"><rect width="100%" height="100%" fill="${bg}"/><text x="50%" y="50%" fill="${fg}" font-family="Arial" font-size="28" font-weight="bold" text-anchor="middle" dominant-baseline="middle">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
