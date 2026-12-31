import Order from '../models/Order.js';
import PayoutRequest from '../models/PayoutRequest.js';
import ReturnRequest from '../models/ReturnRequest.js';

export const PLATFORM_FEE_RATE = 0.08;

export function toCents(amountUSD) {
  const num = Number(amountUSD || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromCents(cents) {
  return Number((Math.round(cents) / 100).toFixed(2));
}

export function isValidTwoDecimalPositive(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return false;
  return Math.abs(num * 100 - Math.round(num * 100)) < 1e-6;
}

/**
 * Largest-remainder integer allocation with deterministic tie-breaking by key ascending.
 * Guarantees sum(allocated) === targetCents and 0 <= allocated[i] <= caps[i].
 */
export function allocateCentsProportionally(entries, targetCents) {
  const result = new Map();
  if (!entries.length || targetCents <= 0) {
    for (const e of entries) result.set(e.key, 0);
    return result;
  }

  const totalWeight = entries.reduce((sum, e) => sum + Math.max(0, e.weight), 0);
  const totalCap = entries.reduce((sum, e) => sum + Math.max(0, e.cap), 0);
  const boundedTarget = Math.min(Math.round(targetCents), totalCap);

  if (totalWeight <= 0 || boundedTarget <= 0) {
    for (const e of entries) result.set(e.key, 0);
    return result;
  }

  const rows = entries.map((e) => {
    const exact = (Math.max(0, e.weight) * boundedTarget) / totalWeight;
    const base = Math.min(Math.max(0, e.cap), Math.floor(exact));
    return {
      key: e.key,
      cap: Math.max(0, e.cap),
      base,
      remainder: exact - base
    };
  });

  let assigned = rows.reduce((sum, r) => sum + r.base, 0);
  let leftover = boundedTarget - assigned;

  // Deterministic largest-remainder distribution
  const sorted = [...rows].sort((a, b) => {
    if (Math.abs(b.remainder - a.remainder) > 1e-12) return b.remainder - a.remainder;
    return String(a.key).localeCompare(String(b.key));
  });

  while (leftover > 0) {
    let progressed = false;
    for (const r of sorted) {
      if (leftover <= 0) break;
      if (r.base < r.cap) {
        r.base += 1;
        leftover -= 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  for (const r of rows) {
    result.set(r.key, r.base);
  }
  return result;
}

/**
 * Computes exact per-workshop settlement breakdown for a single Order given cumulative refunded cents.
 * Demo policy:
 * - Refunds apply proportionally across merchandise, freight, and collected duties/VAT (ratio = refunded / totalUSD).
 * - Platform absorbs shipping/tax & voucher subsidies; platform fee (8%) and workshop affiliate share scale down proportionally.
 * - All arithmetic uses integer cents with stable largest-remainder allocation so workshop deductions sum exactly to total order net deduction.
 */
export function computeOrderWorkshopSettlement(order, cumulativeRefundedCents = 0) {
  const bySellerGrossCents = new Map();
  for (const item of order.items || []) {
    const sid = String(item.sellerId || '');
    if (!sid) continue;
    const prev = bySellerGrossCents.get(sid) || 0;
    bySellerGrossCents.set(sid, prev + toCents(item.lineTotalUSD));
  }

  const sellerIds = [...bySellerGrossCents.keys()].sort((a, b) => a.localeCompare(b));
  const totalAffiliateCents = toCents(order.affiliateCommissionUSD || 0);

  // Allocate affiliate commission across workshops proportionally to merchandise gross
  const affiliateAlloc = allocateCentsProportionally(
    sellerIds.map((sid) => ({
      key: sid,
      weight: bySellerGrossCents.get(sid),
      cap: bySellerGrossCents.get(sid)
    })),
    totalAffiliateCents
  );

  const preRefundBySeller = new Map();
  let orderNetBeforeRefundCents = 0;

  for (const sid of sellerIds) {
    const grossCents = bySellerGrossCents.get(sid);
    const feeCents = Math.round(grossCents * PLATFORM_FEE_RATE);
    const affiliateCents = affiliateAlloc.get(sid) || 0;
    const netBeforeRefundCents = Math.max(0, grossCents - feeCents - affiliateCents);
    preRefundBySeller.set(sid, {
      grossCents,
      feeCents,
      affiliateCents,
      netBeforeRefundCents
    });
    orderNetBeforeRefundCents += netBeforeRefundCents;
  }

  const orderTotalCents = toCents(order.totalUSD);
  const safeRefundedCents = Math.max(0, Math.min(orderTotalCents, Math.round(cumulativeRefundedCents)));
  const missingTotalData = orderTotalCents <= 0;
  const refundRatio = missingTotalData ? 0 : Math.min(1, Math.max(0, safeRefundedCents / orderTotalCents));

  const totalNetDeductionCents = Math.min(
    orderNetBeforeRefundCents,
    Math.round(orderNetBeforeRefundCents * refundRatio)
  );

  const deductionAlloc = allocateCentsProportionally(
    sellerIds.map((sid) => {
      const s = preRefundBySeller.get(sid);
      return {
        key: sid,
        weight: s.netBeforeRefundCents,
        cap: s.netBeforeRefundCents
      };
    }),
    totalNetDeductionCents
  );

  const workshops = new Map();
  for (const sid of sellerIds) {
    const s = preRefundBySeller.get(sid);
    const refundedDeductionCents = deductionAlloc.get(sid) || 0;
    const netAfterRefundCents = Math.max(0, s.netBeforeRefundCents - refundedDeductionCents);
    workshops.set(sid, {
      sellerId: sid,
      grossCents: s.grossCents,
      feeCents: s.feeCents,
      affiliateCents: s.affiliateCents,
      netBeforeRefundCents: s.netBeforeRefundCents,
      refundedDeductionCents,
      netAfterRefundCents,
      refundRatio,
      refundStatus:
        refundedDeductionCents <= 0
          ? 'none'
          : refundedDeductionCents >= s.netBeforeRefundCents
            ? 'full'
            : 'partial'
    });
  }

  return {
    orderTotalCents,
    cumulativeRefundedCents: safeRefundedCents,
    refundRatio,
    missingTotalData,
    totalNetBeforeRefundCents: orderNetBeforeRefundCents,
    totalNetDeductionCents,
    workshops
  };
}

export async function getRefundedCentsByOrderIds(orderIds) {
  const map = new Map();
  if (!orderIds.length) return map;
  const refundedClaims = await ReturnRequest.find({
    orderId: { $in: orderIds },
    status: 'refunded'
  })
    .select('orderId requestedRefundUSD refundedAmountUSD')
    .lean();

  for (const c of refundedClaims) {
    const key = String(c.orderId);
    const amt = c.refundedAmountUSD !== null && c.refundedAmountUSD !== undefined
      ? c.refundedAmountUSD
      : c.requestedRefundUSD;
    map.set(key, (map.get(key) || 0) + toCents(amt));
  }
  return map;
}

export async function computeSellerFinance(sellerId, { excludePayoutId = null } = {}) {
  const sid = String(sellerId);
  const [orders, payouts] = await Promise.all([
    Order.find({ 'items.sellerId': sellerId, status: { $ne: 'cancelled' } })
      .sort({ createdAt: -1 })
      .lean(),
    PayoutRequest.find({ sellerId }).sort({ createdAt: -1 }).lean()
  ]);

  const orderIds = orders.map((o) => o._id);
  const refundedCentsMap = await getRefundedCentsByOrderIds(orderIds);

  let grossDeliveredCents = 0;
  let platformFeeDeliveredCents = 0;
  let affiliateShareDeliveredCents = 0;
  let netDeliveredBeforeRefundCents = 0;
  let refundedDeductionDeliveredCents = 0;
  let netDeliveredAfterRefundCents = 0;
  let deliveredOrdersCount = 0;
  let refundedOrdersCount = 0;

  let pendingEscrowGrossCents = 0;
  let pendingEscrowNetCents = 0;
  let escrowOrdersCount = 0;

  const ledger = [];

  for (const o of orders) {
    const orderRefundedCents = refundedCentsMap.get(String(o._id)) || 0;
    const settlement = computeOrderWorkshopSettlement(o, orderRefundedCents);
    const w = settlement.workshops.get(sid);
    if (!w) continue;

    const isDelivered = o.status === 'delivered';
    const fullyRefunded = orderRefundedCents >= toCents(o.totalUSD);
    if (isDelivered) {
      grossDeliveredCents += w.grossCents;
      platformFeeDeliveredCents += w.feeCents;
      affiliateShareDeliveredCents += w.affiliateCents;
      netDeliveredBeforeRefundCents += w.netBeforeRefundCents;
      refundedDeductionDeliveredCents += w.refundedDeductionCents;
      netDeliveredAfterRefundCents += w.netAfterRefundCents;
      deliveredOrdersCount += 1;
      if (w.refundedDeductionCents > 0) refundedOrdersCount += 1;
    } else if (!fullyRefunded) {
      pendingEscrowGrossCents += w.grossCents;
      pendingEscrowNetCents += w.netAfterRefundCents;
      escrowOrdersCount += 1;
    }

    if (ledger.length < 30) {
      ledger.push({
        orderId: o._id,
        orderNumber: o.orderNumber,
        destinationCountry: o.destinationCountry,
        status: o.status,
        settled: isDelivered || fullyRefunded,
        createdAt: o.createdAt,
        grossUSD: fromCents(w.grossCents),
        platformFeeUSD: fromCents(w.feeCents),
        affiliateShareUSD: fromCents(w.affiliateCents),
        netBeforeRefundUSD: fromCents(w.netBeforeRefundCents),
        refunded: w.refundedDeductionCents > 0,
        refundStatus: w.refundStatus,
        refundedDeductionUSD: fromCents(w.refundedDeductionCents),
        netUSD: fromCents(w.netAfterRefundCents)
      });
    }
  }

  let paidOutCents = 0;
  let pendingPayoutCents = 0;
  for (const p of payouts) {
    if (excludePayoutId && String(p._id) === String(excludePayoutId)) continue;
    const amtCents = toCents(p.amountUSD);
    if (p.status === 'paid') paidOutCents += amtCents;
    if (p.status === 'pending' || p.status === 'approved') pendingPayoutCents += amtCents;
  }

  const rawBalanceCents = netDeliveredAfterRefundCents - paidOutCents - pendingPayoutCents;
  const availableBalanceCents = Math.max(0, rawBalanceCents);
  const deficitCents = Math.max(0, -rawBalanceCents);

  return {
    summary: {
      platformFeeRate: PLATFORM_FEE_RATE,
      deliveredOrdersCount,
      escrowOrdersCount,
      refundedOrdersCount,
      grossDeliveredUSD: fromCents(grossDeliveredCents),
      platformFeeDeliveredUSD: fromCents(platformFeeDeliveredCents),
      affiliateShareDeliveredUSD: fromCents(affiliateShareDeliveredCents),
      netDeliveredBeforeRefundUSD: fromCents(netDeliveredBeforeRefundCents),
      refundedDeductionUSD: fromCents(refundedDeductionDeliveredCents),
      netDeliveredUSD: fromCents(netDeliveredAfterRefundCents),
      pendingEscrowGrossUSD: fromCents(pendingEscrowGrossCents),
      pendingEscrowNetUSD: fromCents(pendingEscrowNetCents),
      paidOutUSD: fromCents(paidOutCents),
      pendingPayoutUSD: fromCents(pendingPayoutCents),
      availableBalanceUSD: fromCents(availableBalanceCents),
      deficitUSD: fromCents(deficitCents),
      // Raw integer cents for internal precision checks
      availableBalanceCents,
      deficitCents
    },
    payouts,
    ledger
  };
}

// Per-key async lock to prevent concurrent payout or refund over-allocation on standalone MongoDB
const locks = new Map();

export async function withKeyLock(key, fn) {
  const k = String(key);
  const prev = locks.get(k) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  const chained = prev.then(() => current);
  locks.set(k, chained);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (locks.get(k) === chained) {
      locks.delete(k);
    }
  }
}

export function maskBankAccount(accountNo = '') {
  const clean = String(accountNo || '').trim();
  if (clean.length <= 4) return clean ? '****' : '';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}
