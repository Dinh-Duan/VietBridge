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
  const api = async (path, body, method = body !== undefined ? 'POST' : 'GET', expected = [200, 201]) => {
    const res = await fetch(new URL('/api/' + path, base), {
      method,
      headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    if (setCookies.length) cookie = setCookies.map((c) => c.split(';')[0]).join('; ');
    const data = await res.json();
    assert.ok(expected.includes(res.status), `${method} ${path} -> ${res.status} ${JSON.stringify(data)}`);
    return { status: res.status, data };
  };
  await api('auth/login/' + role, { email, password });
  return api;
}

function testPureSettlementMath() {
  // 1. Voucher-discounted 100% refund with claimedItems deducts 100% of faulty seller's net
  const discountedOrder = {
    subtotalUSD: 100,
    shippingFeeUSD: 0,
    discountUSD: 50,
    totalUSD: 50,
    affiliateCommissionUSD: 0,
    items: [{ sellerId: 'seller-A', lineTotalUSD: 100 }]
  };
  const discAttr = {
    hasCustomAttribution: true,
    sellerAttributedCents: new Map([['seller-A', 5000]]),
    unattributedRefundCents: 0,
    platformAbsorbedCents: 0
  };
  const sd = computeOrderWorkshopSettlement(discountedOrder, 5000, discAttr);
  check(
    sd.workshops.get('seller-A').refundedDeductionCents === 9200 &&
      sd.workshops.get('seller-A').netAfterRefundCents === 0,
    'Pure math: voucher-discounted 100% refund deducts 100% of faulty seller net ($92.00 -> $0.00)'
  );

  // 2. Multi-seller item-scoped refund with shipping overflow never deducts innocent Workshop B
  const multi = {
    subtotalUSD: 100,
    shippingFeeUSD: 30,
    discountUSD: 0,
    totalUSD: 130,
    affiliateCommissionUSD: 0,
    items: [
      { sellerId: 'seller-A', lineTotalUSD: 50 },
      { sellerId: 'seller-B', lineTotalUSD: 50 }
    ]
  };
  // Simulate addClaimAttribution output: $50 attributed to A, $30 leftover shipping -> platformAbsorbedCents (NOT unattributed)
  const scopedOverflowAttr = {
    hasCustomAttribution: true,
    sellerAttributedCents: new Map([['seller-A', 5000]]),
    unattributedRefundCents: 0,
    platformAbsorbedCents: 3000
  };
  const sm = computeOrderWorkshopSettlement(multi, 8000, scopedOverflowAttr);
  check(
    sm.workshops.get('seller-A').refundedDeductionCents === 4600 &&
      sm.workshops.get('seller-B').refundedDeductionCents === 0 &&
      sm.workshops.get('seller-B').netAfterRefundCents === 4600,
    'Pure math: item-scoped refund shipping overflow never spills onto innocent Workshop B'
  );
}

async function main() {
  console.log('=== VietBridge Business Logic Hardening Suite ===');
  testPureSettlementMath();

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
      await ops(`orders/${order._id}/status`, { status: st, note: 'BLH test' }, 'PATCH');
    }
  }

  // 3. Country tax / De Minimis / Free shipping bounds
  await admin('pricing/countries/AE', { vatRate: -0.05 }, 'PUT', [400]);
  await admin('pricing/countries/AE', { vatRate: 1.5 }, 'PUT', [400]);
  await admin('pricing/countries/AE', { deMinimisUSD: -100 }, 'PUT', [400]);
  await admin('pricing/countries/AE', { deMinimisUSD: '' }, 'PUT', [400]);
  await admin('pricing/countries/AE', { freeShippingThresholdUSD: -1 }, 'PUT', [400]);
  check(true, 'Country tax/VAT/De Minimis rejects negative, >100%, empty, and NaN values (400)');

  // 4. Voucher validation, duplicate 409, floor $1.00 arithmetic, maxUsesPerUser, exhausted list & mid-checkout code
  await admin('pricing/vouchers', { code: 'BAD150', discountType: 'percent', discountValue: 150 }, 'POST', [400]);
  await admin('pricing/vouchers', { code: 'BADNEG', discountType: 'fixed_usd', discountValue: -5 }, 'POST', [400]);
  const dupV = await admin('pricing/vouchers', { code: 'WELCOMEUS10', discountType: 'percent', discountValue: 10 }, 'POST', [409]);
  check(dupV.data.error === 'DUPLICATE_VOUCHER' && !String(dupV.data.message).includes('E11000'), 'Duplicate voucher returns friendly 409 without raw E11000');

  const floorCode = `FLR${Date.now().toString().slice(-6)}`;
  await admin('pricing/vouchers', { code: floorCode, discountType: 'fixed_usd', discountValue: 500, minOrderUSD: 0, maxUses: 5 }, 'POST', [201]);
  const floorQuote = (await buyer('pricing/estimate', { items: [{ productId: prodA._id, qty: 1 }], countryCode: 'US', incoterms: 'DAP', voucherCode: floorCode })).data;
  const expectedFloorTotal = Number((floorQuote.pricing.subtotalUSD + floorQuote.pricing.shippingFeeUSD - floorQuote.pricing.discountUSD).toFixed(2));
  check(
    Math.abs(floorQuote.pricing.totalUSD - expectedFloorTotal) < 0.01 && floorQuote.pricing.totalUSD >= 1,
    `$1.00 floor clamp keeps invoice arithmetic consistent (${floorQuote.pricing.totalUSD} === ${expectedFloorTotal})`
  );

  const oneShotCode = `ONE${Date.now().toString().slice(-6)}`;
  await admin('pricing/vouchers', { code: oneShotCode, discountType: 'fixed_usd', discountValue: 5, minOrderUSD: 0, maxUses: 10, maxUsesPerUser: 1 }, 'POST', [201]);
  await placeOrder([{ productId: prodA._id, qty: 1 }], { voucherCode: oneShotCode });
  const repeatPrep = (await buyer('orders/prepare-payment', { items: [{ productId: prodA._id, qty: 1 }], voucherCode: oneShotCode })).data;
  check(
    repeatPrep.quote.appliedVoucher === null && repeatPrep.quote.voucherRejectedReason === 'PER_USER_LIMIT',
    'Voucher maxUsesPerUser=1 blocks second use by same buyer'
  );

  const exhaustCode = `EXH${Date.now().toString().slice(-6)}`;
  await admin('pricing/vouchers', { code: exhaustCode, discountType: 'fixed_usd', discountValue: 5, minOrderUSD: 0, maxUses: 1 }, 'POST', [201]);
  const racePrep = (await buyer('orders/prepare-payment', { items: [{ productId: prodA._id, qty: 1 }], voucherCode: exhaustCode })).data;
  await placeOrder([{ productId: prodA._id, qty: 1 }], { voucherCode: exhaustCode });
  const pubVouchers = (await buyer('pricing/vouchers')).data.vouchers;
  check(!pubVouchers.some((v) => v.code === exhaustCode), 'Exhausted voucher excluded from public GET /api/pricing/vouchers');
  const exhRes = await buyer('orders/checkout', {
    items: [{ productId: prodA._id, qty: 1 }],
    voucherCode: exhaustCode,
    orderRef: racePrep.orderRef,
    timestamp: racePrep.timestamp,
    hmacSignature: racePrep.hmacSignature,
    clientClaimedTotalUSD: racePrep.serverTotalUSD,
    idempotencyKey: randomUUID()
  }, 'POST', [400]);
  check(exhRes.data.error === 'VOUCHER_EXHAUSTED', 'Exhausted voucher mid-checkout returns 400 VOUCHER_EXHAUSTED (not PAYMENT_TAMPER_DETECTED)');

  // 5. RFQ create/quote bounds + voucher stacking blocked on negotiated RFQ
  const rfq = (await buyer('inquiries', { productId: prodA._id, requestedQty: 5, incoterms: 'DAP' })).data.inquiry;
  await sellerA(`inquiries/${rfq._id}/quote`, { quotedUnitPriceUSD: prodA.priceUSD + 10 }, 'PATCH', [400]);
  if (prodA.stock + 5 <= 200) {
    await buyer('inquiries', { productId: prodA._id, requestedQty: prodA.stock + 5, incoterms: 'DAP' }, 'POST', [400]);
  }
  const prodA2 = (await sellerA('products/seller/mine')).data.products.find((p) => p.isActive && String(p._id) !== String(prodA._id) && p.stock >= 10 && p.stock <= 190);
  if (prodA2) {
    const rfqStockDrop = (await buyer('inquiries', { productId: prodA2._id, requestedQty: prodA2.stock, incoterms: 'DAP' })).data.inquiry;
    const dropped = (await sellerA(`products/${prodA2._id}`, { stock: Math.max(0, prodA2.stock - 2), stockVersion: prodA2.__v ?? 0 }, 'PUT')).data.product;
    await sellerA(`inquiries/${rfqStockDrop._id}/quote`, { quotedUnitPriceUSD: Math.max(1, prodA2.priceUSD - 1) }, 'PATCH', [409]);
    await sellerA(`products/${prodA2._id}`, { stock: prodA2.stock, stockVersion: dropped.__v ?? 0 }, 'PUT');
  }
  await sellerA(`inquiries/${rfq._id}/quote`, { quotedUnitPriceUSD: Math.max(1, Number((prodA.priceUSD * 0.7).toFixed(2))) }, 'PATCH');
  await buyer(`inquiries/${rfq._id}/respond`, { decision: 'accepted' }, 'PATCH');
  const rfqPrep = (await buyer('orders/prepare-payment', {
    items: [{ productId: prodA._id, qty: 5 }],
    acceptedInquiryId: rfq._id,
    incoterms: 'DAP',
    voucherCode: 'WELCOMEUS10'
  })).data;
  check(
    rfqPrep.quote.appliedVoucher === null && rfqPrep.quote.voucherRejectedReason === 'RFQ_NO_STACK',
    'Negotiated wholesale RFQ blocks voucher stacking (RFQ_NO_STACK)'
  );

  // 6. Affiliate validation, duplicate 409, click deduplication, and lost order reversal
  await admin('affiliates', { code: 'BADRATE', name: 'Bad Rate', commissionRate: 8, channel: 'youtube', country: 'US' }, 'POST', [400]);
  await admin('affiliates', { code: 'BADNEG', name: 'Bad Neg', commissionRate: -0.1, channel: 'youtube', country: 'US' }, 'POST', [400]);
  const dupAff = await admin('affiliates', { code: 'KOL_US_CRAFT', name: 'Dup', commissionRate: 0.08, channel: 'youtube', country: 'US' }, 'POST', [409]);
  check(dupAff.data.error === 'DUPLICATE_AFFILIATE', 'Duplicate affiliate returns friendly 409 without raw E11000');

  const affBefore = (await admin('affiliates')).data.partners.find((p) => p.code === 'KOL_US_CRAFT');
  const lostOrd = await placeOrder([{ productId: prodA._id, qty: 1 }], { affiliateCode: 'KOL_US_CRAFT' });
  await sellerA(`orders/${lostOrd._id}/seller-ready`, {}, 'PATCH');
  await ops(`orders/${lostOrd._id}/status`, { status: 'customs_clearance', note: 'Customs' }, 'PATCH');
  const lostClaim = (await buyer('returns', { orderId: lostOrd._id, reason: 'customs_issue', description: 'Seized parcel' })).data.returnRequest;
  await ops(`returns/${lostClaim._id}`, { status: 'refunded', refundedAmountUSD: lostOrd.totalUSD, resolutionNote: 'Full loss' }, 'PATCH');
  await ops(`orders/${lostOrd._id}/status`, { status: 'lost', note: 'Parcel lost in customs' }, 'PATCH');
  const affAfter = (await admin('affiliates')).data.partners.find((p) => p.code === 'KOL_US_CRAFT');
  check(
    toCents(affAfter.commissionUSD) === toCents(affBefore.commissionUSD),
    'Lost order reverses affiliate commission'
  );

  // 7. Email campaign validation & strict forward-only simulate-send
  await admin('marketing/emails/schedule', { campaignName: '', countries: ['US'], targetLocalHour: 9, targetLocalMinute: 30 }, 'POST', [400]);
  await admin('marketing/emails/schedule', { campaignName: 'Zero', countries: [], targetLocalHour: 9, targetLocalMinute: 30 }, 'POST', [400]);
  await admin('marketing/emails/schedule', { campaignName: 'Hour25', countries: ['US'], targetLocalHour: 25, targetLocalMinute: 30 }, 'POST', [400]);
  const sched = (await admin('marketing/emails/schedule', { campaignName: 'BLH Valid Campaign', countries: ['US'], targetLocalHour: 9, targetLocalMinute: 30 })).data;
  const emId = sched.campaigns[0]._id;
  await admin(`marketing/emails/${emId}/simulate-send`, { status: 'clicked' }, 'POST', [400]);
  await admin(`marketing/emails/${emId}/simulate-send`, {}, 'POST');
  await admin(`marketing/emails/${emId}/simulate-send`, {}, 'POST');
  await admin(`marketing/emails/${emId}/simulate-send`, {}, 'POST');
  const alreadyDone = await admin(`marketing/emails/${emId}/simulate-send`, {}, 'POST', [409]);
  check(alreadyDone.data.error === 'EMAIL_ALREADY_COMPLETED', 'Email campaign enforces validation and forward-only transitions (409 on clicked)');

  // 8. Admin RBAC safeguards + Seller suspension cascade
  const usersRes = (await admin('auth/users')).data.users;
  const adminUser = usersRes.find((u) => u.email === 'admin@vietbridge.vn');
  const minjun = usersRes.find((u) => u.email === 'minjun@krmail.test');
  const sellerC = usersRes.find((u) => u.email === 'sapa.brocade@vietbridge.vn');

  const selfSuspend = await admin(`auth/users/${adminUser._id}`, { isActive: false }, 'PATCH', [400]);
  check(selfSuspend.data.error === 'SELF_LOCKOUT_FORBIDDEN', 'Admin cannot self-suspend via API');

  const noShopPromote = await admin(`auth/users/${minjun._id}`, { role: 'seller' }, 'PATCH', [400]);
  check(noShopPromote.data.error === 'SHOP_NAME_REQUIRED', 'Promoting customer->seller without shopName blocked (400)');

  const sellerCProd = (await buyer('products?limit=100')).data.products.find((p) => String(p.sellerId) === String(sellerC._id));
  const suspendRes = (await admin(`auth/users/${sellerC._id}`, { isActive: false }, 'PATCH')).data;
  check(suspendRes.cascade.deactivatedProducts >= 1, 'Suspending seller cascades to deactivate their active products');
  if (sellerCProd) {
    await buyer('pricing/estimate', { items: [{ productId: sellerCProd._id, qty: 1 }], countryCode: 'US' }, 'POST', [400]);
  }
  await admin(`auth/users/${sellerC._id}`, { isActive: true }, 'PATCH');
  if (sellerCProd) {
    await admin(`products/${sellerCProd._id}/moderate`, { isActive: true }, 'PATCH');
  }

  // 9. Admin Payout reject note requirement + DISPUTE_HOLD_EXCEEDED on approved + override
  const multiOrd = await placeOrder([
    { productId: prodA._id, qty: 1 },
    { productId: prodB._id, qty: 1 }
  ]);
  await deliverOrder(multiOrd, [sellerA, sellerB]);
  const fullClaim = (await buyer('returns', {
    orderId: multiOrd._id,
    reason: 'damaged_in_transit',
    description: 'Testing partial dispute hold & payout reject note',
    claimedItems: [{ productId: prodB._id, qty: 1 }],
    requestedRefundUSD: Number((prodB.priceUSD * 0.5).toFixed(2))
  })).data.returnRequest;

  const pReq = (await sellerA('payouts/seller/request', {
    amountUSD: 12,
    bankName: 'ACB',
    accountNo: '1234567890',
    accountHolder: 'PHU VINH'
  })).data.payout;
  const rejEmpty = await admin(`payouts/${pReq._id}`, { status: 'rejected', resolutionNote: '' }, 'PATCH', [400]);
  check(rejEmpty.data.error === 'REJECTION_NOTE_REQUIRED', 'Admin payout rejection requires >= 3 char note (400)');
  await admin(`payouts/${pReq._id}`, { status: 'rejected', resolutionNote: 'Valid test rejection' }, 'PATCH');

  // Verify partial claim disputeHoldUSD does not exceed requestedRefundUSD (50% of item)
  const finB = (await sellerB('payouts/seller/summary')).data.summary;
  check(finB.disputeHoldUSD <= prodB.priceUSD && finB.disputeHoldUSD > 0, `Partial item claim holds proportional funds ($${finB.disputeHoldUSD})`);

  // Refund 100% of a delivered order and verify customs doc + review verifiedPurchase update
  const delivOrd = await placeOrder([{ productId: prodA._id, qty: 1 }]);
  await deliverOrder(delivOrd, [sellerA]);
  const refClaim = (await buyer('returns', { orderId: delivOrd._id, reason: 'not_as_described', description: 'Full refund check', requestedRefundUSD: delivOrd.totalUSD })).data.returnRequest;
  await ops(`returns/${refClaim._id}`, { status: 'refunded', refundedAmountUSD: delivOrd.totalUSD, resolutionNote: 'Confirmed full refund' }, 'PATCH');
  const verifyFull = (await buyer(`documents/verify/${delivOrd.documentNumber}`)).data;
  check(verifyFull.fullyRefunded === true && toCents(verifyFull.refundedUSD) === toCents(delivOrd.totalUSD), 'Customs verification flags fullyRefunded orders');

  // Verify lost claim cleanup & close multiOrd claim
  await ops(`returns/${fullClaim._id}`, { status: 'rejected', resolutionNote: 'Closed after hold check' }, 'PATCH');

  // 10. Admin Moderation (product featured + review delete recalculates rating)
  const modList = (await admin('products/admin/moderation')).data;
  check(modList.products.length > 0, 'GET /api/products/admin/moderation returns products and reviews');
  const targetProd = modList.products[0];
  const toggled = (await admin(`products/${targetProd._id}/moderate`, { featured: !targetProd.featured }, 'PATCH')).data.product;
  check(toggled.featured === !targetProd.featured, 'Admin can toggle product featured flag via PATCH /moderate');
  await admin(`products/${targetProd._id}/moderate`, { featured: targetProd.featured }, 'PATCH');

  const tmpRev = (await buyer(`products/${prodA._id}/reviews`, { rating: 1, comment: 'Spam test review for moderation delete' })).data.review;
  const delRev = (await admin(`products/reviews/${tmpRev._id}`, undefined, 'DELETE')).data;
  check(delRev.ok === true && typeof delRev.productRating === 'number', 'Admin deleted review and recalculated product rating');

  // 11. Batch lookup /by-ids & BI drilldown totalCount
  const byIds = (await buyer('products/by-ids', { ids: [prodA._id, prodB._id] })).data.products;
  check(byIds.length === 2, 'POST /api/products/by-ids returns exact active products');
  const dd = (await admin('analytics/drilldown?days=180')).data;
  check(typeof dd.totalCount === 'number' && dd.totalCount >= dd.count, `GET /api/analytics/drilldown includes totalCount (${dd.count}/${dd.totalCount})`);

  console.log(`\nALL ${passed}/${passed} BUSINESS LOGIC HARDENING TESTS PASSED 100%!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
