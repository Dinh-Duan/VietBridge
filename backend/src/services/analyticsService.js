export const DEFAULT_ABANDONMENT_WINDOW_MINUTES = Math.max(
  1,
  Number(process.env.ABANDONMENT_WINDOW_MINUTES) || 30
);

export const SLA_CUSTOMS_HOURS = {
  US: 24,
  DE: 28,
  JP: 18,
  GB: 26,
  AU: 22,
  FR: 28,
  CA: 24,
  SG: 14,
  KR: 18,
  NL: 24,
  CH: 26,
  AE: 24
};

const GENERIC_SESSION_IDS = new Set(['', 'anon', 'anonymous', 'live-session', 'unknown', 'null', 'undefined']);

const QUOTE_EVENT_TYPES = new Set(['shipping_estimated', 'begin_checkout', 'cart_abandoned', 'purchase']);

// Accept numbers and decimal strings from older clients. Never coerce a boolean,
// blank string or array to zero, which would count as a free-shipping quote.
export function parseShippingRatio(raw) {
  if (typeof raw === 'string') {
    const value = raw.trim();
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return null;
    raw = Number(value);
  }
  return Number.isFinite(raw) && raw >= 0 ? raw : null;
}

/**
 * Distinguishes a genuine shipping quote (including 0% free shipping!) from an event
 * without a shipping quote:
 * 1. Explicit `hasShippingQuote === false` ALWAYS excludes the event (even begin_checkout/purchase).
 * 2. Explicit `hasShippingQuote === true` requires a finite non-negative `shippingRatio` (missing/NaN/negative rejected).
 * 3. Omitted `hasShippingQuote` (legacy/seed documents) infers from positive ratio OR checkout/purchase quote with cartValueUSD > 0.
 */
export function hasValidShippingQuote(ev) {
  if (!ev) return false;
  if (ev.hasShippingQuote === false) return false;

  const ratio = parseShippingRatio(ev.shippingRatio);
  if (ratio === null) return false;

  if (ev.hasShippingQuote === true) return true;

  if (ratio > 0) return true;
  if (QUOTE_EVENT_TYPES.has(ev.eventType) && Number(ev.cartValueUSD) > 0) {
    return true;
  }
  return false;
}

// Keep missing or generic session IDs from merging unrelated shoppers.
export function resolveSessionKey(ev, fallbackIndex = 0) {
  const raw = typeof ev?.sessionId === 'string' ? ev.sessionId.trim() : '';
  if (raw && !GENERIC_SESSION_IDS.has(raw.toLowerCase())) {
    return raw;
  }
  const idPart = ev?._id ? String(ev._id) : `idx-${fallbackIndex}`;
  return `missing-session:${idPart}`;
}

/**
 * Computes session-based Cart Abandonment & Shipping Ratio metrics using a configurable
 * inactivity window (default 30 minutes).
 *
 * Rules:
 * 1. Bots (`isSuspiciousBot === true`) are excluded.
 * 2. All cart/checkout/purchase events are linked by session BEFORE applying country/category/UTM filters,
 *    so a session that switches market/category before completing purchase is still recognized as purchased.
 * 3. Only sessions with at least one `add_to_cart` or `begin_checkout` event are eligible cart sessions
 *    (a lone `cart_abandoned` beacon is treated as supporting signal only).
 * 4. Sessions with a `purchase` event -> `purchased` (in denominator, NOT numerator), even if a prior
 *    `cart_abandoned` beacon fired when the shopper briefly left checkout and later returned.
 * 5. Sessions without `purchase` whose last cart/checkout activity is older than `windowMinutes` -> `abandoned`
 *    (in both numerator and denominator).
 * 6. Active sessions without `purchase` within `windowMinutes` -> excluded from both numerator and denominator.
 * 7. Attribution when selection changes mid-session: last-intent attribution (latest `purchase` event if purchased,
 *    otherwise latest `begin_checkout`/`add_to_cart` event).
 * 8. Distinguishes no-data (`null`) from `0%` (`0`).
 */
