export function quantityLimit(stock) {
  return Number.isFinite(stock) ? Math.max(0, Math.min(200, Math.floor(stock))) : 200;
}

export function unitPrice(product, quantity) {
  const tier = (product.tierPricing || []).reduce((best, entry) => {
    return entry.minQty <= quantity && (!best || entry.minQty > best.minQty) ? entry : best;
  }, null);
  return Number(tier?.priceUSD ?? product.priceUSD);
}

export function formatLocalAmount(amount, currency, lang) {
  return new Intl.NumberFormat(lang === 'vi' ? 'vi-VN' : 'en-US', {
    style: 'currency',
    currency: /^[A-Z]{3}$/.test(currency) ? currency : 'USD'
  }).format(amount);
}
