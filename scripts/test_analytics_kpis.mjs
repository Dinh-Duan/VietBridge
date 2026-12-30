/**
 * Deterministic KPI & Timeline Measurement Test Suite (Section 4)
 * 1) Unit checks on computeSessionAbandonment & computeOrderActualDurations
 * 2) Live API verification against isolated USE_MEMORY_DB=true backend (port 5096)
 */
import {
  computeSessionAbandonment,
  computeOrderActualDurations
} from '../backend/src/services/analyticsService.js';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5096';
const malformedRatios = ['   ', false, [], true, [0], {}, null, undefined];

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  passed += 1;
  console.log(`  [PASS] ${msg}`);
}

function runPureAnalyticsTests() {
  const now = new Date('2026-12-30T12:00:00Z');
  const minsAgo = (m) => new Date(now.getTime() - m * 60 * 1000);

  // 1. Core 30-min window: 1 purchased + 1 expired (45m ago) + 1 active (5m ago) => 50% on n=2, 1 excluded
  const coreEvents = [
    { sessionId: 's-buy', eventType: 'add_to_cart', country: 'US', category: 'ceramics', utmSource: 'google_ads', shippingRatio: 0.2, createdAt: minsAgo(60) },
    { sessionId: 's-buy', eventType: 'purchase', country: 'US', category: 'ceramics', utmSource: 'google_ads', shippingRatio: 0.2, createdAt: minsAgo(55) },
    { sessionId: 's-exp', eventType: 'add_to_cart', country: 'US', category: 'ceramics', utmSource: 'google_ads', shippingRatio: 0.4, createdAt: minsAgo(45) },
    { sessionId: 's-act', eventType: 'add_to_cart', country: 'US', category: 'ceramics', utmSource: 'google_ads', shippingRatio: 0.5, createdAt: minsAgo(5) }
  ];
  const rCore = computeSessionAbandonment(coreEvents, { now, windowMinutes: 30 });
  assert(
    rCore.overall.sampleSize === 2 &&
      rCore.overall.purchased === 1 &&
      rCore.overall.abandoned === 1 &&
      rCore.overall.activeExcluded === 1 &&
      rCore.overall.abandonmentRatePct === 50 &&
      rCore.overall.shippingQuoteSampleSize === 2 &&
      rCore.overall.avgShippingRatioPct === 30,
    '30-min window: 1 purchased + 1 expired + 1 active => 50% on n=2 (1 active excluded, avgShip=30%)'
  );

  // 2. Duplicate events, leave checkout & return to buy, bot exclusion, lone cart_abandoned signal
  const edgeEvents = [
    // Duplicate add_to_cart + cart_abandoned + later purchase => still 1 purchased session (0% abandoned)
    { sessionId: 's-return', eventType: 'add_to_cart', country: 'JP', category: 'ceramics', utmSource: 'pinterest', shippingRatio: 0.15, createdAt: minsAgo(90) },
    { sessionId: 's-return', eventType: 'add_to_cart', country: 'JP', category: 'ceramics', utmSource: 'pinterest', shippingRatio: 0.15, createdAt: minsAgo(88) },
    { sessionId: 's-return', eventType: 'begin_checkout', country: 'JP', category: 'ceramics', utmSource: 'pinterest', shippingRatio: 0.16, createdAt: minsAgo(85) },
    { sessionId: 's-return', eventType: 'cart_abandoned', country: 'JP', category: 'ceramics', utmSource: 'pinterest', shippingRatio: 0.16, createdAt: minsAgo(84) },
    { sessionId: 's-return', eventType: 'purchase', country: 'JP', category: 'ceramics', utmSource: 'pinterest', shippingRatio: 0.16, createdAt: minsAgo(70) },
    // Bot session should be ignored
    { sessionId: 's-bot', eventType: 'add_to_cart', country: 'JP', category: 'ceramics', utmSource: 'pinterest', shippingRatio: 0.9, isSuspiciousBot: true, createdAt: minsAgo(100) },
    // Lone cart_abandoned without cart activity should be ignored
    { sessionId: 's-lone', eventType: 'cart_abandoned', country: 'JP', category: 'ceramics', utmSource: 'pinterest', shippingRatio: 0.5, createdAt: minsAgo(100) }
  ];
  const rEdge = computeSessionAbandonment(edgeEvents, { now, windowMinutes: 30 });
  assert(
    rEdge.overall.sampleSize === 1 &&
      rEdge.overall.purchased === 1 &&
      rEdge.overall.abandoned === 0 &&
      rEdge.overall.abandonmentRatePct === 0,
    'Duplicate events + leave-then-buy + bot/lone-signal exclusion yields exact 0% on n=1'
  );

  // 3. Switching market mid-session (US cart -> JP purchase): purchase links before country filter!
  const switchEvents = [
    { sessionId: 's-switch', eventType: 'add_to_cart', country: 'US', category: 'handicrafts', utmSource: 'direct', shippingRatio: 0.3, createdAt: minsAgo(60) },
    { sessionId: 's-switch', eventType: 'purchase', country: 'JP', category: 'handicrafts', utmSource: 'direct', shippingRatio: 0.15, createdAt: minsAgo(55) }
  ];
  const rUS = computeSessionAbandonment(switchEvents, { now, windowMinutes: 30, countryFilter: 'US' });
  const rJP = computeSessionAbandonment(switchEvents, { now, windowMinutes: 30, countryFilter: 'JP' });
  assert(
    rUS.overall.sampleSize === 0 &&
      rUS.overall.abandonmentRatePct === null &&
      rJP.overall.sampleSize === 1 &&
      rJP.overall.abandonmentRatePct === 0,
    'Market switch (US->JP purchase): US has no data (null, n=0) rather than false abandon; JP has 0% (n=1)'
  );

  // 4. Generic/missing sessionIds are never merged into one user
  const missingSessEvents = [
    { _id: 'e1', sessionId: 'anon', eventType: 'add_to_cart', country: 'DE', category: 'coffee_tea', utmSource: 'direct', createdAt: minsAgo(50) },
    { _id: 'e2', sessionId: 'anon', eventType: 'add_to_cart', country: 'DE', category: 'coffee_tea', utmSource: 'direct', createdAt: minsAgo(48) },
    { _id: 'e3', sessionId: '', eventType: 'add_to_cart', country: 'DE', category: 'coffee_tea', utmSource: 'direct', createdAt: minsAgo(47) }
  ];
  const rMissing = computeSessionAbandonment(missingSessEvents, { now, windowMinutes: 30 });
  assert(
    rMissing.overall.sampleSize === 3 && rMissing.overall.abandoned === 3,
    'Missing/generic sessionIds stay distinct (n=3, not collapsed to n=1)'
  );

  // 5. Strict timeline duration checks: 08:00->11:00 (3h) and 12:00->next day 12:00 (24h = 1 day)
  const validTimeline = [
    { status: 'paid', timestamp: '2026-12-28T06:00:00Z' },
    { status: 'customs_clearance', timestamp: '2026-12-28T08:00:00Z' },
    { status: 'cleared', timestamp: '2026-12-28T11:00:00Z' },
    { status: 'in_transit', timestamp: '2026-12-28T12:00:00Z' },
    { status: 'delivered', timestamp: '2026-12-29T12:00:00Z' }
  ];
  const dValid = computeOrderActualDurations(validTimeline);
  assert(
    dValid.actualCustomsHours === 3 && dValid.actualTransitHours === 24,
    'Timeline 08:00->11:00 customs & 12:00->12:00+1d transit yields exact 3h and 24h (1 day)'
  );

  // 6. Missing start milestones NEVER fall back to `paid` or `cleared`
  const missingStartTimeline = [
    { status: 'paid', timestamp: '2026-12-28T06:00:00Z' },
    { status: 'cleared', timestamp: '2026-12-28T11:00:00Z' },
    { status: 'delivered', timestamp: '2026-12-29T12:00:00Z' }
  ];
  const dMissing = computeOrderActualDurations(missingStartTimeline);
  assert(
    dMissing.actualCustomsHours === null && dMissing.actualTransitHours === null,
    'Missing customs_clearance / in_transit returns null (never substitutes paid/cleared)'
  );

  // 7. Out-of-order timestamps return null; repeated statuses resolve deterministically to latest valid pair
  const badOrderTimeline = [
    { status: 'cleared', timestamp: '2026-12-28T07:00:00Z' },
    { status: 'customs_clearance', timestamp: '2026-12-28T08:00:00Z' }
  ];
  const dBad = computeOrderActualDurations(badOrderTimeline);
  assert(dBad.actualCustomsHours === null, 'Out-of-order cleared before customs_clearance returns null');

  const repeatedTimeline = [
    { status: 'customs_clearance', timestamp: '2026-12-28T08:00:00Z' },
    { status: 'cleared', timestamp: '2026-12-28T10:00:00Z' },
    { status: 'customs_clearance', timestamp: '2026-12-28T12:00:00Z' },
    { status: 'cleared', timestamp: '2026-12-28T16:00:00Z' }
  ];
  const dRepeat = computeOrderActualDurations(repeatedTimeline);
  assert(dRepeat.actualCustomsHours === 4, 'Repeated customs milestones deterministically measure latest valid cycle (4h)');

  // 8. BUG-05 regression: valid 0% free-shipping quotes must be included (NOT skipped or replaced by stale 25%)
  const freeshipUpgradeEvents = [
    { sessionId: 's-fs1', eventType: 'add_to_cart', country: 'JP', category: 'ceramics', utmSource: 'direct', cartValueUSD: 80, shippingRatio: 0.25, hasShippingQuote: true, createdAt: minsAgo(60) },
    { sessionId: 's-fs1', eventType: 'purchase', country: 'JP', category: 'ceramics', utmSource: 'direct', cartValueUSD: 160, shippingRatio: 0, hasShippingQuote: true, createdAt: minsAgo(55) }
  ];
  const rFsUpgrade = computeSessionAbandonment(freeshipUpgradeEvents, { now, windowMinutes: 30 });
  assert(
    rFsUpgrade.overall.shippingQuoteSampleSize === 1 && rFsUpgrade.overall.avgShippingRatioPct === 0,
    'BUG-05a: session upgrading from 25% shipping to 0% freeship records 0% (not stale 25%)'
  );

  const freeshipFromStartEvents = [
    { sessionId: 's-fs2', eventType: 'add_to_cart', country: 'JP', category: 'ceramics', utmSource: 'direct', cartValueUSD: 200, shippingRatio: 0, createdAt: minsAgo(60) },
    { sessionId: 's-fs2', eventType: 'purchase', country: 'JP', category: 'ceramics', utmSource: 'direct', cartValueUSD: 200, shippingRatio: 0, createdAt: minsAgo(58) }
  ];
  const rFsStart = computeSessionAbandonment(freeshipFromStartEvents, { now, windowMinutes: 30 });
  assert(
    rFsStart.overall.shippingQuoteSampleSize === 1 && rFsStart.overall.avgShippingRatioPct === 0,
    'BUG-05b: order with 0% free shipping from start records 0% on n=1 (not null/no-data)'
  );

  const noQuoteCartEvents = [
    { sessionId: 's-noq', eventType: 'add_to_cart', country: 'JP', category: 'ceramics', utmSource: 'direct', cartValueUSD: 50, shippingRatio: 0, hasShippingQuote: false, createdAt: minsAgo(60) }
  ];
  const rNoQuote = computeSessionAbandonment(noQuoteCartEvents, { now, windowMinutes: 30 });
  assert(
    rNoQuote.overall.sampleSize === 1 &&
      rNoQuote.overall.shippingQuoteSampleSize === 0 &&
      rNoQuote.overall.avgShippingRatioPct === null,
    'BUG-05c: plain add_to_cart without shipping quote stays null (does not pollute avg with fake 0%)'
  );

  // 9. Explicit hasShippingQuote truth table (Section 4)
  // Row 1: begin_checkout, cart=70, hasShippingQuote=false, default shippingRatio=0 -> 0 quoted, null avg (still counts in abandonment!)
  const rExplicitFalse = computeSessionAbandonment([
    { sessionId: 's-ef', eventType: 'begin_checkout', country: 'US', category: 'ceramics', utmSource: 'direct', cartValueUSD: 70, shippingRatio: 0, hasShippingQuote: false, createdAt: minsAgo(45) }
  ], { now, windowMinutes: 30 });
  assert(
    rExplicitFalse.overall.sampleSize === 1 &&
      rExplicitFalse.overall.abandonmentRatePct === 100 &&
      rExplicitFalse.overall.shippingQuoteSampleSize === 0 &&
      rExplicitFalse.overall.avgShippingRatioPct === null,
    'Table Row 1: begin_checkout (cart $70, hasShippingQuote=false, ratio=0) -> 0 quoted, avg=null, still counts in abandonment'
  );

  // Row 4: 25% quote followed by explicit hasShippingQuote=false event -> keeps 25%
  const rKeepPrev = computeSessionAbandonment([
    { sessionId: 's-kp', eventType: 'begin_checkout', country: 'US', category: 'ceramics', utmSource: 'direct', cartValueUSD: 100, shippingRatio: 0.25, hasShippingQuote: true, createdAt: minsAgo(60) },
    { sessionId: 's-kp', eventType: 'cart_abandoned', country: 'US', category: 'ceramics', utmSource: 'direct', cartValueUSD: 100, shippingRatio: 0, hasShippingQuote: false, createdAt: minsAgo(55) }
  ], { now, windowMinutes: 30 });
  assert(
    rKeepPrev.overall.shippingQuoteSampleSize === 1 && rKeepPrev.overall.avgShippingRatioPct === 25,
    'Table Row 4: 25% quote then hasShippingQuote=false event preserves 25%'
  );

  // Row 5: Two quoted sessions (20% and 0%) + one unquoted session -> 2 quoted, avg 10%
  const rMix = computeSessionAbandonment([
    { sessionId: 's-m1', eventType: 'purchase', country: 'DE', category: 'coffee_tea', utmSource: 'direct', cartValueUSD: 100, shippingRatio: 0.2, hasShippingQuote: true, createdAt: minsAgo(60) },
    { sessionId: 's-m1', eventType: 'add_to_cart', country: 'DE', category: 'coffee_tea', utmSource: 'direct', cartValueUSD: 100, hasShippingQuote: false, createdAt: minsAgo(65) },
    { sessionId: 's-m2', eventType: 'add_to_cart', country: 'DE', category: 'coffee_tea', utmSource: 'direct', cartValueUSD: 200, hasShippingQuote: false, createdAt: minsAgo(65) },
    { sessionId: 's-m2', eventType: 'purchase', country: 'DE', category: 'coffee_tea', utmSource: 'direct', cartValueUSD: 200, shippingRatio: 0, hasShippingQuote: true, createdAt: minsAgo(60) },
    { sessionId: 's-m3', eventType: 'begin_checkout', country: 'DE', category: 'coffee_tea', utmSource: 'direct', cartValueUSD: 70, shippingRatio: 0, hasShippingQuote: false, createdAt: minsAgo(50) }
  ], { now, windowMinutes: 30 });
  assert(
    rMix.overall.sampleSize === 3 &&
      rMix.overall.shippingQuoteSampleSize === 2 &&
      rMix.overall.avgShippingRatioPct === 10,
    'Table Row 5: 20% + 0% + unquoted => 2 quoted sessions, avg 10%'
  );

  // Row 6: Legacy event missing hasShippingQuote with positive quote evidence -> 1 quoted, 28%
  const rLegacy = computeSessionAbandonment([
    { sessionId: 's-leg', eventType: 'add_to_cart', country: 'SG', category: 'silk_textiles', utmSource: 'direct', cartValueUSD: 100, shippingRatio: 0.28, createdAt: minsAgo(50) }
  ], { now, windowMinutes: 30 });
  assert(
    rLegacy.overall.shippingQuoteSampleSize === 1 && rLegacy.overall.avgShippingRatioPct === 28,
    'Table Row 6: legacy event without flag but valid positive shippingRatio=0.28 => 1 quoted, 28%'
  );

  // Invalid/negative/missing shippingRatio with hasShippingQuote=true must NOT coerce to 0% freeship
  const rInvalidRatio = computeSessionAbandonment([
    { sessionId: 's-bad1', eventType: 'begin_checkout', country: 'US', category: 'ceramics', utmSource: 'direct', cartValueUSD: 90, shippingRatio: -0.2, hasShippingQuote: true, createdAt: minsAgo(50) },
    { sessionId: 's-bad2', eventType: 'begin_checkout', country: 'US', category: 'ceramics', utmSource: 'direct', cartValueUSD: 90, shippingRatio: '', hasShippingQuote: true, createdAt: minsAgo(50) }
  ], { now, windowMinutes: 30 });
  assert(
    rInvalidRatio.overall.shippingQuoteSampleSize === 0 && rInvalidRatio.overall.avgShippingRatioPct === null,
    'Invalid/negative/empty shippingRatio with hasShippingQuote=true rejected (never coerced to 0%)'
  );

  const invalidEvents = [...malformedRatios, NaN, Infinity, '0x10'].map((shippingRatio, i) => ({
    sessionId: `invalid-${i}`, eventType: 'begin_checkout', country: 'US', cartValueUSD: 70,
    hasShippingQuote: true, shippingRatio, createdAt: minsAgo(50)
  }));
  const invalid = computeSessionAbandonment(invalidEvents, { now }).overall;
  assert(
    invalid.sampleSize === invalidEvents.length && invalid.shippingQuoteSampleSize === 0 && invalid.avgShippingRatioPct === null,
    'BUG-11: malformed ratios never become numeric quotes and sessions still count toward abandonment'
  );
  const preserved = computeSessionAbandonment([
    { ...invalidEvents[0], shippingRatio: ' 0.25 ', createdAt: minsAgo(55) },
    ...invalidEvents.map((ev) => ({ ...ev, hasShippingQuote: undefined })),
    { ...invalidEvents[1], shippingRatio: '0', createdAt: minsAgo(55) }
  ], { now }).overall;
  assert(
    preserved.shippingQuoteSampleSize === 2 && preserved.avgShippingRatioPct === 12.5,
    'BUG-11: invalid legacy events cannot replace earlier decimal and free-shipping quotes'
  );
}