export function computeSessionAbandonment(
  events = [],
  {
    now = new Date(),
    windowMinutes = DEFAULT_ABANDONMENT_WINDOW_MINUTES,
    countryFilter = null,
    categoryFilter = null,
    utmFilter = null
  } = {}
) {
  const nowMs = new Date(now).getTime();
  const parsedWindow = Number(windowMinutes);
  const effectiveWindowMinutes = Number.isFinite(parsedWindow) && parsedWindow > 0 ? parsedWindow : DEFAULT_ABANDONMENT_WINDOW_MINUTES;
  const windowMs = effectiveWindowMinutes * 60 * 1000;
  const relevantTypes = new Set(['add_to_cart', 'shipping_estimated', 'begin_checkout', 'cart_abandoned', 'purchase']);

  // Step 1: Group non-bot relevant events by safe session key BEFORE dimension filters
  const sessions = new Map();
  let idx = 0;
  for (const ev of events) {
    idx += 1;
    if (!ev || ev.isSuspiciousBot === true) continue;
    if (!relevantTypes.has(ev.eventType)) continue;
    const ts = new Date(ev.createdAt || ev.timestamp || 0).getTime();
    if (!Number.isFinite(ts) || ts <= 0) continue;

    const key = resolveSessionKey(ev, idx);
    let bucket = sessions.get(key);
    if (!bucket) {
      bucket = [];
      sessions.set(key, bucket);
    }
    bucket.push({ ...ev, _ts: ts });
  }

  // Step 2: Classify each session chronologically & resolve last-intent attribution
  const finalizedSessions = [];
  let activeExcludedCount = 0;
  const activeExcludedByCountry = new Map();

  for (const list of sessions.values()) {
    list.sort((a, b) => a._ts - b._ts);

    const cartActivityEvents = list.filter(
      (e) => e.eventType === 'add_to_cart' || e.eventType === 'begin_checkout'
    );
    if (cartActivityEvents.length === 0) continue; // lone cart_abandoned signal without cart activity

    const purchaseEvents = list.filter((e) => e.eventType === 'purchase');
    const hasPurchase = purchaseEvents.length > 0;
    const lastCartAt = cartActivityEvents[cartActivityEvents.length - 1]._ts;
    const isExpired = nowMs - lastCartAt >= windowMs;

    // Last-intent attribution: prefer latest purchase event, else latest cart/checkout event
    const anchor = hasPurchase
      ? purchaseEvents[purchaseEvents.length - 1]
      : cartActivityEvents[cartActivityEvents.length - 1];

    const resolvedCountry = String(anchor.country || '').toUpperCase() ||
      String([...list].reverse().find((e) => e.country)?.country || '').toUpperCase();
    const resolvedCategory = String(anchor.category || '') ||
      String([...list].reverse().find((e) => e.category)?.category || '');
    const resolvedUtm = String(anchor.utmSource || '') ||
      String([...list].reverse().find((e) => e.utmSource)?.utmSource || 'direct');

    // Latest valid shipping quote on the session (including 0% free shipping!)
    const quoteEv = [...list].reverse().find((e) => hasValidShippingQuote(e));
    const shippingRatio = quoteEv ? parseShippingRatio(quoteEv.shippingRatio) : null;

    // Apply category & UTM filters after purchase linking and attribution
    if (categoryFilter && resolvedCategory !== categoryFilter) continue;
    if (utmFilter && resolvedUtm !== utmFilter) continue;

    if (!hasPurchase && !isExpired) {
      activeExcludedCount += 1;
      if (resolvedCountry) {
        activeExcludedByCountry.set(resolvedCountry, (activeExcludedByCountry.get(resolvedCountry) || 0) + 1);
      }
      continue;
    }

    finalizedSessions.push({
      country: resolvedCountry,
      category: resolvedCategory,
      utmSource: resolvedUtm,
      status: hasPurchase ? 'purchased' : 'abandoned',
      shippingRatio
    });
  }

  // Step 3: Aggregate per country (for Chart 2 & World Map) and globally (respecting countryFilter)
  const byCountryMap = new Map();
  for (const s of finalizedSessions) {
    if (!s.country) continue;
    let row = byCountryMap.get(s.country);
    if (!row) {
      row = {
        code: s.country,
        purchased: 0,
        abandoned: 0,
        shippingRatioSum: 0,
        shippingQuoteSessions: 0
      };
      byCountryMap.set(s.country, row);
    }
    if (s.status === 'purchased') row.purchased += 1;
    else row.abandoned += 1;
    if (s.shippingRatio !== null && Number.isFinite(s.shippingRatio) && s.shippingRatio >= 0) {
      row.shippingRatioSum += s.shippingRatio;
      row.shippingQuoteSessions += 1;
    }
  }

  const byCountry = [...byCountryMap.values()].map((row) => {
    const sampleSize = row.purchased + row.abandoned;
    return {
      code: row.code,
      sampleSize,
      addToCart: sampleSize, // legacy alias for backward compatibility
      purchased: row.purchased,
      abandoned: row.abandoned,
      activeExcluded: activeExcludedByCountry.get(row.code) || 0,
      abandonmentRatePct: sampleSize > 0 ? Number(((row.abandoned / sampleSize) * 100).toFixed(1)) : null,
      shippingQuoteSessions: row.shippingQuoteSessions,
      avgShippingRatioPct:
        row.shippingQuoteSessions > 0
          ? Number(((row.shippingRatioSum / row.shippingQuoteSessions) * 100).toFixed(1))
          : null
    };
  });

  // Global KPI summary respects countryFilter when set
  const scopedRows = countryFilter ? byCountry.filter((r) => r.code === countryFilter) : byCountry;
  const totalSampleSize = scopedRows.reduce((s, r) => s + r.sampleSize, 0);
  const totalAbandoned = scopedRows.reduce((s, r) => s + r.abandoned, 0);
  const totalPurchased = scopedRows.reduce((s, r) => s + r.purchased, 0);
  const totalActiveExcluded = countryFilter
    ? (activeExcludedByCountry.get(countryFilter) || 0)
    : activeExcludedCount;

  const scopedSessions = countryFilter
    ? finalizedSessions.filter((s) => s.country === countryFilter)
    : finalizedSessions;
  const quotedSessions = scopedSessions.filter((s) => s.shippingRatio !== null && Number.isFinite(s.shippingRatio) && s.shippingRatio >= 0);
  const avgShippingRatioPct =
    quotedSessions.length > 0
      ? Number(
          ((quotedSessions.reduce((s, x) => s + x.shippingRatio, 0) / quotedSessions.length) * 100).toFixed(1)
        )
      : null;

  return {
    windowMinutes: effectiveWindowMinutes,
    overall: {
      sampleSize: totalSampleSize,
      purchased: totalPurchased,
      abandoned: totalAbandoned,
      activeExcluded: totalActiveExcluded,
      abandonmentRatePct:
        totalSampleSize > 0 ? Number(((totalAbandoned / totalSampleSize) * 100).toFixed(1)) : null,
      shippingQuoteSampleSize: quotedSessions.length,
      avgShippingRatioPct
    },
    byCountry
  };
}

