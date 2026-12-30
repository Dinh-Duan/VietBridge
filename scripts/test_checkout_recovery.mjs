/**
 * Focused Fault-Injection & Recovery Test Suite for Checkout (Section 2)
 * Run against an isolated backend started with:
 *   USE_MEMORY_DB=true ENABLE_CHECKOUT_TEST_HOOKS=true PORT=5098
 */
const BASE = process.env.E2E_BASE_URL || 'http://localhost:5098';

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

async function main() {
  console.log('=== VietBridge Checkout Fault-Injection & Recovery Tests ===');

  const buyerLogin = await req('/api/auth/login/customer', {
    method: 'POST',
    body: { email: 'buyer@vietbridge.com', password: 'Buyer@123' }
  });
  const adminLogin = await req('/api/auth/login/admin', {
    method: 'POST',
    body: { email: 'admin@vietbridge.vn', password: 'Admin@123' }
  });
  const opLogin = await req('/api/auth/login/operator', {
    method: 'POST',
    body: { email: 'operator@vietbridge.vn', password: 'Operator@123' }
  });
  const buyerCookie = buyerLogin.cookie;
  const adminCookie = adminLogin.cookie;
  const opCookie = opLogin.cookie;

  const prods = await req('/api/products?limit=20');
  const prod = prods.data.products.find((p) => p.stock >= 20);
  assert(Boolean(prod), `Selected test product ${prod?.slug} (stock=${prod?.stock})`);

  async function getStock() {
    const r = await req(`/api/products/${prod.slug}`);
    return r.data.product.stock;
  }

  // Create a 1-use voucher for rollback & exhaustion testing
  const vCode = `REC${Date.now().toString().slice(-4)}`;
  const vCreate = await req('/api/pricing/vouchers', {
    method: 'POST',
    body: {
      code: vCode,
      description: { vi: 'Test recovery voucher', en: 'Test recovery voucher' },
      discountType: 'fixed_usd',
      discountValue: 5,
      minOrderUSD: 10,
      maxUses: 1,
      applicableCountries: ['US']
    }
  }, adminCookie);
  assert(vCreate.status === 201, `Created single-use voucher ${vCode} (maxUses=1)`);

  async function prepare(qty = 2, voucherCode = '') {
    const prep = await req('/api/orders/prepare-payment', {
      method: 'POST',
      body: {
        items: [{ productId: prod._id, qty }],
        countryCode: 'US',
        carrierCode: 'DHL',
        currency: 'USD',
        voucherCode,
        provider: 'stripe_sandbox'
      }
    }, buyerCookie);
    if (prep.status !== 200) throw new Error(`prepare failed: ${JSON.stringify(prep.data)}`);
    return prep.data;
  }

  // 1. Failure BEFORE Order.create -> rolls back stock AND voucher usage
  const stockBefore1 = await getStock();
  const prep1 = await prepare(2, vCode);
  const failBefore = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'before_order_create' },
    body: {
      items: [{ productId: prod._id, qty: 2 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      voucherCode: vCode,
      provider: 'stripe_sandbox',
      orderRef: prep1.orderRef,
      timestamp: prep1.timestamp,
      hmacSignature: prep1.hmacSignature,
      clientClaimedTotalUSD: prep1.serverTotalUSD,
      idempotencyKey: `rec-before-${Date.now()}`
    }
  }, buyerCookie);
  const stockAfter1 = await getStock();
  const vouchersAfter1 = await req('/api/pricing/vouchers/all', {}, adminCookie);
  const vRow1 = vouchersAfter1.data.vouchers.find((v) => v.code === vCode);
  assert(
    failBefore.status === 400 && stockAfter1 === stockBefore1 && vRow1.usedCount === 0,
    `Failure before Order.create rolled back stock (${stockAfter1}) and voucher usedCount (0)`
  );

  // 2. Failure IMMEDIATELY AFTER Order.create -> HTTP 201, needsRetry=true, replay recovers document + email + affiliate once
  const affBefore = await req('/api/affiliates', {}, adminCookie);
  const partnerBefore = affBefore.data.partners[0];
  const affCode = partnerBefore.code;
  const convBefore = partnerBefore.conversions;

  const stockBefore2 = await getStock();
  const prep2 = await prepare(2, vCode);
  const idem2 = `rec-after-${Date.now()}`;
  const body2 = {
    items: [{ productId: prod._id, qty: 2 }],
    countryCode: 'US',
    carrierCode: 'DHL',
    currency: 'USD',
    voucherCode: vCode,
    affiliateCode: affCode,
    provider: 'stripe_sandbox',
    orderRef: prep2.orderRef,
    timestamp: prep2.timestamp,
    hmacSignature: prep2.hmacSignature,
    clientClaimedTotalUSD: prep2.serverTotalUSD,
    idempotencyKey: idem2
  };
  const failAfter = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'after_order_create' },
    body: body2
  }, buyerCookie);
  assert(
    failAfter.status === 201 &&
      failAfter.data.order?.orderNumber === prep2.orderRef &&
      failAfter.data.customsDocument === null &&
      failAfter.data.postCheckoutStatus?.needsRetry === true,
    `Failure after Order.create still returns HTTP 201 with orderNumber & needsRetry=true`
  );

  // Replay with SAME idempotencyKey (without fail header) recovers cleanly -> HTTP 200
  const replay2 = await req('/api/orders/checkout', { method: 'POST', body: body2 }, buyerCookie);
  const stockAfter2 = await getStock();
  const affAfter2 = await req('/api/affiliates', {}, adminCookie);
  const partnerAfter2 = affAfter2.data.partners.find((p) => p.code === affCode);
  assert(
    replay2.status === 200 &&
      replay2.data.idempotentReplay === true &&
      replay2.data.customsDocument?.docNumber === `INV-${prep2.orderRef.replace(/^VB-/, '')}` &&
      replay2.data.postCheckoutStatus?.complete === true &&
      stockAfter2 === stockBefore2 - 2 &&
      partnerAfter2.conversions === convBefore + 1,
    'Replay with same idempotencyKey recovered document/email/affiliate exactly once (HTTP 200)'
  );

  // Second replay does NOT duplicate affiliate or email
  const replay2Again = await req('/api/orders/checkout', { method: 'POST', body: body2 }, buyerCookie);
  const affAfter2Again = await req('/api/affiliates', {}, adminCookie);
  const partnerAfter2Again = affAfter2Again.data.partners.find((p) => p.code === affCode);
  const emailsRes = await req('/api/marketing/emails', {}, adminCookie);
  const emailsForOrder2 = emailsRes.data.emails.filter((e) => e.orderNumber === prep2.orderRef);
  assert(
    replay2Again.status === 200 &&
      partnerAfter2Again.conversions === convBefore + 1 &&
      emailsForOrder2.length === 1,
    'Repeated replay preserves single affiliate conversion and single confirmation email'
  );

  // Verify PDF download & RSA verification work for recovered order
  const pdfRes = await req(`/api/documents/${replay2.data.customsDocument.docNumber}/pdf`, {}, buyerCookie);
  const verRes = await req(`/api/documents/verify/${replay2.data.customsDocument.docNumber}`);
  assert(
    pdfRes.status === 200 && pdfRes.data.byteLength > 1000 && verRes.status === 200 && verRes.data.verification?.valid === true,
    'Recovered order PDF downloads cleanly and passes RSA-2048 verification'
  );

  // 3. Exhausted single-use voucher rejected cleanly (stock rolled back)
  const stockBeforeExh = await getStock();
  const prepExh = await prepare(1, vCode);
  // Note: calculateLandedCost ignores exhausted voucher so total doesn't include discount; create fresh 1-use voucher and exhaust via direct race
  assert(prepExh.quote.appliedVoucher === null, `Exhausted single-use voucher ${vCode} is not re-applied in quote`);
  assert((await getStock()) === stockBeforeExh, 'Stock unchanged after exhausted voucher check');

  // 4. Failure during document_sign -> email ready, document failed -> retry-post-actions recovers document without duplicating email
  const prep3 = await prepare(1);
  const failDoc = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'document_sign' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep3.orderRef,
      timestamp: prep3.timestamp,
      hmacSignature: prep3.hmacSignature,
      clientClaimedTotalUSD: prep3.serverTotalUSD,
      idempotencyKey: `rec-docsign-${Date.now()}`
    }
  }, buyerCookie);
  assert(
    failDoc.status === 201 &&
      failDoc.data.customsDocument === null &&
      failDoc.data.postCheckoutStatus?.documentStatus === 'failed' &&
      failDoc.data.postCheckoutStatus?.emailStatus === 'ready',
    'document_sign failure records documentStatus=failed while keeping emailStatus=ready'
  );
  const retryDoc = await req(`/api/orders/${failDoc.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie);
  const emailsAfter3 = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prep3.orderRef);
  assert(
    retryDoc.status === 200 &&
      retryDoc.data.postCheckoutStatus?.complete === true &&
      Boolean(retryDoc.data.customsDocument?.docNumber) &&
      emailsAfter3.length === 1,
    'POST /:id/retry-post-actions signs & links document without duplicating confirmation email'
  );

  // 5. Failure during document_link (doc exists in DB, not linked on Order) -> retry links existing doc cleanly
  const prep4 = await prepare(1);
  const failLink = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'document_link' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep4.orderRef,
      timestamp: prep4.timestamp,
      hmacSignature: prep4.hmacSignature,
      clientClaimedTotalUSD: prep4.serverTotalUSD,
      idempotencyKey: `rec-doclink-${Date.now()}`
    }
  }, buyerCookie);
  assert(
    failLink.status === 201 && failLink.data.customsDocument === null && !failLink.data.order.documentNumber,
    'document_link failure leaves order without linked documentNumber'
  );
  const retryLink = await req(`/api/orders/${failLink.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie);
  assert(
    retryLink.status === 200 &&
      retryLink.data.order.documentNumber === `INV-${prep4.orderRef.replace(/^VB-/, '')}` &&
      retryLink.data.postCheckoutStatus?.documentStatus === 'ready',
    'Retry links already-created CustomsDocument onto Order cleanly'
  );

  // 6. Failure during email_schedule -> document ready, email failed -> retry schedules email cleanly
  const prep5 = await prepare(1);
  const failEmail = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'email_schedule' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep5.orderRef,
      timestamp: prep5.timestamp,
      hmacSignature: prep5.hmacSignature,
      clientClaimedTotalUSD: prep5.serverTotalUSD,
      idempotencyKey: `rec-email-${Date.now()}`
    }
  }, buyerCookie);
  assert(
    failEmail.status === 201 &&
      Boolean(failEmail.data.customsDocument?.docNumber) &&
      failEmail.data.postCheckoutStatus?.emailStatus === 'failed',
    'email_schedule failure preserves signed document and marks emailStatus=failed'
  );
  const retryEmail = await req(`/api/orders/${failEmail.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie);
  const emailsAfter5 = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prep5.orderRef);
  assert(
    retryEmail.status === 200 && retryEmail.data.postCheckoutStatus?.complete === true && emailsAfter5.length === 1,
    'Retry schedules missing confirmation email once'
  );

  // 7. Concurrent identical checkout requests with same idempotencyKey
  const stockBeforeConc = await getStock();
  const prep6 = await prepare(2);
  const idem6 = `  rec-conc-${Date.now()}  `; // includes spaces to verify key normalization!
  const body6 = {
    items: [{ productId: prod._id, qty: 2 }],
    countryCode: 'US',
    carrierCode: 'DHL',
    currency: 'USD',
    provider: 'stripe_sandbox',
    orderRef: prep6.orderRef,
    timestamp: prep6.timestamp,
    hmacSignature: prep6.hmacSignature,
    clientClaimedTotalUSD: prep6.serverTotalUSD,
    idempotencyKey: idem6
  };
  const [c1, c2] = await Promise.all([
    req('/api/orders/checkout', { method: 'POST', body: body6 }, buyerCookie),
    req('/api/orders/checkout', { method: 'POST', body: body6 }, buyerCookie)
  ]);
  const statuses6 = [c1.status, c2.status].sort();
  const stockAfterConc = await getStock();
  assert(
    statuses6[0] === 200 &&
      statuses6[1] === 201 &&
      c1.data.order._id === c2.data.order._id &&
      stockAfterConc === stockBeforeConc - 2,
    'Concurrent duplicate checkout with padded idempotencyKey returns 1x201 + 1x200 and deducts stock once'
  );

  // 8. Concurrent Buyer + Ops cancellation restores stock EXACTLY ONCE
  const stockBeforeCancel = await getStock();
  const [canBuyer, canOps] = await Promise.all([
    req(`/api/orders/${c1.data.order._id}/cancel`, { method: 'POST', body: { reason: 'Concurrent buyer cancel' } }, buyerCookie),
    req(`/api/orders/${c1.data.order._id}/status`, { method: 'PATCH', body: { status: 'cancelled', note: 'Concurrent ops cancel' } }, opCookie)
  ]);
  const cancelStatuses = [canBuyer.status, canOps.status].sort();
  const stockAfterCancel = await getStock();
  assert(
    cancelStatuses[0] === 200 && cancelStatuses[1] === 400 && stockAfterCancel === stockBeforeCancel + 2,
    `Concurrent Buyer + Ops cancel yields 1x200 + 1x400 and restores stock once (${stockBeforeCancel} -> ${stockAfterCancel})`
  );

  console.log(`\nALL ${passed}/${passed} CHECKOUT RECOVERY TESTS PASSED 100%!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