async function runLiveApiChecks() {
  const loginRes = await fetch(`${BASE}/api/auth/login/admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@vietbridge.vn', password: 'Admin@123' })
  });
  const setCookies = typeof loginRes.headers.getSetCookie === 'function'
    ? loginRes.headers.getSetCookie()
    : [loginRes.headers.get('set-cookie')];
  const cookie = setCookies.map((c) => c.split(';')[0]).join('; ');

  const biRes = await fetch(`${BASE}/api/analytics/dashboard?days=180&country=JP`, {
    headers: { Cookie: cookie }
  });
  const bi = await biRes.json();
  assert(
    biRes.status === 200 &&
      bi.filters.abandonWindowMinutes === 30 &&
      typeof bi.kpis.abandonmentSampleSize === 'number' &&
      typeof bi.kpis.shippingQuoteSampleSize === 'number' &&
      typeof bi.kpis.measuredCustomsOrders === 'number' &&
      typeof bi.kpis.measuredTransitOrders === 'number' &&
      typeof bi.kpis.estimatedCustomsHours === 'number',
    `Live BI /dashboard?country=JP exposes separated actual/estimated/SLA & session window fields (n_abandon=${bi.kpis.abandonmentSampleSize}, n_customs=${bi.kpis.measuredCustomsOrders})`
  );

  const ddRes = await fetch(`${BASE}/api/analytics/drilldown?days=180&country=JP`, {
    headers: { Cookie: cookie }
  });
  const dd = await ddRes.json();
  assert(
    ddRes.status === 200 &&
      dd.orders.every((o) => o.destinationCountry === 'JP' && o.status !== 'cancelled'),
    `Drill-down synchronized with valid non-cancelled JP orders (${dd.count} returned)`
  );

  const jp = bi.worldMap.find((market) => market.code === 'JP');
  const carrierCount = (field) => bi.customsByCarrier.reduce((sum, carrier) => sum + carrier[field], 0);
  assert(
    jp?.orders > 0 && bi.worldMap.some((market) => market.code !== 'JP' && market.orders > 0) &&
      bi.customsByCountry.length === 1 && bi.customsByCountry[0].code === 'JP' &&
      jp.measuredCustomsOrders === bi.kpis.measuredCustomsOrders &&
      carrierCount('measuredCustomsOrders') === bi.kpis.measuredCustomsOrders &&
      carrierCount('measuredTransitOrders') === bi.kpis.measuredTransitOrders &&
      bi.conversionFunnel.every((step) => Number.isInteger(step.sessions) && step.sessions <= step.events),
    'Country filtering keeps the world map global, scopes carrier timings and returns numeric funnel counts'
  );

  // Non-existent country filter distinguishes no-data (null) from 0%
  const emptyRes = await fetch(`${BASE}/api/analytics/dashboard?days=180&country=ZZ`, {
    headers: { Cookie: cookie }
  });
  const emptyBi = await emptyRes.json();
  assert(
    emptyRes.status === 200 &&
      emptyBi.kpis.abandonmentRatePct === null &&
      emptyBi.kpis.abandonmentSampleSize === 0 &&
      emptyBi.kpis.actualCustomsHours === null &&
      emptyBi.kpis.actualTransitDays === null,
    'Empty market filter (ZZ) returns null (no data) instead of misleading 0%'
  );

  // Live POST /api/marketing/events -> MongoDB -> GET /api/analytics/dashboard truth table verification (Section 4)
  async function postEvent(payload) {
    const r = await fetch(`${BASE}/api/marketing/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (r.status !== 201) throw new Error(`POST /api/marketing/events failed (${r.status})`);
  }

  const tag1 = `utm_noq_${Date.now()}`;
  await postEvent({ sessionId: `live-noq-${Date.now()}`, eventType: 'begin_checkout', country: 'US', category: 'ceramics', cartValueUSD: 70, hasShippingQuote: false, utmSource: tag1 });

  const tag2 = `utm_fs_${Date.now()}`;
  const fsSess = `live-fs-${Date.now()}`;
  await postEvent({ sessionId: fsSess, eventType: 'add_to_cart', country: 'JP', category: 'ceramics', cartValueUSD: 150, hasShippingQuote: false, utmSource: tag2 });
  await postEvent({ sessionId: fsSess, eventType: 'purchase', country: 'JP', category: 'ceramics', cartValueUSD: 150, shippingFeeUSD: 0, shippingRatio: 0, hasShippingQuote: true, utmSource: tag2 });

  const tag3 = `utm_mix_${Date.now()}`;
  const m1 = `live-m1-${Date.now()}`;
  const m2 = `live-m2-${Date.now()}`;
  const m3 = `live-m3-${Date.now()}`;
  await postEvent({ sessionId: m1, eventType: 'add_to_cart', country: 'DE', category: 'coffee_tea', cartValueUSD: 100, hasShippingQuote: false, utmSource: tag3 });
  await postEvent({ sessionId: m1, eventType: 'purchase', country: 'DE', category: 'coffee_tea', cartValueUSD: 100, shippingRatio: 0.2, hasShippingQuote: true, utmSource: tag3 });
  await postEvent({ sessionId: m2, eventType: 'add_to_cart', country: 'DE', category: 'coffee_tea', cartValueUSD: 200, hasShippingQuote: false, utmSource: tag3 });
  await postEvent({ sessionId: m2, eventType: 'purchase', country: 'DE', category: 'coffee_tea', cartValueUSD: 200, shippingRatio: 0, hasShippingQuote: true, utmSource: tag3 });
  await postEvent({ sessionId: m3, eventType: 'begin_checkout', country: 'DE', category: 'coffee_tea', cartValueUSD: 70, hasShippingQuote: false, utmSource: tag3 });

  const badTag = `utm_invalid_${Date.now()}`;
  for (const [i, shippingRatio] of malformedRatios.entries()) {
    await postEvent({
      sessionId: `${badTag}-${i}`, eventType: 'begin_checkout', country: 'US',
      cartValueUSD: 70, hasShippingQuote: true, shippingRatio, utmSource: badTag
    });
  }

  // Wait 250ms so abandonWindowMinutes=0.002 (120ms) expires the begin_checkout sessions cleanly
  await new Promise((r) => setTimeout(r, 250));

  const biNoq = await (await fetch(`${BASE}/api/analytics/dashboard?days=30&utmSource=${tag1}&abandonWindowMinutes=0.002`, { headers: { Cookie: cookie } })).json();
  assert(
    biNoq.kpis.abandonmentSampleSize === 1 &&
      biNoq.kpis.abandonmentRatePct === 100 &&
      biNoq.kpis.shippingQuoteSampleSize === 0 &&
      biNoq.kpis.avgShippingRatioPct === null,
    'Live API pipeline: begin_checkout (cart $70, hasShippingQuote=false) => 0 quoted, avg=null, abandonment=100% (n=1)'
  );

  const biFs = await (await fetch(`${BASE}/api/analytics/dashboard?days=30&utmSource=${tag2}&abandonWindowMinutes=0.002`, { headers: { Cookie: cookie } })).json();
  assert(
    biFs.kpis.abandonmentSampleSize === 1 &&
      biFs.kpis.shippingQuoteSampleSize === 1 &&
      biFs.kpis.avgShippingRatioPct === 0,
    'Live API pipeline: free-shipping purchase (hasShippingQuote=true, ratio=0) => 1 quoted, avg=0%'
  );

  const biMix = await (await fetch(`${BASE}/api/analytics/dashboard?days=30&utmSource=${tag3}&abandonWindowMinutes=0.002`, { headers: { Cookie: cookie } })).json();
  assert(
    biMix.kpis.abandonmentSampleSize === 3 &&
      biMix.kpis.shippingQuoteSampleSize === 2 &&
      biMix.kpis.avgShippingRatioPct === 10,
    'Live API pipeline: 20% + 0% + unquoted => 2 quoted sessions, avg=10%'
  );

  const badBi = await (await fetch(`${BASE}/api/analytics/dashboard?days=30&utmSource=${badTag}&abandonWindowMinutes=0.002`, { headers: { Cookie: cookie } })).json();
  assert(
    badBi.kpis.abandonmentSampleSize === malformedRatios.length &&
      badBi.kpis.shippingQuoteSampleSize === 0 && badBi.kpis.avgShippingRatioPct === null,
    'BUG-11: eight malformed ratios through API and MongoDB yield eight sessions, zero quotes and null average'
  );
}

async function main() {
  console.log('=== VietBridge Analytics KPI & Timeline Tests ===');
  runPureAnalyticsTests();
  await runLiveApiChecks();
  console.log(`\nALL ${passed}/${passed} ANALYTICS KPI TESTS PASSED 100%!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
