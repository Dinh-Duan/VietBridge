/**
 * Focused Cent-Exact Settlement, Refund & Admin Payout Verification (Section 3)
 * 1) Unit checks on computeOrderWorkshopSettlement (exact worked example + odd cents + affiliate + full refund + zero total)
 * 2) Live API checks on isolated USE_MEMORY_DB=true backend (port 5097)
 */
import {
  computeOrderWorkshopSettlement,
  toCents,
  fromCents
} from '../backend/src/services/settlementService.js';

const BASE = process.env.E2E_BASE_URL || 'http://localhost:5097';

function mergeCookies(prevHeader, setCookieList) {
  const jar = new Map();
  if (prevHeader) {
    for (const part of prevHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) jar.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
    }
  }
  for (const raw of setCookieList || []) {
    const first = raw.split(';')[0];
    const idx = first.indexOf('=');
    if (idx > 0) {
      const k = first.slice(0, idx).trim();
      const v = first.slice(idx + 1).trim();
      if (!v) jar.delete(k);
      else jar.set(k, v);
    }
  }
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function req(path, opts = {}, cookie = '') {
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...(opts.headers || {})
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  const nextCookie = mergeCookies(cookie, setCookies);
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, cookie: nextCookie };
}

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  passed += 1;
  console.log(`  [PASS] ${msg}`);
}

function runPureMathTests() {
  // Worked example: 2 workshops $60 & $40, 8% fee, $0 affiliate, $120 total, $30 refund (25%)
  const workedOrder = {
    subtotalUSD: 100,
    totalUSD: 120,
    affiliateCommissionUSD: 0,
    items: [
      { sellerId: 'seller-A', lineTotalUSD: 60 },
      { sellerId: 'seller-B', lineTotalUSD: 40 }
    ]
  };
  const s25 = computeOrderWorkshopSettlement(workedOrder, toCents(30));
  const wA = s25.workshops.get('seller-A');
  const wB = s25.workshops.get('seller-B');
  assert(
    wA.netBeforeRefundCents === 5520 &&
      wB.netBeforeRefundCents === 3680 &&
      wA.refundedDeductionCents === 1380 &&
      wB.refundedDeductionCents === 920 &&
      wA.netAfterRefundCents === 4140 &&
      wB.netAfterRefundCents === 2760,
    'Worked example ($60/$40, $120 total, $30 refund): deductions $13.80 & $9.20 -> nets $41.40 & $27.60'
  );

  // Full refund -> net drops to 0
  const sFull = computeOrderWorkshopSettlement(workedOrder, toCents(120));
  assert(
    sFull.workshops.get('seller-A').netAfterRefundCents === 0 &&
      sFull.workshops.get('seller-B').netAfterRefundCents === 0,
    'Full refund zeroes workshop nets ($0.00 / $0.00)'
  );

  // Odd cents + affiliate + voucher
  const oddOrder = {
    subtotalUSD: 100,
    totalUSD: 99.99,
    affiliateCommissionUSD: 5.55,
    items: [
      { sellerId: 's1', lineTotalUSD: 33.33 },
      { sellerId: 's2', lineTotalUSD: 33.33 },
      { sellerId: 's3', lineTotalUSD: 33.34 }
    ]
  };
  const sOdd = computeOrderWorkshopSettlement(oddOrder, toCents(33.33));
  const sumDed = [...sOdd.workshops.values()].reduce((acc, w) => acc + w.refundedDeductionCents, 0);
  const sumAff = [...sOdd.workshops.values()].reduce((acc, w) => acc + w.affiliateCents, 0);
  assert(
    sumDed === sOdd.totalNetDeductionCents && sumAff === 555,
    `Odd-cent + affiliate allocation exact to cent (sumDed=${sumDed}c === ${sOdd.totalNetDeductionCents}c, sumAff=${sumAff}c)`
  );

  // Missing/zero total guard
  const zeroOrder = { subtotalUSD: 50, totalUSD: 0, affiliateCommissionUSD: 0, items: [{ sellerId: 's1', lineTotalUSD: 50 }] };
  const sZero = computeOrderWorkshopSettlement(zeroOrder, toCents(10));
  assert(
    sZero.missingTotalData === true && sZero.refundRatio === 0 && Number.isFinite(sZero.workshops.get('s1').netAfterRefundCents),
    'Zero-total edge case handled safely without NaN'
  );
}

