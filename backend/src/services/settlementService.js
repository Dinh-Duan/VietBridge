import Order from '../models/Order.js';
import PayoutRequest from '../models/PayoutRequest.js';
import ReturnRequest from '../models/ReturnRequest.js';

export const PLATFORM_FEE_RATE = 0.08;
export const PAYOUT_HOLD_DAYS = Math.max(0, Number(process.env.PAYOUT_HOLD_DAYS || 0));

export function toCents(amountUSD) {
  const num = Number(amountUSD || 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromCents(cents) {
  return Number((Math.round(cents) / 100).toFixed(2));
}

export function resolveDeliveredAtMs(order) {
  if (order?.deliveredAt) {
    const ms = new Date(order.deliveredAt).getTime();
    if (Number.isFinite(ms)) return ms;
  }
  const tl = Array.isArray(order?.timeline) ? order.timeline : [];
  for (let i = tl.length - 1; i >= 0; i -= 1) {
    if (tl[i]?.status === 'delivered' && tl[i]?.timestamp) {
      const ms = new Date(tl[i].timestamp).getTime();
      if (Number.isFinite(ms)) return ms;
    }
  }
  return null;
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

  const assigned = rows.reduce((sum, r) => sum + r.base, 0);
  let leftover = boundedTarget - assigned;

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
 * Optional `attribution` enables item-level / fault-party attribution:
 *   - sellerAttributedCents: Map<sellerId, cents> deducted directly from responsible workshop(s)
 *   - unattributedRefundCents: cents allocated proportionally across all workshops on the order
 *   - platformAbsorbedCents: cents absorbed by platform/carrier/customs (never deducted from workshops)
 * When `attribution` is omitted, preserves proportional order-total allocation across workshops.
 */
export function computeOrderWorkshopSettlement(order, cumulativeRefundedCents = 0, attribution = null) {
  const bySellerGrossCents = new Map();
  for (const item of order.items || []) {
    const sid = String(item.sellerId || '');
    if (!sid) continue;
    const prev = bySellerGrossCents.get(sid) || 0;
    bySellerGrossCents.set(sid, prev + toCents(item.lineTotalUSD));
  }

  const sellerIds = [...bySellerGrossCents.keys()].sort((a, b) => a.localeCompare(b));
  const totalAffiliateCents = toCents(order.affiliateCommissionUSD || 0);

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

  const deductionBySeller = new Map(sellerIds.map((sid) => [sid, 0]));
  let totalNetDeductionCents = 0;

  if (attribution && (attribution.hasCustomAttribution)) {
    const orderGrossCents = sellerIds.reduce((sum, sid) => sum + bySellerGrossCents.get(sid), 0);
    const discountCents = toCents(order.discountUSD || 0);
    const shipCents = toCents(order.shippingFeeUSD || 0);
    const merchDiscountCents = (discountCents > 0 && (shipCents === 0 || discountCents !== shipCents))
      ? Math.min(orderGrossCents, discountCents)
      : 0;
    const merchPaidRatio = orderGrossCents > 0 && merchDiscountCents > 0
      ? Math.max(0.01, (orderGrossCents - merchDiscountCents) / orderGrossCents)
      : 1;

    const sellerMap = attribution.sellerAttributedCents || new Map();
    for (const sid of sellerIds) {
      const s = preRefundBySeller.get(sid);
      const rawGrossClaim = Math.max(0, Math.round(sellerMap.get(sid) || 0));
      if (rawGrossClaim <= 0) continue;
      const effectiveGrossCents = Math.max(1, Math.round(s.grossCents * merchPaidRatio));
      const sellerRatio = safeRefundedCents >= orderTotalCents
        ? 1
        : Math.min(1, rawGrossClaim / effectiveGrossCents);
      const directDeduction = Math.min(s.netBeforeRefundCents, Math.round(s.netBeforeRefundCents * sellerRatio));
      deductionBySeller.set(sid, directDeduction);
    }

    const unattributedCents = Math.max(0, Math.round(attribution.unattributedRefundCents || 0));
    if (unattributedCents > 0 && !missingTotalData) {
      const remRatio = Math.min(1, unattributedCents / orderTotalCents);
      const remTarget = Math.min(
        sellerIds.reduce((sum, sid) => sum + (preRefundBySeller.get(sid).netBeforeRefundCents - deductionBySeller.get(sid)), 0),
        Math.round(orderNetBeforeRefundCents * remRatio)
      );
      const remAlloc = allocateCentsProportionally(
        sellerIds.map((sid) => {
          const remainingCap = preRefundBySeller.get(sid).netBeforeRefundCents - deductionBySeller.get(sid);
          return { key: sid, weight: remainingCap, cap: remainingCap };
        }),
        remTarget
      );
      for (const sid of sellerIds) {
        deductionBySeller.set(sid, deductionBySeller.get(sid) + (remAlloc.get(sid) || 0));
      }
    }
    totalNetDeductionCents = sellerIds.reduce((sum, sid) => sum + deductionBySeller.get(sid), 0);
  } else {
    totalNetDeductionCents = Math.min(
      orderNetBeforeRefundCents,
      Math.round(orderNetBeforeRefundCents * refundRatio)
    );
    const deductionAlloc = allocateCentsProportionally(
      sellerIds.map((sid) => {
        const s = preRefundBySeller.get(sid);
        return { key: sid, weight: s.netBeforeRefundCents, cap: s.netBeforeRefundCents };
      }),
      totalNetDeductionCents
    );
    for (const sid of sellerIds) {
      deductionBySeller.set(sid, deductionAlloc.get(sid) || 0);
    }
  }

  const workshops = new Map();
  for (const sid of sellerIds) {
    const s = preRefundBySeller.get(sid);
    const refundedDeductionCents = deductionBySeller.get(sid) || 0;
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

const NON_SELLER_FAULT_PARTIES = new Set(['carrier', 'platform', 'customs']);

function addClaimAttribution(target, claim, amountCents) {
  if (amountCents <= 0) return;
  if (NON_SELLER_FAULT_PARTIES.has(claim.faultParty)) {
    target.hasCustomAttribution = true;
    target.platformAbsorbedCents += amountCents;
    return;
  }

  const items = Array.isArray(claim.claimedItems) ? claim.claimedItems : [];
  if (items.length > 0) {
    target.hasCustomAttribution = true;
    const itemEntries = items
      .filter((it) => it && it.sellerId && toCents(it.requestedAmountUSD) > 0)
      .map((it, idx) => ({
        key: `${String(it.sellerId)}::${idx}`,
        sellerId: String(it.sellerId),
        weight: toCents(it.requestedAmountUSD),
        cap: toCents(it.requestedAmountUSD)
      }));
    const totalClaimedCents = itemEntries.reduce((sum, e) => sum + e.cap, 0);
    if (totalClaimedCents > 0) {
      const alloc = allocateCentsProportionally(
        itemEntries.map((e) => ({ key: e.key, weight: e.weight, cap: e.cap })),
        Math.min(amountCents, totalClaimedCents)
      );
      let assigned = 0;
      for (const e of itemEntries) {
        const share = alloc.get(e.key) || 0;
        assigned += share;
        if (share > 0) {
          target.sellerAttributedCents.set(
            e.sellerId,
            (target.sellerAttributedCents.get(e.sellerId) || 0) + share
          );
        }
      }
      const leftover = amountCents - assigned;
      if (leftover > 0) {
        // Excess shipping/duty refund on an item-scoped claim must never spill onto innocent workshops.
        target.platformAbsorbedCents += leftover;
      }
      return;
    }
  }

  target.unattributedRefundCents += amountCents;
}

export async function getReturnBreakdownByOrderIds(orderIds) {
  const refundedCentsMap = new Map();
  const attributionByOrder = new Map();
  const openDisputeByOrder = new Map();

  if (!orderIds.length) {
    return { refundedCentsMap, attributionByOrder, openDisputeByOrder };
  }

  const claims = await ReturnRequest.find({
    orderId: { $in: orderIds },
    status: { $in: ['pending', 'approved', 'refunded'] }
  })
    .select('orderId status faultParty claimedItems requestedRefundUSD refundedAmountUSD')
    .lean();

  for (const c of claims) {
    const key = String(c.orderId);
    if (c.status === 'refunded') {
      const amt = c.refundedAmountUSD !== null && c.refundedAmountUSD !== undefined
        ? c.refundedAmountUSD
        : c.requestedRefundUSD;
      const cents = toCents(amt);
      refundedCentsMap.set(key, (refundedCentsMap.get(key) || 0) + cents);

      let attr = attributionByOrder.get(key);
      if (!attr) {
        attr = {
          hasCustomAttribution: false,
          sellerAttributedCents: new Map(),
          unattributedRefundCents: 0,
          platformAbsorbedCents: 0
        };
        attributionByOrder.set(key, attr);
      }
      addClaimAttribution(attr, c, cents);
    } else {
      const cents = toCents(c.requestedRefundUSD);
      let openInfo = openDisputeByOrder.get(key);
      if (!openInfo) {
        openInfo = {
          count: 0,
          status: c.status,
          requestedCents: 0,
          claimedSellerIds: new Set(),
          sellerRequestedCents: new Map(),
          faultParty: c.faultParty
        };
        openDisputeByOrder.set(key, openInfo);
      }
      openInfo.count += 1;
      openInfo.requestedCents += cents;
      if (c.status === 'approved') openInfo.status = 'approved';

      const items = Array.isArray(c.claimedItems) ? c.claimedItems : [];
      for (const it of items) {
        const sid = String(it.sellerId || '');
        if (!sid) continue;
        openInfo.claimedSellerIds.add(sid);
        openInfo.sellerRequestedCents.set(
          sid,
          (openInfo.sellerRequestedCents.get(sid) || 0) + toCents(it.requestedAmountUSD)
        );
      }
    }
  }

  return { refundedCentsMap, attributionByOrder, openDisputeByOrder };
}

export async function computeSellerFinance(sellerId, { excludePayoutId = null, ledgerLimit = 30 } = {}) {
  const sid = String(sellerId);
  const [orders, payouts] = await Promise.all([
    Order.find({ 'items.sellerId': sellerId, status: { $nin: ['cancelled', 'pending_payment'] } })
      .sort({ createdAt: -1 })
      .lean(),
    PayoutRequest.find({ sellerId }).sort({ createdAt: -1 }).lean()
  ]);

  const orderIds = orders.map((o) => o._id);
  const { refundedCentsMap, attributionByOrder, openDisputeByOrder } = await getReturnBreakdownByOrderIds(orderIds);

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

  let disputeHoldCents = 0;
  let openDisputesCount = 0;

  const holdMs = PAYOUT_HOLD_DAYS * 24 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const ledger = [];
  let ledgerTotal = 0;

  for (const o of orders) {
    const orderKey = String(o._id);
    const orderRefundedCents = refundedCentsMap.get(orderKey) || 0;
    const attribution = attributionByOrder.get(orderKey) || null;
    const settlement = computeOrderWorkshopSettlement(o, orderRefundedCents, attribution);
    const w = settlement.workshops.get(sid);
    if (!w) continue;

    ledgerTotal += 1;

    const isDelivered = o.status === 'delivered';
    const deliveredRef = resolveDeliveredAtMs(o);
    const holdMatured = !holdMs || !deliveredRef || (nowMs - deliveredRef >= holdMs);
    const isSettled = isDelivered && holdMatured;
    const fullyRefunded = orderRefundedCents >= toCents(o.totalUSD);

    const openInfo = openDisputeByOrder.get(orderKey);
    const sellerImpactedByDispute = Boolean(
      openInfo &&
      !NON_SELLER_FAULT_PARTIES.has(openInfo.faultParty) &&
      (openInfo.claimedSellerIds.size === 0 || openInfo.claimedSellerIds.has(sid))
    );

    if (isSettled) {
      grossDeliveredCents += w.grossCents;
      platformFeeDeliveredCents += w.feeCents;
      affiliateShareDeliveredCents += w.affiliateCents;
      netDeliveredBeforeRefundCents += w.netBeforeRefundCents;
      refundedDeductionDeliveredCents += w.refundedDeductionCents;
      netDeliveredAfterRefundCents += w.netAfterRefundCents;
      deliveredOrdersCount += 1;
      if (w.refundedDeductionCents > 0) refundedOrdersCount += 1;

      if (sellerImpactedByDispute && w.netAfterRefundCents > 0) {
        const rawDirectOpen = openInfo.sellerRequestedCents.get(sid) || 0;
        const directOpen = rawDirectOpen > 0 ? Math.min(rawDirectOpen, openInfo.requestedCents) : 0;
        const estimatedHold = directOpen > 0 && w.grossCents > 0
          ? Math.min(w.netAfterRefundCents, Math.round(w.netBeforeRefundCents * Math.min(1, directOpen / w.grossCents)))
          : Math.min(
              w.netAfterRefundCents,
              Math.round(w.netBeforeRefundCents * Math.min(1, openInfo.requestedCents / Math.max(1, toCents(o.totalUSD))))
            );
        disputeHoldCents += Math.max(0, estimatedHold);
        openDisputesCount += openInfo.count;
      }
    } else if (!fullyRefunded && o.status !== 'lost') {
      pendingEscrowGrossCents += w.grossCents;
      pendingEscrowNetCents += w.netAfterRefundCents;
      escrowOrdersCount += 1;
      if (sellerImpactedByDispute) {
        openDisputesCount += openInfo.count;
      }
    }

    if (ledger.length < ledgerLimit) {
      ledger.push({
        orderId: o._id,
        orderNumber: o.orderNumber,
        destinationCountry: o.destinationCountry,
        status: o.status,
        settled: isSettled,
        inHoldPeriod: isDelivered && !holdMatured,
        hasOpenDispute: sellerImpactedByDispute,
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
  const safeWithdrawableCents = Math.max(0, availableBalanceCents - disputeHoldCents);

  return {
    summary: {
      platformFeeRate: PLATFORM_FEE_RATE,
      holdWindowDays: PAYOUT_HOLD_DAYS,
      deliveredOrdersCount,
      escrowOrdersCount,
      refundedOrdersCount,
      openDisputesCount,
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
      disputeHoldUSD: fromCents(disputeHoldCents),
      safeWithdrawableUSD: fromCents(safeWithdrawableCents),
      deficitUSD: fromCents(deficitCents),
      ledgerTotal,
      // Raw integer cents for internal precision checks
      availableBalanceCents,
      disputeHoldCents,
      safeWithdrawableCents,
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
