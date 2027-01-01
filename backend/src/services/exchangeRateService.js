import ExchangeRate from '../models/ExchangeRate.js';

export const SUPPORTED_CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar', decimals: 2 },
  { code: 'VND', symbol: '₫', name: 'Vietnamese Dong', decimals: 0 },
  { code: 'EUR', symbol: '€', name: 'Euro', decimals: 2 },
  { code: 'GBP', symbol: '£', name: 'British Pound', decimals: 2 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', decimals: 0 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', decimals: 2 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', decimals: 2 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', decimals: 2 },
  { code: 'KRW', symbol: '₩', name: 'South Korean Won', decimals: 0 },
  { code: 'CHF', symbol: 'CHF ', name: 'Swiss Franc', decimals: 2 },
  { code: 'AED', symbol: 'AED ', name: 'UAE Dirham', decimals: 2 }
];

const FALLBACK_RATES = {
  USD: 1,
  VND: 25450,
  EUR: 0.925,
  GBP: 0.79,
  JPY: 154.2,
  AUD: 1.54,
  CAD: 1.39,
  SGD: 1.34,
  KRW: 1395,
  CHF: 0.885,
  AED: 3.6725
};

async function fetchLiveRatesFromAPI() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data?.result !== 'success' || !data?.rates) {
      throw new Error('Unexpected FX API payload');
    }
    const filtered = {};
    for (const c of SUPPORTED_CURRENCIES) {
      filtered[c.code] = Number(data.rates[c.code] || FALLBACK_RATES[c.code]);
    }
    return { rates: filtered, source: 'open.er-api.com (Live API)', liveFetchFailed: false };
  } catch (err) {
    console.warn(`[FX] Live API fetch failed (${err.message}); using reliable fallback rates.`);
    return { rates: { ...FALLBACK_RATES }, source: 'Cached Fallback Rates (Offline Safe)', liveFetchFailed: true };
  } finally {
    clearTimeout(timer);
  }
}

export async function getExchangeRates(forceRefresh = false) {
  let doc = await ExchangeRate.findOne({ base: 'USD' });
  const isExpired = !doc || !doc.nextUpdateAt || new Date(doc.nextUpdateAt) < new Date();
  let liveFetchFailed = false;

  if (forceRefresh || isExpired) {
    const fetched = await fetchLiveRatesFromAPI();
    liveFetchFailed = fetched.liveFetchFailed;
    const now = new Date();

    if (fetched.liveFetchFailed && doc) {
      // Preserve good cached DB rates and retry again in 10 minutes instead of overwriting with fallback.
      const retryAt = new Date(now.getTime() + 10 * 60 * 1000);
      doc = await ExchangeRate.findOneAndUpdate(
        { base: 'USD' },
        { nextUpdateAt: retryAt },
        { new: true }
      );
    } else {
      const nextUpdateAt = new Date(now.getTime() + (fetched.liveFetchFailed ? 10 * 60 * 1000 : 6 * 3600 * 1000));
      doc = await ExchangeRate.findOneAndUpdate(
        { base: 'USD' },
        { base: 'USD', rates: fetched.rates, source: fetched.source, fetchedAt: now, nextUpdateAt },
        { upsert: true, new: true }
      );
    }
  }

  const ratesObj = {};
  if (doc.rates instanceof Map) {
    for (const [k, v] of doc.rates.entries()) ratesObj[k] = v;
  } else {
    Object.assign(ratesObj, doc.rates);
  }

  return {
    base: 'USD',
    rates: ratesObj,
    source: doc.source,
    liveFetchFailed,
    fetchedAt: doc.fetchedAt,
    nextUpdateAt: doc.nextUpdateAt,
    currencies: SUPPORTED_CURRENCIES
  };
}

export function convertFromUSD(amountUSD, currency, rates) {
  const rate = Number(rates?.[currency] || FALLBACK_RATES[currency] || 1);
  const meta = SUPPORTED_CURRENCIES.find((c) => c.code === currency) || SUPPORTED_CURRENCIES[0];
  const converted = Number((amountUSD * rate).toFixed(meta.decimals));
  return { converted, rate, symbol: meta.symbol, decimals: meta.decimals };
}