async function main() {
  console.log('=== VietBridge Settlement, Refund & Admin Payout Tests ===');
  runPureMathTests();

  const [buyerL, sellerL, opL, adminL] = await Promise.all([
    req('/api/auth/login/customer', { method: 'POST', body: { email: 'buyer@vietbridge.com', password: 'Buyer@123' } }),
    req('/api/auth/login/seller', { method: 'POST', body: { email: 'seller@vietbridge.vn', password: 'Seller@123' } }),
    req('/api/auth/login/operator', { method: 'POST', body: { email: 'operator@vietbridge.vn', password: 'Operator@123' } }),
    req('/api/auth/login/admin', { method: 'POST', body: { email: 'admin@vietbridge.vn', password: 'Admin@123' } })
  ]);
  const buyerCookie = buyerL.cookie;
  const sellerCookie = sellerL.cookie;
  const opCookie = opL.cookie;
  const adminCookie = adminL.cookie;

  // 1. RBAC checks on Admin payout endpoints
  const sellerBlocked = await req('/api/payouts', {}, sellerCookie);
  const buyerBlocked = await req('/api/payouts', {}, buyerCookie);
  assert(sellerBlocked.status === 403 && buyerBlocked.status === 403, 'Non-admin roles blocked from GET /api/payouts (403)');

  // 2. Full $25 payout lifecycle with exact cent verification
  const fin0 = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data.summary;
  const pReq = await req('/api/payouts/seller/request', {
    method: 'POST',
    body: {
      amountUSD: 25,
      bankName: 'Vietcombank',
      accountNo: '0011009998888',
      accountHolder: 'HTX MAY TRE PHU VINH',
      note: 'Settlement test #1'
    }
  }, sellerCookie);
  assert(pReq.status === 201 && pReq.data.payout.status === 'pending', 'Seller created $25.00 payout request');
  const pId = pReq.data.payout._id;

  const finAfterPending = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data.summary;
  assert(
    toCents(finAfterPending.pendingPayoutUSD) === toCents(fin0.pendingPayoutUSD) + 2500 &&
      toCents(finAfterPending.availableBalanceUSD) === toCents(fin0.availableBalanceUSD) - 2500,
    'Pending payout holds $25.00 once and reduces available balance by exact $25.00'
  );

  // Admin GET /api/payouts masks accountNo & computes full-dataset KPIs
  const adminList = await req('/api/payouts?limit=5&page=1', {}, adminCookie);
  const foundP = adminList.data.payouts.find((x) => x._id === pId);
  assert(
    adminList.status === 200 &&
      foundP &&
      foundP.accountNoMasked.endsWith('8888') &&
      foundP.accountNoMasked.startsWith('*') &&
      adminList.data.summary.pendingCount >= 1 &&
      toCents(adminList.data.summary.pendingHoldAmountUSD) >= 2500,
    'Admin GET /api/payouts returns masked account number and full-dataset KPI summary'
  );

  // Cannot skip pending -> paid
  const skipStep = await req(`/api/payouts/${pId}`, { method: 'PATCH', body: { status: 'paid' } }, adminCookie);
  assert(skipStep.status === 400 && skipStep.data.error === 'INVALID_PAYOUT_STATE', 'Skipping pending -> paid blocked (400 INVALID_PAYOUT_STATE)');

  // Two Admins concurrently approving the SAME payout -> 1x200 + 1x400
  const [adm1, adm2] = await Promise.all([
    req(`/api/payouts/${pId}`, { method: 'PATCH', body: { status: 'approved', resolutionNote: 'Approve A' } }, adminCookie),
    req(`/api/payouts/${pId}`, { method: 'PATCH', body: { status: 'approved', resolutionNote: 'Approve B' } }, adminCookie)
  ]);
  const admSt = [adm1.status, adm2.status].sort();
  assert(admSt[0] === 200 && admSt[1] === 400, 'Concurrent dual-Admin approval yields 1x200 + 1x400');

  // After approved, available balance does NOT decrease again
  const finAfterApproved = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data.summary;
  assert(
    toCents(finAfterApproved.availableBalanceUSD) === toCents(finAfterPending.availableBalanceUSD) &&
      toCents(finAfterApproved.pendingPayoutUSD) === toCents(finAfterPending.pendingPayoutUSD),
    'Approved payout keeps exact same hold without double-deducting available balance'
  );

  // Admin marks approved -> paid
  const markPaid = await req(`/api/payouts/${pId}`, {
    method: 'PATCH',
    body: { status: 'paid', resolutionNote: 'Simulated wire transfer #SIM-001' }
  }, adminCookie);
  const finAfterPaid = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data.summary;
  assert(
    markPaid.status === 200 &&
      markPaid.data.payout.status === 'paid' &&
      toCents(finAfterPaid.paidOutUSD) === toCents(fin0.paidOutUSD) + 2500 &&
      toCents(finAfterPaid.pendingPayoutUSD) === toCents(fin0.pendingPayoutUSD) &&
      toCents(finAfterPaid.availableBalanceUSD) === toCents(finAfterApproved.availableBalanceUSD),
    'Marking paid shifts $25.00 from pending to paidOut without reducing available balance again'
  );

  // Terminal paid state cannot be changed again
  const mutatePaid = await req(`/api/payouts/${pId}`, { method: 'PATCH', body: { status: 'rejected' } }, adminCookie);
  assert(mutatePaid.status === 400 && mutatePaid.data.error === 'INVALID_PAYOUT_STATE', 'Terminal paid payout rejects further mutation (400 INVALID_PAYOUT_STATE)');

  // Rejected payout releases held balance
  const pReq2 = await req('/api/payouts/seller/request', {
    method: 'POST',
    body: { amountUSD: 20, bankName: 'ACB', accountNo: '9988776655', accountHolder: 'HTX MAY TRE PHU VINH' }
  }, sellerCookie);
  const rejRes = await req(`/api/payouts/${pReq2.data.payout._id}`, {
    method: 'PATCH',
    body: { status: 'rejected', resolutionNote: 'Incorrect branch info' }
  }, adminCookie);
  const finAfterRej = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data.summary;
  const mutateRej = await req(`/api/payouts/${pReq2.data.payout._id}`, { method: 'PATCH', body: { status: 'approved' } }, adminCookie);
  assert(
    rejRes.status === 200 &&
      toCents(finAfterRej.availableBalanceUSD) === toCents(finAfterPaid.availableBalanceUSD) &&
      mutateRej.status === 400 && mutateRej.data.error === 'INVALID_PAYOUT_STATE',
    'Rejected payout releases $20.00 hold back to available balance and locks terminal state'
  );

  // 3. Concurrent two payouts each > 50% of available balance -> only 1 succeeds
  const halfPlus = fromCents(Math.floor(toCents(finAfterRej.availableBalanceUSD) * 0.6));
  const [cp1, cp2] = await Promise.all([
    req('/api/payouts/seller/request', {
      method: 'POST',
      body: { amountUSD: halfPlus, bankName: 'Techcombank', accountNo: '19030001111', accountHolder: 'HTX MAY TRE' }
    }, sellerCookie),
    req('/api/payouts/seller/request', {
      method: 'POST',
      body: { amountUSD: halfPlus, bankName: 'Techcombank', accountNo: '19030001111', accountHolder: 'HTX MAY TRE' }
    }, sellerCookie)
  ]);
  const cpStatuses = [cp1.status, cp2.status].sort();
  assert(cpStatuses[0] === 201 && cpStatuses[1] === 400, `Concurrent over-balance payouts (${halfPlus} × 2) produce 1x201 + 1x400`);
  // Clean up by rejecting the winning hold so balance is restored for subsequent refund tests
  const winnerId = cp1.status === 201 ? cp1.data.payout._id : cp2.data.payout._id;
  await req(`/api/payouts/${winnerId}`, { method: 'PATCH', body: { status: 'rejected', resolutionNote: 'Test cleanup' } }, adminCookie);

  // 4. Partial refund reduces Seller balance to exact cent + pending/approved does NOT deduct + refund between approve & paid blocks payout!
  const sProds = (await req('/api/products/seller/mine', {}, sellerCookie)).data.products;
  const sp = sProds.find((x) => x.isActive !== false && x.stock >= 5);
  const prep = (await req('/api/orders/prepare-payment', {
    method: 'POST',
    body: { items: [{ productId: sp._id, qty: 2 }], countryCode: 'US', carrierCode: 'DHL', currency: 'USD', provider: 'stripe_sandbox' }
  }, buyerCookie)).data;
  const created = (await req('/api/orders/checkout', {
    method: 'POST',
    body: {
      items: [{ productId: sp._id, qty: 2 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep.orderRef,
      timestamp: prep.timestamp,
      hmacSignature: prep.hmacSignature,
      clientClaimedTotalUSD: prep.serverTotalUSD,
      idempotencyKey: `settle-ref-${Date.now()}`
    }
  }, buyerCookie)).data.order;

  async function deliver(order) {
    const url = '/api/orders/' + order._id;
    const ready = await req(url + '/seller-ready', {method:'PATCH',body:{}}, sellerCookie);
    if (ready.data.order?.status !== 'packed') throw new Error(JSON.stringify(ready.data));
    for (const status of ['customs_clearance','cleared','in_transit','delivered']) {
      const changed = await req(url + '/status', {method:'PATCH',body:{status}}, opCookie);
      if (changed.data.order?.status !== status) throw new Error(JSON.stringify(changed.data));
    }
  }
  await deliver(created);
  const finBeforeClaim = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data.summary;
  // Buyer opens return claim for full order.totalUSD
  const claimRes = await req('/api/returns', {
    method: 'POST',
    body: {
      orderId: created._id,
      reason: 'damaged_in_transit',
      description: 'Parcel corner damaged during air transit',
      requestedRefundUSD: created.totalUSD
    }
  }, buyerCookie);
  assert(claimRes.status === 201, `Return claim opened for ${created.orderNumber} ($${created.totalUSD})`);
  const claimId = claimRes.data.returnRequest._id;

  // Approving does NOT deduct Seller balance yet
  await req(`/api/returns/${claimId}`, { method: 'PATCH', body: { status: 'approved', resolutionNote: 'Inspecting damage' } }, adminCookie);
  const finAfterApproveClaim = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data.summary;
  assert(
    toCents(finAfterApproveClaim.availableBalanceUSD) === toCents(finBeforeClaim.availableBalanceUSD),
    'Pending/approved return claim does NOT prematurely deduct Seller balance'
  );

  // Invalid refund amounts rejected
  const badAmt = await req(`/api/returns/${claimId}`, { method: 'PATCH', body: { status: 'refunded', refundedAmountUSD: 10.123 } }, adminCookie);
  const overAmt = await req(`/api/returns/${claimId}`, { method: 'PATCH', body: { status: 'refunded', refundedAmountUSD: Number((created.totalUSD + 10).toFixed(2)) } }, adminCookie);
  assert(badAmt.status === 400 && overAmt.status === 400, 'Invalid/over-requested refundedAmountUSD rejected (400)');

  // Dispute hold blocks requesting full available balance while return claim is approved,
  // unless an explicit safe withdrawal <= safeWithdrawableUSD is requested.
  const fullPayoutAmt = finAfterApproveClaim.availableBalanceUSD;
  const blockedDuringDispute = await req('/api/payouts/seller/request', {
    method: 'POST',
    body: { amountUSD: fullPayoutAmt, bankName: 'BIDV', accountNo: '21510002222', accountHolder: 'HTX MAY TRE' }
  }, sellerCookie);
  assert(
    blockedDuringDispute.status === 400 && blockedDuringDispute.data.error === 'DISPUTE_HOLD_EXCEEDED',
    `Dispute hold blocks withdrawing full $${fullPayoutAmt} while return claim is open (400 DISPUTE_HOLD_EXCEEDED)`
  );

  // Request safeWithdrawableUSD (which excludes the open dispute hold) and approve it
  const safePayoutAmt = finAfterApproveClaim.safeWithdrawableUSD;
  const fullPayout = await req('/api/payouts/seller/request', {
    method: 'POST',
    body: { amountUSD: safePayoutAmt, bankName: 'BIDV', accountNo: '21510002222', accountHolder: 'HTX MAY TRE' }
  }, sellerCookie);
  assert(fullPayout.status === 201, `Seller requested safe withdrawable balance ($${safePayoutAmt})`);
  const fullPayoutId = fullPayout.data.payout._id;
  await req(`/api/payouts/${fullPayoutId}`, { method: 'PATCH', body: { status: 'approved', resolutionNote: 'Approved prior to refund' } }, adminCookie);

  // Confirm 25% partial refund on delivered order
  const partialRefundUSD = fromCents(Math.round(toCents(created.totalUSD) * 0.25));
  const refOk = await req(`/api/returns/${claimId}`, {
    method: 'PATCH',
    body: { status: 'refunded', refundedAmountUSD: partialRefundUSD, resolutionNote: '25% partial refund confirmed' }
  }, adminCookie);
  assert(
    refOk.status === 200 && toCents(refOk.data.returnRequest.refundedAmountUSD) === toCents(partialRefundUSD),
    `Partial refund confirmed ($${partialRefundUSD} of $${created.totalUSD})`
  );

  // Terminal refunded claim cannot be updated again
  const refAgain = await req(`/api/returns/${claimId}`, { method: 'PATCH', body: { status: 'rejected' } }, adminCookie);
  assert(refAgain.status === 400 && refAgain.data.error === 'INVALID_RETURN_STATE', 'Terminal refunded return claim rejects further mutation (400)');

  // Now that safePayout was held AND partial refund reduced net, exact remaining available balance reflects the refund accurately
  const expectedSettle = computeOrderWorkshopSettlement(created, toCents(partialRefundUSD));
  const expectedDedCents = expectedSettle.workshops.get(String(created.items[0].sellerId)).refundedDeductionCents;
  const finAfterPartial = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data.summary;
  assert(
    toCents(finAfterPartial.refundedDeductionUSD) === expectedDedCents &&
      toCents(finAfterPartial.disputeHoldUSD) === toCents(finBeforeClaim.disputeHoldUSD) &&
      toCents(finAfterPartial.availableBalanceUSD) ===
        toCents(finBeforeClaim.availableBalanceUSD) - toCents(safePayoutAmt) - expectedDedCents,
    `Dispute hold released & deduction matches exact cent formula ($${fromCents(expectedDedCents).toFixed(2)})`
  );

  await req(`/api/payouts/${fullPayoutId}`, { method: 'PATCH', body: { status: 'rejected', resolutionNote: 'Re-submit after refund' } }, adminCookie);
  const finFinal = (await req('/api/payouts/seller/summary', {}, sellerCookie)).data;
  const ledgerRow = finFinal.ledger.find((l) => l.orderNumber === created.orderNumber);
  assert(
    toCents(finFinal.summary.availableBalanceUSD) === toCents(finBeforeClaim.availableBalanceUSD) - expectedDedCents &&
      finFinal.summary.deficitUSD === 0 &&
      ledgerRow?.refunded === true &&
      ledgerRow?.refundStatus === 'partial' &&
      toCents(ledgerRow?.refundedDeductionUSD) === expectedDedCents,
    'After rejecting stale payout, availableBalance and ledger reflect exact cent-accurate partial refund'
  );

  // BUG-02 follow-up refund claim for remaining refundable balance & full-refund cap
  const remainingAfterPartialUSD = fromCents(toCents(created.totalUSD) - toCents(partialRefundUSD));
  const followClaim = await req('/api/returns', {
    method: 'POST',
    body: {
      orderId: created._id,
      reason: 'not_as_described',
      description: 'Follow-up claim for remaining refundable balance',
      requestedRefundUSD: created.totalUSD // intentionally exceeds remaining; server caps cleanly to remaining
    }
  }, buyerCookie);
  assert(
    followClaim.status === 201 &&
      toCents(followClaim.data.returnRequest.requestedRefundUSD) === toCents(remainingAfterPartialUSD),
    `BUG-02: follow-up claim allowed after partial refund and capped at remaining $${remainingAfterPartialUSD.toFixed(2)}`
  );
  const fullRestRefund = await req(`/api/returns/${followClaim.data.returnRequest._id}`, {
    method: 'PATCH',
    body: { status: 'refunded', refundedAmountUSD: remainingAfterPartialUSD, resolutionNote: 'Final remaining refund' }
  }, adminCookie);
  const blockedExtraClaim = await req('/api/returns', {
    method: 'POST',
    body: {
      orderId: created._id,
      reason: 'damaged_in_transit',
      description: 'Should be blocked after 100% refunded',
      requestedRefundUSD: 10
    }
  }, buyerCookie);
  assert(
    fullRestRefund.status === 200 &&
      blockedExtraClaim.status === 400 &&
      blockedExtraClaim.data.error === 'ORDER_FULLY_REFUNDED',
    'BUG-02: after 100% cumulative refund, additional return requests are blocked (400 ORDER_FULLY_REFUNDED)'
  );

  // 5. Concurrent Return Claims & Active Claim Uniqueness (Section 2)
  async function createDeliveredOrder(prefix) {
    const p2 = (await req('/api/orders/prepare-payment', {
      method: 'POST',
      body: { items: [{ productId: sp._id, qty: 1 }], countryCode: 'US', carrierCode: 'DHL', currency: 'USD', provider: 'stripe_sandbox' }
    }, buyerCookie)).data;
    const o2 = (await req('/api/orders/checkout', {
      method: 'POST',
      body: {
        items: [{ productId: sp._id, qty: 1 }],
        countryCode: 'US',
        carrierCode: 'DHL',
        currency: 'USD',
        provider: 'stripe_sandbox',
        orderRef: p2.orderRef,
        timestamp: p2.timestamp,
        hmacSignature: p2.hmacSignature,
        clientClaimedTotalUSD: p2.serverTotalUSD,
        idempotencyKey: `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      }
    }, buyerCookie)).data.order;
    await deliver(o2);
    return o2;
  }

  // 5a. Concurrent POST /api/returns for same order -> 1x201, 1x409 ACTIVE_RETURN_EXISTS, 1 open doc
  const concOrdA = await createDeliveredOrder('ret-conc-a');
  const [rc1, rc2] = await Promise.all([
    req('/api/returns', { method: 'POST', body: { orderId: concOrdA._id, reason: 'damaged_in_transit', description: 'Parallel claim 1', requestedRefundUSD: 15 } }, buyerCookie),
    req('/api/returns', { method: 'POST', body: { orderId: concOrdA._id, reason: 'damaged_in_transit', description: 'Parallel claim 2', requestedRefundUSD: 15 } }, buyerCookie)
  ]);
  const rcStatuses = [rc1.status, rc2.status].sort();
  const rcErrs = [rc1.data?.error, rc2.data?.error].filter(Boolean);
  const mineA = (await req('/api/returns/mine', {}, buyerCookie)).data.returns.filter((r) => r.orderId === concOrdA._id);
  assert(
    rcStatuses[0] === 201 && rcStatuses[1] === 409 && rcErrs.includes('ACTIVE_RETURN_EXISTS') && mineA.length === 1,
    'Concurrent duplicate POST /api/returns yields 1x201 + 1x409 ACTIVE_RETURN_EXISTS and 1 open claim'
  );

  // 5b. Blocked while existing claim is `approved`
  const openClaimA = mineA[0];
  await req(`/api/returns/${openClaimA._id}`, { method: 'PATCH', body: { status: 'approved', resolutionNote: 'Approved claim' } }, adminCookie);
  const whileApproved = await req('/api/returns', {
    method: 'POST',
    body: { orderId: concOrdA._id, reason: 'wrong_item', description: 'Should fail while approved', requestedRefundUSD: 10 }
  }, buyerCookie);
  assert(
    whileApproved.status === 409 && whileApproved.data.error === 'ACTIVE_RETURN_EXISTS',
    'New return request blocked with 409 ACTIVE_RETURN_EXISTS while existing claim is approved'
  );

  // 5c. Concurrent status resolution (rejected) racing with new POST /api/returns never leaves > 1 open claim
  const [resRejA, newAfterRejA] = await Promise.all([
    req(`/api/returns/${openClaimA._id}`, { method: 'PATCH', body: { status: 'rejected', resolutionNote: 'Rejected race' } }, adminCookie),
    req('/api/returns', { method: 'POST', body: { orderId: concOrdA._id, reason: 'missing_parts', description: 'Race right after reject', requestedRefundUSD: 12 } }, buyerCookie)
  ]);
  const openAfterRaceA = (await req('/api/returns/mine', {}, buyerCookie)).data.returns.filter(
    (r) => r.orderId === concOrdA._id && ['pending', 'approved'].includes(r.status)
  );
  assert(
    resRejA.status === 200 &&
      [201, 409].includes(newAfterRejA.status) &&
      openAfterRaceA.length <= 1,
    `Concurrent reject + new return preserves invariant (openCount=${openAfterRaceA.length}, newStatus=${newAfterRejA.status})`
  );

  // 5d. After rejection, Buyer can cleanly submit a fresh claim; two different orders can both open claims concurrently
  const concOrdB = await createDeliveredOrder('ret-conc-b');
  const concOrdC = await createDeliveredOrder('ret-conc-c');
  const [diffB, diffC] = await Promise.all([
    req('/api/returns', { method: 'POST', body: { orderId: concOrdB._id, reason: 'wrong_item', description: 'Order B claim', requestedRefundUSD: 10 } }, buyerCookie),
    req('/api/returns', { method: 'POST', body: { orderId: concOrdC._id, reason: 'wrong_item', description: 'Order C claim', requestedRefundUSD: 10 } }, buyerCookie)
  ]);
  assert(diffB.status === 201 && diffC.status === 201, 'Two distinct orders can concurrently open return claims (201 + 201)');

  console.log(`\nALL ${passed}/${passed} SETTLEMENT & PAYOUT TESTS PASSED 100%!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
