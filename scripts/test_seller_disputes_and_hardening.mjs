// Run against an isolated disposable USE_MEMORY_DB=true server (default http://127.0.0.1:5095).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { computeOrderWorkshopSettlement, toCents } from '../backend/src/services/settlementService.js';

const base = new URL(process.env.E2E_BASE_URL || 'http://127.0.0.1:5095');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));

let passed = 0;
function check(cond, label) {
  assert.ok(cond, label);
  passed += 1;
  console.log(`  [PASS] ${passed}. ${label}`);
}

async function client(role, email, password) {
  let cookie = '';
  const api = async (path, body, method = body ? 'POST' : 'GET', expected = [200, 201]) => {
    const res = await fetch(new URL('/api/' + path, base), {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
    const data = await res.json();
    assert.ok(expected.includes(res.status), `${method} ${path} -> ${res.status} ${JSON.stringify(data)}`);
    return { status: res.status, data };
  };
  api.rawFetch = (path, init = {}) =>
    fetch(new URL('/api/' + path, base), {
      ...init,
      headers: { Cookie: cookie, ...(init.headers || {}) }
    });
  await api('auth/login/' + role, { email, password });
  return api;
}

function testPureItemAttributionMath() {
  const multi = {
    subtotalUSD: 250,
    totalUSD: 290,
    affiliateCommissionUSD: 0,
    items: [
      { sellerId: 'seller-A', lineTotalUSD: 200 },
      { sellerId: 'seller-B', lineTotalUSD: 50 }
    ]
  };
  const attr = {
    hasCustomAttribution: true,
    sellerAttributedCents: new Map([['seller-B', 5000]]),
    unattributedRefundCents: 0,
    platformAbsorbedCents: 0
  };
  const s = computeOrderWorkshopSettlement(multi, 5000, attr);
  check(
    s.workshops.get('seller-A').refundedDeductionCents === 0 &&
      s.workshops.get('seller-B').refundedDeductionCents === 4600 &&
      s.workshops.get('seller-B').netAfterRefundCents === 0,
    'Pure math: item-level attribution deducts 100% from faulty Seller B and $0 from innocent Seller A'
  );

  const carrierAttr = {
    hasCustomAttribution: true,
    sellerAttributedCents: new Map(),
    unattributedRefundCents: 0,
    platformAbsorbedCents: 5000
  };
  const sc = computeOrderWorkshopSettlement(multi, 5000, carrierAttr);
  check(
    sc.workshops.get('seller-A').refundedDeductionCents === 0 &&
      sc.workshops.get('seller-B').refundedDeductionCents === 0,
    'Pure math: carrier/platform-fault refund deducts $0 from all workshops'
  );
}

async function main() {
  console.log('=== VietBridge Seller Disputes & Workflow Hardening Suite ===');
  testPureItemAttributionMath();

  const buyer = await client('customer', 'buyer@vietbridge.com', 'Buyer@123');
  const sellerA = await client('seller', 'seller@vietbridge.vn', 'Seller@123');
  const sellerB = await client('seller', 'battrang.ceramic@vietbridge.vn', 'Seller@123');
  const ops = await client('operator', 'operator@vietbridge.vn', 'Operator@123');
  const admin = await client('admin', 'admin@vietbridge.vn', 'Admin@123');

  const prodA = (await sellerA('products/seller/mine')).data.products.find((p) => p.isActive && p.stock >= 30);
  const prodB = (await sellerB('products/seller/mine')).data.products.find((p) => p.isActive && p.stock >= 30);

  async function placeOrder(items, extra = {}) {
    const prep = (await buyer('orders/prepare-payment', { items, ...extra }, 'POST')).data;
    return (
      await buyer(
        'orders/checkout',
        {
          items,
          ...extra,
          orderRef: prep.orderRef,
          timestamp: prep.timestamp,
          hmacSignature: prep.hmacSignature,
          clientClaimedTotalUSD: prep.serverTotalUSD,
          idempotencyKey: randomUUID()
        },
        'POST',
        [201]
      )
    ).data.order;
  }

  async function deliverOrder(order, sellers = [sellerA]) {
    for (const s of sellers) {
      await s(`orders/${order._id}/seller-ready`, {}, 'PATCH');
    }
    for (const st of ['customs_clearance', 'cleared', 'in_transit', 'delivered']) {
      await ops(`orders/${order._id}/status`, { status: st, note: 'Test step' }, 'PATCH');
    }
  }

  // 1. Tier pricing negative/inverted validation + featured stripped + self-review blocked + ?minPrice=abc
  await sellerA(`products/${prodA._id}`, { tierPricing: [{ minQty: 5, priceUSD: -10 }] }, 'PUT', [400]);
  await sellerA(`products/${prodA._id}`, { tierPricing: [{ minQty: 5, priceUSD: prodA.priceUSD + 10 }] }, 'PUT', [400]);
  check(true, 'Negative and above-retail tierPricing rejected (400)');

  const featAttempt = (await sellerA(`products/${prodA._id}`, { featured: true }, 'PUT')).data.product;
  const origFeat = prodA.featured;
  check(featAttempt.featured === origFeat, 'Seller PUT cannot self-promote product featured flag');

  await sellerA(`products/${prodA.slug}/reviews`, { rating: 5, comment: 'Self review attempt' }, 'POST', [403]);
  check(true, 'Seller blocked from reviewing own product (403)');

  const badFilter = await buyer('products?minPrice=abc', undefined, 'GET', [400]);
  check(badFilter.status === 400, 'Malformed ?minPrice=abc returns clean 400 instead of 500 CastError');

  // 2. Spoofed MIME upload rejected by magic bytes
  const fd = new FormData();
  fd.append('images', new Blob(['<script>alert(1)</script>'], { type: 'image/jpeg' }), 'fake.jpg');
  const spoofRes = await sellerA.rawFetch('uploads/images', { method: 'POST', body: fd });
  check(spoofRes.status === 400, 'Spoofed MIME upload rejected by magic-byte validation (400)');

  // 3. Multi-seller item-level ReturnRequest, Seller Returns Inbox, Counter-Response, Payout Dispute Hold
  const multiOrder = await placeOrder([
    { productId: prodA._id, qty: 1 },
    { productId: prodB._id, qty: 1 }
  ]);
  await deliverOrder(multiOrder, [sellerA, sellerB]);

  const finBBefore = (await sellerB('payouts/seller/summary')).data.summary;
  const finABefore = (await sellerA('payouts/seller/summary')).data.summary;

  const claimRes = (
    await buyer(
      'returns',
      {
        orderId: multiOrder._id,
        reason: 'damaged_in_transit',
        description: 'Ceramic item arrived cracked; bamboo item is intact.',
        claimedItems: [{ productId: prodB._id, qty: 1 }],
        requestedRefundUSD: prodB.priceUSD
      },
      'POST',
      [201]
    )
  ).data.returnRequest;

  const sellerBReturns = (await sellerB('returns/seller')).data.returns;
  const sellerAReturns = (await sellerA('returns/seller')).data.returns;
  check(
    sellerBReturns.some((r) => r._id === claimRes._id) &&
      !sellerAReturns.some((r) => r._id === claimRes._id),
    'GET /api/returns/seller scopes item-level claim strictly to affected workshop (Seller B only)'
  );

  // Seller B submits counter-dispute response
  const resp = (
    await sellerB(
      `returns/${claimRes._id}/seller-response`,
      { decision: 'dispute', comment: 'Packed with triple bubble wrap; courier dropped carton.' },
      'POST'
    )
  ).data.sellerResponse;
  check(resp.decision === 'dispute', 'Seller submitted counter-dispute response');

  // Operator sees enriched orderContext + sellerResponses
  const opsClaim = (await ops(`returns?search=${encodeURIComponent(multiOrder.orderNumber)}`)).data.returns.find(
    (r) => r._id === claimRes._id
  );
  check(
    Boolean(opsClaim?.orderContext?.items?.length === 2 && opsClaim?.sellerResponses?.length === 1),
    'Operator GET /api/returns includes orderContext and sellerResponses'
  );

  // Delivery blocked while open return exists (test on separate in-transit order)
  const transitOrd = await placeOrder([{ productId: prodA._id, qty: 1 }]);
  await sellerA(`orders/${transitOrd._id}/seller-ready`, {}, 'PATCH');
  for (const st of ['customs_clearance', 'cleared', 'in_transit']) {
    await ops(`orders/${transitOrd._id}/status`, { status: st, note: 'Transit' }, 'PATCH');
  }
  const transitClaim = (
    await buyer('returns', { orderId: transitOrd._id, reason: 'shipment_issue', description: 'Tracking stalled 10 days' }, 'POST', [201])
  ).data.returnRequest;
  await buyer(`orders/${transitOrd._id}/confirm-delivery`, {}, 'POST', [409]);
  await ops(`orders/${transitOrd._id}/status`, { status: 'delivered', note: 'Attempt close' }, 'PATCH', [409]);
  check(true, 'confirm-delivery and Operator delivered transition blocked while open return exists (409)');
  await ops(`returns/${transitClaim._id}`, { status: 'rejected', resolutionNote: 'Parcel located and cleared.' }, 'PATCH');

  // Payout dispute hold blocks requesting full balance while Seller B has an open claim
  const finBOpen = (await sellerB('payouts/seller/summary')).data.summary;
  check(finBOpen.disputeHoldUSD > 0 && finBOpen.safeWithdrawableUSD < finBOpen.availableBalanceUSD, 'Open return claim places disputeHoldUSD on affected seller');
  const blockedPayout = await sellerB(
    'payouts/seller/request',
    {
      amountUSD: finBOpen.availableBalanceUSD,
      bankName: 'Vietcombank',
      accountNo: '0011005556666',
      accountHolder: 'BAT TRANG KILN'
    },
    'POST',
    [400]
  );
  check(blockedPayout.data.error === 'DISPUTE_HOLD_EXCEEDED', 'Payout exceeding safeWithdrawableUSD blocked by DISPUTE_HOLD_EXCEEDED');

  // Seller can cancel own pending payout
  const pendingPayout = (
    await sellerA('payouts/seller/request', {
      amountUSD: 15,
      bankName: 'Vietcombank',
      accountNo: '0011004445555',
      accountHolder: 'PHU VINH',
      idempotencyKey: `idem-po-${Date.now()}`
    }, 'POST', [201])
  ).data.payout;
  const cancelledPayout = (await sellerA(`payouts/seller/${pendingPayout._id}/cancel`, {}, 'POST')).data.payout;
  check(cancelledPayout.status === 'cancelled', 'Seller cancelled own pending payout request');

  // Rejecting return without note is blocked (400)
  await ops(`returns/${claimRes._id}`, { status: 'rejected', resolutionNote: '' }, 'PATCH', [400]);

  // Refund with faultParty=seller deducts ONLY from Seller B (not innocent Seller A)
  await ops(
    `returns/${claimRes._id}`,
    {
      status: 'refunded',
      faultParty: 'seller',
      refundedAmountUSD: prodB.priceUSD,
      resolutionNote: 'Confirmed hairline crack from workshop packing.'
    },
    'PATCH'
  );
  const finAAfter = (await sellerA('payouts/seller/summary')).data.summary;
  const finBAfter = (await sellerB('payouts/seller/summary')).data.summary;
  check(
    toCents(finAAfter.refundedDeductionUSD) === toCents(finABefore.refundedDeductionUSD) &&
      toCents(finBAfter.refundedDeductionUSD) > toCents(finBBefore.refundedDeductionUSD),
    'Multi-seller refund attributed strictly to faulty Seller B; innocent Seller A untouched'
  );

  // 4. Seller canRecall:false requires overrideUnrecalled and skips restock for that workshop
  const recallOrd = await placeOrder([{ productId: prodA._id, qty: 2 }]);
  const stockBeforeRecall = (await buyer(`products/${prodA._id}`)).data.product.stock;
  await sellerA(`orders/${recallOrd._id}/seller-ready`, {}, 'PATCH');
  const reqCancel = (await buyer(`orders/${recallOrd._id}/cancel`, { reason: 'Changed mind' }, 'POST')).data.order;
  await sellerA(
    `orders/${recallOrd._id}/recall`,
    { requestedAt: reqCancel.cancellation.requestedAt, canRecall: false },
    'PATCH'
  );
  const blockedApprove = await ops(
    `orders/${recallOrd._id}/cancel`,
    { decision: 'approve', inventoryConfirmed: true, requestedAt: reqCancel.cancellation.requestedAt, reason: 'Force' },
    'POST',
    [409]
  );
  check(blockedApprove.data.code === 'UNRECALLED_WORKSHOP_GOODS' || blockedApprove.data.error === 'UNRECALLED_WORKSHOP_GOODS', 'Approving cancellation blocked (409) when seller reported canRecall:false');
  await ops(
    `orders/${recallOrd._id}/cancel`,
    { decision: 'approve', inventoryConfirmed: true, overrideUnrecalled: true, requestedAt: reqCancel.cancellation.requestedAt, reason: 'Force approved with override' },
    'POST'
  );
  const stockAfterOverride = (await buyer(`products/${prodA._id}`)).data.product.stock;
  check(stockAfterOverride === stockBeforeRecall, 'Override cancellation skipped restocking unrecalled workshop inventory');

  // 5. RFQ: cancel release on order cancel + TOCTOU expectedQuotedUnitPriceUSD + cancel open RFQ
  const rfq = (await buyer('inquiries', { productId: prodA._id, requestedQty: 5, incoterms: 'DDP' }, 'POST', [201])).data.inquiry;
  await sellerA(`inquiries/${rfq._id}/quote`, { quotedUnitPriceUSD: 20, leadTimeDays: 7 }, 'PATCH');
  const toctou = await buyer(
    `inquiries/${rfq._id}/respond`,
    { decision: 'accepted', expectedQuotedUnitPriceUSD: 15 },
    'PATCH',
    [409]
  );
  check(toctou.data.error === 'QUOTE_PRICE_CHANGED', 'RFQ accept rejects stale quoted price (409 QUOTE_PRICE_CHANGED)');
  await buyer(`inquiries/${rfq._id}/respond`, { decision: 'accepted', expectedQuotedUnitPriceUSD: 20 }, 'PATCH');
  const rfqOrd = await placeOrder([{ productId: prodA._id, qty: 5 }], { acceptedInquiryId: rfq._id, incoterms: 'DDP' });
  await buyer(`orders/${rfqOrd._id}/cancel`, { reason: 'Wrong address' }, 'POST');
  const rfqAfterCancel = (await buyer('inquiries/mine')).data.inquiries.find((i) => i._id === rfq._id);
  check(rfqAfterCancel.status === 'accepted', 'Cancelling RFQ order releases inquiryId back to usable accepted state');
  await buyer(`inquiries/${rfq._id}/cancel`, {}, 'POST');

  // 6. Direct messages history > 120 keeps newest messages after reload
  const conv = (await buyer('messages/conversations', { sellerId: prodA.sellerId, productId: prodA._id }, 'POST', [201])).data.conversation;
  for (let i = 1; i <= 125; i += 1) {
    await buyer(`messages/conversations/${conv._id}/messages`, { body: `Bulk msg #${i}` }, 'POST', [201]);
  }
  const history = (await sellerA(`messages/conversations/${conv._id}`)).data.messages;
  check(
    history.length === 120 && history[history.length - 1].body === 'Bulk msg #125',
    'GET /api/messages/conversations/:id returns latest 120 messages in chronological order (fixes #121+ loss)'
  );

  // 7. Seller Review Delete Reply
  const revRes = (await buyer(`products/${prodA.slug}/reviews`, { rating: 5, comment: 'Great weave!' }, 'POST', [201])).data.review;
  await sellerA(`products/reviews/${revRes._id}/reply`, { text: 'Thank you very much!' }, 'PATCH');
  const delRep = await sellerA(`products/reviews/${revRes._id}/reply`, undefined, 'DELETE');
  check(delRep.status === 200 && !delRep.data.review.sellerReply.text, 'Seller can delete their own review reply');

  console.log(`\nALL ${passed}/${passed} SELLER DISPUTES & HARDENING CHECKS PASSED 100%!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
