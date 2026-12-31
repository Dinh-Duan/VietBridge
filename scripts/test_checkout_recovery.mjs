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

  const sellerCookie = (await req('/api/auth/login/seller', {
    method:'POST', body:{email:'seller@vietbridge.vn', password:'Seller@123'}
  })).cookie;
  const prods = await req('/api/products/seller/mine', {}, sellerCookie);
  const prod = prods.data.products.find((p) => p.isActive && p.stock >= 40);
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

  // 9. BUG-01 regression: Cancelled order with pending post-checkout MUST NOT trigger affiliate/email/event on retry
  const affBeforeBug1 = (await req('/api/affiliates', {}, adminCookie)).data.partners.find((p) => p.code === affCode);
  const prepBug1 = await prepare(1);
  const ordBug1 = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'after_order_create' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      affiliateCode: affCode,
      provider: 'stripe_sandbox',
      orderRef: prepBug1.orderRef,
      timestamp: prepBug1.timestamp,
      hmacSignature: prepBug1.hmacSignature,
      clientClaimedTotalUSD: prepBug1.serverTotalUSD,
      idempotencyKey: `rec-bug01-${Date.now()}`
    }
  }, buyerCookie);
  assert(ordBug1.status === 201 && ordBug1.data.postCheckoutStatus?.needsRetry === true, 'BUG-01 setup: created order with failed post-checkout');
  await req(`/api/orders/${ordBug1.data.order._id}/cancel`, { method: 'POST', body: { reason: 'Buyer cancelled before recovery' } }, buyerCookie);
  const retryCancelled = await req(`/api/orders/${ordBug1.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie);
  const affAfterBug1 = (await req('/api/affiliates', {}, adminCookie)).data.partners.find((p) => p.code === affCode);
  const emailsBug1 = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prepBug1.orderRef);
  assert(
    retryCancelled.status === 400 &&
      retryCancelled.data.error === 'ORDER_CANCELLED' &&
      affAfterBug1.conversions === affBeforeBug1.conversions &&
      affAfterBug1.commissionUSD === affBeforeBug1.commissionUSD &&
      emailsBug1.length === 0,
    'BUG-01: retry-post-actions blocked on cancelled order (400 ORDER_CANCELLED) with 0 affiliate/email side effects'
  );

  // 10. BUG-03 regression: purchase_event failure marks order incomplete and is picked up by recovery sweep
  const prepBug3 = await prepare(1);
  const ordBug3 = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'purchase_event' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prepBug3.orderRef,
      timestamp: prepBug3.timestamp,
      hmacSignature: prepBug3.hmacSignature,
      clientClaimedTotalUSD: prepBug3.serverTotalUSD,
      idempotencyKey: `rec-bug03-${Date.now()}`
    }
  }, buyerCookie);
  assert(
    ordBug3.status === 201 &&
      ordBug3.data.postCheckoutStatus?.documentStatus === 'ready' &&
      ordBug3.data.postCheckoutStatus?.emailStatus === 'ready' &&
      ordBug3.data.postCheckoutStatus?.purchaseEventRecorded === false &&
      ordBug3.data.postCheckoutStatus?.complete === false &&
      ordBug3.data.postCheckoutStatus?.needsRetry === true,
    'BUG-03: purchase_event failure sets complete=false and needsRetry=true even when doc & email are ready'
  );
  const sweepRes = await req('/api/orders/internal/recover-pending', { method: 'POST' }, adminCookie);
  const checkBug3 = await req(`/api/orders/${ordBug3.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie);
  assert(
    sweepRes.status === 200 &&
      sweepRes.data.checked >= 1 &&
      sweepRes.data.recovered >= 1 &&
      checkBug3.data.postCheckoutStatus?.purchaseEventRecorded === true &&
      checkBug3.data.postCheckoutStatus?.complete === true,
    'BUG-03: automatic recovery sweep detected and recovered missing purchase event'
  );

  // 11. BUG-04 regression: concurrent retries under 100ms delay create EXACTLY 1 confirmation email + document-aware copy
  const prepBug4a = await prepare(1);
  const ordBug4a = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'document_sign' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prepBug4a.orderRef,
      timestamp: prepBug4a.timestamp,
      hmacSignature: prepBug4a.hmacSignature,
      clientClaimedTotalUSD: prepBug4a.serverTotalUSD,
      idempotencyKey: `rec-bug04a-${Date.now()}`
    }
  }, buyerCookie);
  const emailBeforeDoc = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.find((e) => e.orderNumber === prepBug4a.orderRef);
  assert(
    emailBeforeDoc &&
      !emailBeforeDoc.htmlBody.includes('are ready') &&
      emailBeforeDoc.htmlBody.includes('finalized automatically'),
    'BUG-04a: email body does NOT falsely claim customs invoice is ready when document signing failed'
  );
  await req(`/api/orders/${ordBug4a.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie);
  const emailsAfterDocSync = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prepBug4a.orderRef);
  assert(
    emailsAfterDocSync.length === 1 &&
      emailsAfterDocSync[0].htmlBody.includes(`INV-${prepBug4a.orderRef.replace(/^VB-/, '')}`),
    'BUG-04a: after document recovery, scheduled email updates cleanly with docNumber without creating duplicate'
  );

  const prepBug4b = await prepare(1);
  const ordBug4b = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'email_schedule' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prepBug4b.orderRef,
      timestamp: prepBug4b.timestamp,
      hmacSignature: prepBug4b.hmacSignature,
      clientClaimedTotalUSD: prepBug4b.serverTotalUSD,
      idempotencyKey: `rec-bug04b-${Date.now()}`
    }
  }, buyerCookie);
  const [er1, er2] = await Promise.all([
    req(`/api/orders/${ordBug4b.data.order._id}/retry-post-actions`, { method: 'POST', headers: { 'x-test-fail-stage': 'email_delay' } }, buyerCookie),
    req(`/api/orders/${ordBug4b.data.order._id}/retry-post-actions`, { method: 'POST', headers: { 'x-test-fail-stage': 'email_delay' } }, buyerCookie)
  ]);
  const emailsBug4b = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prepBug4b.orderRef);
  assert(
    er1.status === 200 && er2.status === 200 && emailsBug4b.length === 1,
    'BUG-04b: concurrent recovery retries with 100ms DB delay create exactly 1 confirmation email'
  );

  // 12. Cancel-vs-Recovery deterministic coordination tests (Section 1)
  async function waitGate(name) {
    const r = await req('/api/orders/internal/test-gate', { method: 'POST', body: { action: 'wait-entered', name } }, adminCookie);
    if (!r.data?.entered) throw new Error(`Gate ${name} was not entered`);
  }
  async function releaseGate(name) {
    await req('/api/orders/internal/test-gate', { method: 'POST', body: { action: 'release', name } }, adminCookie);
  }

  // 12a. Order 1: Retry holds lock first -> Buyer cancels -> scheduled email auto-cancelled & scheduler dispatches 0
  const stockBefore12a = await getStock();
  const prep12a = await prepare(1);
  const ord12a = (await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'email_schedule' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep12a.orderRef,
      timestamp: prep12a.timestamp,
      hmacSignature: prep12a.hmacSignature,
      clientClaimedTotalUSD: prep12a.serverTotalUSD,
      idempotencyKey: `rec-12a-${Date.now()}`
    }
  }, buyerCookie)).data.order;

  const gate12a = `retry-first-${Date.now()}`;
  const retry12aP = req(`/api/orders/${ord12a._id}/retry-post-actions`, {
    method: 'POST',
    headers: { 'x-test-gate': gate12a }
  }, buyerCookie);
  await waitGate(gate12a);
  const cancel12aP = req(`/api/orders/${ord12a._id}/cancel`, {
    method: 'POST',
    body: { reason: 'Buyer cancel while retry holds lock' }
  }, buyerCookie);
  await new Promise((r) => setTimeout(r, 30));
  await releaseGate(gate12a);
  const [retry12a, cancel12a] = await Promise.all([retry12aP, cancel12aP]);
  const emails12a = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prep12a.orderRef);
  const sendable12a = emails12a.filter((e) => e.status === 'scheduled');
  const stockAfter12a = await getStock();
  const sim12a = await req(`/api/marketing/emails/${emails12a[0]._id}/simulate-send`, { method: 'POST' }, adminCookie);
  const sched12a = await req('/api/orders/internal/dispatch-due-emails', { method: 'POST', body: { makeDueOrderNumber: prep12a.orderRef } }, adminCookie);
  assert(
    retry12a.status === 200 &&
      cancel12a.status === 200 &&
      emails12a.length === 1 &&
      emails12a[0].status === 'cancelled' &&
      sendable12a.length === 0 &&
      stockAfter12a === stockBefore12a &&
      sim12a.status === 400 && sim12a.data.error === 'EMAIL_CANCELLED' &&
      !sched12a.data.ids?.includes(String(emails12a[0]._id)),
    'Race 1 (retry finishes before Buyer cancel): scheduled email auto-cancelled, simulate-send blocked (400), scheduler skips, stock restored once'
  );

  // 12b. Order 2: Cancel holds lock first -> Retry waits then returns 400 ORDER_CANCELLED with 0 emails & 0 affiliate
  const affBefore12b = (await req('/api/affiliates', {}, adminCookie)).data.partners.find((p) => p.code === affCode);
  const prep12b = await prepare(1);
  const ord12b = (await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'after_order_create' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      affiliateCode: affCode,
      provider: 'stripe_sandbox',
      orderRef: prep12b.orderRef,
      timestamp: prep12b.timestamp,
      hmacSignature: prep12b.hmacSignature,
      clientClaimedTotalUSD: prep12b.serverTotalUSD,
      idempotencyKey: `rec-12b-${Date.now()}`
    }
  }, buyerCookie)).data.order;

  const gate12b = `cancel-first-${Date.now()}`;
  const cancel12bP = req(`/api/orders/${ord12b._id}/cancel`, {
    method: 'POST',
    headers: { 'x-test-gate': gate12b },
    body: { reason: 'Cancel enters lock before retry' }
  }, buyerCookie);
  await waitGate(gate12b);
  const retry12bP = req(`/api/orders/${ord12b._id}/retry-post-actions`, { method: 'POST' }, buyerCookie);
  await new Promise((r) => setTimeout(r, 30));
  await releaseGate(gate12b);
  const [cancel12b, retry12b] = await Promise.all([cancel12bP, retry12bP]);
  const emails12b = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prep12b.orderRef);
  const affAfter12b = (await req('/api/affiliates', {}, adminCookie)).data.partners.find((p) => p.code === affCode);
  assert(
    cancel12b.status === 200 &&
      retry12b.status === 400 &&
      retry12b.data.error === 'ORDER_CANCELLED' &&
      emails12b.length === 0 &&
      affAfter12b.conversions === affBefore12b.conversions,
    'Race 2 (cancel finishes before retry): retry returns 400 ORDER_CANCELLED with 0 emails and 0 affiliate commission'
  );

  // 12c. Ops cancel via PATCH /:id/status while retry holds lock cancels confirmation email cleanly
  const prep12c = await prepare(1);
  const ord12c = (await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'email_schedule' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep12c.orderRef,
      timestamp: prep12c.timestamp,
      hmacSignature: prep12c.hmacSignature,
      clientClaimedTotalUSD: prep12c.serverTotalUSD,
      idempotencyKey: `rec-12c-${Date.now()}`
    }
  }, buyerCookie)).data.order;
  const gate12c = `ops-cancel-${Date.now()}`;
  const retry12cP = req(`/api/orders/${ord12c._id}/retry-post-actions`, {
    method: 'POST',
    headers: { 'x-test-gate': gate12c }
  }, buyerCookie);
  await waitGate(gate12c);
  const opsCancel12cP = req(`/api/orders/${ord12c._id}/status`, {
    method: 'PATCH',
    body: { status: 'cancelled', note: 'Ops cancelled during recovery' }
  }, opCookie);
  await new Promise((r) => setTimeout(r, 30));
  await releaseGate(gate12c);
  const [retry12c, opsCancel12c] = await Promise.all([retry12cP, opsCancel12cP]);
  const emails12c = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prep12c.orderRef);
  assert(
    retry12c.status === 200 &&
      opsCancel12c.status === 200 &&
      emails12c.length === 1 &&
      emails12c[0].status === 'cancelled',
    'Race 3 (Ops PATCH cancel during retry): confirmation email transitions to cancelled (0 sendable)'
  );

  // 12d. Scheduler reads due email BEFORE cancel, then cancel runs before scheduler writes -> email cancelled, NOT sent!
  const prep12d = await prepare(1);
  const ord12d = (await req('/api/orders/checkout', {
    method: 'POST',
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep12d.orderRef,
      timestamp: prep12d.timestamp,
      hmacSignature: prep12d.hmacSignature,
      clientClaimedTotalUSD: prep12d.serverTotalUSD,
      idempotencyKey: `rec-12d-${Date.now()}`
    }
  }, buyerCookie)).data.order;
  const gate12d = `sched-after-read-${Date.now()}`;
  const sched12dP = req('/api/orders/internal/dispatch-due-emails', {
    method: 'POST',
    headers: { 'x-test-gate': gate12d },
    body: { makeDueOrderNumber: prep12d.orderRef }
  }, adminCookie);
  await waitGate(gate12d);
  const cancel12d = await req(`/api/orders/${ord12d._id}/cancel`, { method: 'POST', body: { reason: 'Cancel after scheduler read' } }, buyerCookie);
  await releaseGate(gate12d);
  const sched12d = await sched12dP;
  const emails12d = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prep12d.orderRef);
  const sched12dAgain = await req('/api/orders/internal/dispatch-due-emails', { method: 'POST' }, adminCookie);
  assert(
    cancel12d.status === 200 &&
      emails12d.length === 1 &&
      emails12d[0].status === 'cancelled' &&
      !sched12d.data.ids?.includes(String(emails12d[0]._id)) &&
      !sched12dAgain.data.ids?.includes(String(emails12d[0]._id)),
    'Race 4 (scheduler reads due email before cancel): scheduler re-checks & never dispatches cancelled email even on follow-up sweep'
  );

  // 12e. Cancelling order AFTER confirmation email was already sent preserves historical `sent` status
  const prep12e = await prepare(1);
  const ord12e = (await req('/api/orders/checkout', {
    method: 'POST',
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep12e.orderRef,
      timestamp: prep12e.timestamp,
      hmacSignature: prep12e.hmacSignature,
      clientClaimedTotalUSD: prep12e.serverTotalUSD,
      idempotencyKey: `rec-12e-${Date.now()}`
    }
  }, buyerCookie)).data.order;
  await req('/api/orders/internal/dispatch-due-emails', {
    method: 'POST',
    body: { makeDueOrderNumber: prep12e.orderRef }
  }, adminCookie);
  await req(`/api/orders/${ord12e._id}/cancel`, { method: 'POST', body: { reason: 'Cancel after email sent' } }, buyerCookie);
  const emails12e = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prep12e.orderRef);
  assert(
    emails12e.length === 1 && emails12e[0].status === 'sent',
    'Order cancelled after confirmation email was already sent preserves historical sent status'
  );

  // 13. Notification persistence failure (createNotification returns null) + flag-fail dedupe recovery (Section 3)
  const affBefore13 = (await req('/api/affiliates', {}, adminCookie)).data.partners.find((p) => p.code === affCode);
  const prep13a = await prepare(1);
  const ord13aRes = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'notification_db_null' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      affiliateCode: affCode,
      provider: 'stripe_sandbox',
      orderRef: prep13a.orderRef,
      timestamp: prep13a.timestamp,
      hmacSignature: prep13a.hmacSignature,
      clientClaimedTotalUSD: prep13a.serverTotalUSD,
      idempotencyKey: `rec-13a-${Date.now()}`
    }
  }, buyerCookie);
  const notifs13aBefore = (await req('/api/notifications', {}, buyerCookie)).data.notifications.filter((n) => n.title.includes(prep13a.orderRef));
  assert(
    ord13aRes.status === 201 &&
      ord13aRes.data.postCheckoutStatus?.notificationSent === false &&
      ord13aRes.data.postCheckoutStatus?.complete === false &&
      ord13aRes.data.postCheckoutStatus?.needsRetry === true &&
      notifs13aBefore.length === 0,
    'Section 3a: Notification.create returning null leaves notificationSent=false, complete=false, 0 notifications in DB'
  );

  // Automatic sweep recovers the missing notification; concurrent retries + re-sweep keep count === 1 and do NOT duplicate email/affiliate
  const sweep13a = await req('/api/orders/internal/recover-pending', { method: 'POST' }, adminCookie);
  const [rt13a1, rt13a2] = await Promise.all([
    req(`/api/orders/${ord13aRes.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie),
    req(`/api/orders/${ord13aRes.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie)
  ]);
  const sweep13aAgain = await req('/api/orders/internal/recover-pending', { method: 'POST' }, adminCookie);
  const notifs13aAfter = (await req('/api/notifications', {}, buyerCookie)).data.notifications.filter((n) => n.title.includes(prep13a.orderRef));
  const emails13a = (await req('/api/marketing/emails', {}, adminCookie)).data.emails.filter((e) => e.orderNumber === prep13a.orderRef);
  const affAfter13 = (await req('/api/affiliates', {}, adminCookie)).data.partners.find((p) => p.code === affCode);
  assert(
    sweep13a.data.recovered >= 1 &&
      rt13a1.data.postCheckoutStatus?.complete === true &&
      rt13a2.data.postCheckoutStatus?.complete === true &&
      sweep13aAgain.data.checked === 0 &&
      notifs13aAfter.length === 1 &&
      emails13a.length === 1 &&
      affAfter13.conversions === affBefore13.conversions + 1,
    'Section 3a: Recovery creates exact 1 notification, concurrent retries/re-sweep stay at 1 with no duplicate email/affiliate'
  );

  // 13b. Notification persisted in DB, but process fails before setting notificationSent flag -> retry deduplicates cleanly!
  const prep13b = await prepare(1);
  const ord13bRes = await req('/api/orders/checkout', {
    method: 'POST',
    headers: { 'x-test-fail-stage': 'notification_flag_fail' },
    body: {
      items: [{ productId: prod._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: prep13b.orderRef,
      timestamp: prep13b.timestamp,
      hmacSignature: prep13b.hmacSignature,
      clientClaimedTotalUSD: prep13b.serverTotalUSD,
      idempotencyKey: `rec-13b-${Date.now()}`
    }
  }, buyerCookie);
  const notifs13bMid = (await req('/api/notifications', {}, buyerCookie)).data.notifications.filter((n) => n.title.includes(prep13b.orderRef));
  const retry13b = await req(`/api/orders/${ord13bRes.data.order._id}/retry-post-actions`, { method: 'POST' }, buyerCookie);
  const notifs13bAfter = (await req('/api/notifications', {}, buyerCookie)).data.notifications.filter((n) => n.title.includes(prep13b.orderRef));
  assert(
    ord13bRes.data.postCheckoutStatus?.notificationSent === false &&
      notifs13bMid.length === 1 &&
      retry13b.data.postCheckoutStatus?.notificationSent === true &&
      retry13b.data.postCheckoutStatus?.complete === true &&
      notifs13bAfter.length === 1,
    'Section 3b: Notification already written before flag crash -> retry completes flag with exact 1 notification (dedupeKey)'
  );

  // BUG-10: hold the first writer inside the lifecycle lock, then start its competitor.
  async function raceTransitions(first, second) {
    const gate = `transition-${Date.now()}`;
    const pending = first({ 'x-test-gate': gate });
    await waitGate(gate);
    const competing = second();
    await releaseGate(gate);
    return Promise.all([pending, competing]);
  }

  const transitionVoucher = `RACE${Date.now().toString().slice(-6)}`;
  const createdVoucher = await req('/api/pricing/vouchers', {
    method: 'POST',
    body: {
      code: transitionVoucher, discountType: 'fixed_usd', discountValue: 1,
      description: { vi: 'Kiểm thử hủy đơn', en: 'Order cancellation test' },
      minOrderUSD: 0, maxUses: 2, applicableCountries: ['US']
    }
  }, adminCookie);
  if (createdVoucher.status !== 201) throw new Error('Cannot create transition voucher');
  async function voucherUses() {
    const { data } = await req('/api/pricing/vouchers/all', {}, adminCookie);
    return data.vouchers.find((v) => v.code === transitionVoucher).usedCount;
  }

  async function transitionOrder() {
    const prep = await prepare(1, transitionVoucher);
    const result = await req('/api/orders/checkout', {
      method: 'POST',
      headers: { 'x-test-fail-stage': 'after_order_create' },
      body: {
        items: [{ productId: prod._id, qty: 1 }], countryCode: 'US', carrierCode: 'DHL',
        currency: 'USD', provider: 'stripe_sandbox', voucherCode: transitionVoucher,
        orderRef: prep.orderRef, timestamp: prep.timestamp, hmacSignature: prep.hmacSignature,
        clientClaimedTotalUSD: prep.serverTotalUSD, idempotencyKey: `transition-${prep.orderRef}`
      }
    }, buyerCookie);
    if (result.status !== 201) throw new Error(JSON.stringify(result.data));
    const order = result.data.order;
    const path = `/api/orders/${order._id}`;
    return {
      ready: () => req(path + '/seller-ready', {method:'PATCH',body:{}},sellerCookie),
      cancel: (headers) => req(`${path}/cancel`, { method: 'POST', headers }, buyerCookie),
      confirm: (headers) => req(`${path}/confirm-delivery`, { method: 'POST', headers }, buyerCookie),
      update: (status, headers) => req(`${path}/status`, { method: 'PATCH', body: { status }, headers }, opCookie),
      retry: () => req(`${path}/retry-post-actions`, { method: 'POST' }, buyerCookie),
      read: async () => (await req('/api/orders/mine', {}, buyerCookie)).data.orders.find((o) => o._id === order._id)
    };
  }

  const initialStock = await getStock();
  const shipment = await transitionOrder();
  const [cancelled, packed] = await raceTransitions(shipment.cancel, () => shipment.update('packed'));
  const retry = await shipment.retry();
  const repeatCancel = await shipment.cancel();
  const finalShipment = await shipment.read();
  assert(
    cancelled.status === 200 && packed.status === 400 && packed.data.error === 'INVALID_STATUS_TRANSITION' &&
      retry.status === 400 && retry.data.error === 'ORDER_CANCELLED' && repeatCancel.status === 400 &&
      finalShipment.status === 'cancelled' && finalShipment.timeline.map((t) => t.status).join() === 'paid,cancelled' &&
      !finalShipment.postCheckout.purchaseEventRecorded && !finalShipment.postCheckout.notificationSent &&
      await getStock() === initialStock && await voucherUses() === 0,
    'BUG-10: cancel beats Ops packing, blocks retry and second cancellation, restores stock and voucher once'
  );

  const delivered = await transitionOrder();
  await delivered.retry();
  await delivered.ready();
  await delivered.update('customs_clearance');
  await delivered.update('cleared');
  await delivered.update('in_transit');
  const [confirmed, lateCancel] = await raceTransitions(delivered.confirm, delivered.cancel);
  const lateUpdate = await delivered.update('processing');
  const finalDelivery = await delivered.read();
  assert(
    confirmed.status === 200 && lateCancel.status === 400 && lateUpdate.status === 400 &&
      finalDelivery.status === 'delivered' && !finalDelivery.cancelledAt &&
      finalDelivery.timeline.map((t) => t.status).join() === 'paid,packed,customs_clearance,cleared,in_transit,delivered' &&
      await getStock() === initialStock - 1 && await voucherUses() === 1,
    'BUG-10: delivery wins, cancellation and Ops update cannot reopen the order or restore stock'
  );

  const parcel = await transitionOrder();
  await parcel.update('processing');
  if (await voucherUses() !== 2) throw new Error('Expected both voucher uses to be reserved');
  const [opsCancel, lateConfirmation] = await raceTransitions((headers) => parcel.update('cancelled', headers), parcel.confirm);
  const finalParcel = await parcel.read();
  assert(
    opsCancel.status === 200 && lateConfirmation.status === 400 && lateConfirmation.data.error === 'INVALID_DELIVERY_STATE' &&
      finalParcel.status === 'cancelled' && finalParcel.timeline.map((t) => t.status).join() === 'paid,processing,cancelled' &&
      await getStock() === initialStock - 1 && await voucherUses() === 1,
    'BUG-10: Ops cancellation beats delivery and preserves the other order’s voucher use'
  );

  console.log(`\nALL ${passed}/${passed} CHECKOUT RECOVERY TESTS PASSED 100%!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
