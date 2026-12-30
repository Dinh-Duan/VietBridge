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
