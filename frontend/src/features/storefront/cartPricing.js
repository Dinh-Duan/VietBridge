export function quantityLimit(stock) {
  return Number.isFinite(stock) ? Math.max(0, Math.min(200, Math.floor(stock))) : 200;
}

export function cartItemKey(item) {
  return `${item?.productId || ''}::${item?.variantSku || ''}`;
}

export function unitPrice(product, quantity) {
  const base = Number(product?.basePriceUSD ?? product?.priceUSD ?? 0);
  const tier = (product.tierPricing || []).reduce((best, entry) => {
    return entry.minQty <= quantity && (!best || entry.minQty > best.minQty) ? entry : best;
  }, null);
  if (!tier) return Number(product.priceUSD);
  if (product.variantSku && base > 0) {
    return Number((Number(product.priceUSD) * (Number(tier.priceUSD) / base)).toFixed(2));
  }
  return Number(tier.priceUSD);
}

const CURRENCY_SYMBOLS = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  AUD: 'A$',
  CAD: 'C$',
  SGD: 'S$',
  KRW: '₩',
  CHF: 'CHF ',
  AED: 'AED ',
  VND: '₫'
};

export function formatLocalAmount(amount, currency, lang = 'en') {
  const code = /^[A-Z]{3}$/.test(currency) ? currency : 'USD';
  const decimals = ['VND', 'JPY', 'KRW'].includes(code) ? 0 : 2;
  const formatted = Number(amount || 0).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
  const symbol = CURRENCY_SYMBOLS[code] || `${code} `;
  return code === 'VND' ? `${formatted}₫` : `${symbol}${formatted}`;
}