/**
 * Strictly measures elapsed hours between a start milestone and an end milestone on an order's timeline.
 * - Never substitutes unrelated milestones (e.g. never uses `paid` for customs or transit).
 * - Handles repeated milestones deterministically by pairing each start with the earliest subsequent end
 *   and selecting the latest valid pair (`end > start`, <= 2000 hours).
 * - Returns `null` when milestones are missing or out of order.
 */
export function computeStrictMilestoneHours(timeline, startStatus, endStatus) {
  if (!Array.isArray(timeline) || timeline.length < 2) return null;

  const validEntries = timeline
    .filter((step) => step && (step.status === startStatus || step.status === endStatus) && step.timestamp)
    .map((step) => ({
      status: step.status,
      ts: new Date(step.timestamp).getTime()
    }))
    .filter((e) => Number.isFinite(e.ts));

  if (validEntries.length < 2) return null;

  // Walk chronologically as recorded on the timeline; pair start -> subsequent end
  let latestValidDurationHours = null;
  let openStartTs = null;

  for (const entry of validEntries) {
    if (entry.status === startStatus) {
      // Keep the earliest start of an unclosed cycle (or start fresh after a previous pair closed)
      if (openStartTs === null) {
        openStartTs = entry.ts;
      }
    } else if (entry.status === endStatus && openStartTs !== null) {
      const diffMs = entry.ts - openStartTs;
      if (diffMs > 0) {
        const hours = diffMs / (1000 * 3600);
        if (Number.isFinite(hours) && hours > 0 && hours <= 2000) {
          latestValidDurationHours = Number(hours.toFixed(2));
        }
        openStartTs = null;
      }
      // Out-of-order end timestamp (entry.ts <= openStartTs) is ignored
    }
  }

  return latestValidDurationHours;
}

export function computeOrderActualDurations(timeline) {
  return {
    actualCustomsHours: computeStrictMilestoneHours(timeline, 'customs_clearance', 'cleared'),
    actualTransitHours: computeStrictMilestoneHours(timeline, 'in_transit', 'delivered')
  };
}
