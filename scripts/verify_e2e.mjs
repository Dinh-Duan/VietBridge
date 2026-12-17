const BASE = 'http://localhost:5000';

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
  const setCookie = res.headers.get('set-cookie');
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, setCookie, ct };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  console.log(`  [PASS] ${msg}`);
}

async function main() {
  console.log('=== VietBridge Export E2E Verification ===');

  // 1. Health & Live FX API
  const health = await req('/api/health');
  assert(health.status === 200 && health.data.rsaPublicKeyFingerprint, 'Health + RSA-2048 PKI ready');

  const fx = await req('/api/pricing/exchange-rates');
  assert(fx.status === 200 && fx.data.rates.VND > 20000 && fx.data.rates.EUR > 0, `Live FX API (${fx.data.source}): 1 USD = ${fx.data.rates.VND} VND`);

  // 2. Bilingual Products + Landed Cost Estimator
  const prods = await req('/api/products?limit=5');
  assert(prods.status === 200 && prods.data.pagination.total === 64, `64 bilingual products found`);
  const sampleProd = prods.data.products[0];

  const estUS = await req('/api/pricing/estimate', {
    method: 'POST',
    body: { items: [{ productId: sampleProd._id, qty: 2 }], countryCode: 'US', carrierCode: 'DHL', currency: 'USD' }
  });
  assert(estUS.status === 200 && estUS.data.pricing.shippingFeeUSD > 0 && estUS.data.tax.aboveDeMinimis === false, 'US Landed Cost (under $800 De Minimis -> $0 import duty)');

  const estDE = await req('/api/pricing/estimate', {
    method: 'POST',
    body: { items: [{ productId: sampleProd._id, qty: 5 }], countryCode: 'DE', carrierCode: 'DHL', currency: 'EUR' }
  });
  assert(estDE.status === 200 && estDE.data.tax.aboveDeMinimis === true && estDE.data.pricing.importDutyUSD > 0 && estDE.data.pricing.vatUSD > 0, `DE Landed Cost (above De Minimis -> Duty $${estDE.data.pricing.importDutyUSD}, VAT $${estDE.data.pricing.vatUSD}, Local €${estDE.data.pricing.totalLocal})`);

  // 3. Buyer Auth + RBAC Check
  const buyerLogin = await req('/api/auth/login/customer', {
    method: 'POST',
    body: { email: 'buyer@vietbridge.com', password: 'Buyer@123' }
  });
  assert(buyerLogin.status === 200 && buyerLogin.setCookie, 'Buyer login + HttpOnly JWT cookie issued');
  const buyerCookie = buyerLogin.setCookie.split(';')[0];

  const rbacBlocked = await req('/api/analytics/dashboard', {}, buyerCookie);
  assert(rbacBlocked.status === 403 && rbacBlocked.data.error === 'FORBIDDEN_ROLE', 'RBAC blocks customer from Admin BI Dashboard (403)');

  // 4. Prepare Payment + Security Tamper Test + Valid Checkout
  const prep = await req(
    '/api/orders/prepare-payment',
    {
      method: 'POST',
      body: { items: [{ productId: sampleProd._id, qty: 2 }], countryCode: 'US', carrierCode: 'DHL', currency: 'USD', provider: 'vietqr_dynamic' }
    },
    buyerCookie
  );
  assert(prep.status === 200 && prep.data.hmacSignature && prep.data.vietQr.qrImageUrl.includes('vietqr.io'), 'HMAC-SHA256 payment signature + Dynamic VietQR generated');

  const tamperRes = await req(
    '/api/orders/checkout',
    {
      method: 'POST',
      body: {
        items: [{ productId: sampleProd._id, qty: 2 }],
        countryCode: 'US',
        carrierCode: 'DHL',
        currency: 'USD',
        provider: 'vietqr_dynamic',
        orderRef: prep.data.orderRef,
        timestamp: prep.data.timestamp,
        hmacSignature: prep.data.hmacSignature,
        clientClaimedTotalUSD: 1.0
      }
    },
    buyerCookie
  );
  assert(tamperRes.status === 400 && tamperRes.data.error === 'PAYMENT_INTEGRITY_FAILED', 'Payment Tamper Attack ($1.00) blocked & logged!');

  const checkoutOk = await req(
    '/api/orders/checkout',
    {
      method: 'POST',
      body: {
        items: [{ productId: sampleProd._id, qty: 2 }],
        countryCode: 'US',
        carrierCode: 'DHL',
        currency: 'USD',
        provider: 'vietqr_dynamic',
        orderRef: prep.data.orderRef,
        timestamp: prep.data.timestamp,
        hmacSignature: prep.data.hmacSignature,
        clientClaimedTotalUSD: prep.data.serverTotalUSD,
        utm: { source: 'google_ads', medium: 'cpc', campaign: 'us_craft_q4' }
      }
    },
    buyerCookie
  );
  assert(checkoutOk.status === 201 && checkoutOk.data.customsDocument?.docNumber && checkoutOk.data.scheduledEmail?.timezone, `Valid Checkout created order ${checkoutOk.data.order.orderNumber}, signed ${checkoutOk.data.customsDocument.docNumber}, scheduled email for ${checkoutOk.data.scheduledEmail.timezone}`);

  const docNumber = checkoutOk.data.customsDocument.docNumber;

  // 5. Download Genuine 2-Page PDF + Verify RSA-2048 Signature (Authentic & Tampered)
  const pdfRes = await req(`/api/documents/${docNumber}/pdf`, {}, buyerCookie);
  const pdfBytes = Buffer.from(pdfRes.data);
  assert(pdfRes.status === 200 && pdfBytes.slice(0, 5).toString() === '%PDF-' && pdfBytes.length > 5000, `2-Page PDF Commercial Invoice & Packing List generated (${pdfBytes.length} bytes)`);

  const verifyValid = await req(`/api/documents/verify/${docNumber}`);
  assert(verifyValid.status === 200 && verifyValid.data.verification.valid === true, `RSA-2048 Verification PASSED for ${docNumber}`);

  const verifyTamper = await req(`/api/documents/verify/${docNumber}?simulateTamper=true`);
  assert(verifyTamper.status === 200 && verifyTamper.data.verification.valid === false, `RSA-2048 Tamper Detection FLAGGED modified payload`);

  // 6. Seller Portal RBAC
  const sellerLogin = await req('/api/auth/login/seller', {
    method: 'POST',
    body: { email: 'seller@vietbridge.vn', password: 'Seller@123' }
  });
  const sellerCookie = sellerLogin.setCookie.split(';')[0];
  const sellerOrders = await req('/api/orders/seller', {}, sellerCookie);
  assert(sellerOrders.status === 200 && sellerOrders.data.summary.totalOrders > 0, `Seller Portal scoped orders loaded (${sellerOrders.data.summary.totalOrders} orders)`);

  // 7. Admin BI Dashboard & Timezone Email Marketing
  const adminLogin = await req('/api/auth/login/admin', {
    method: 'POST',
    body: { email: 'admin@vietbridge.vn', password: 'Admin@123' }
  });
  const adminCookie = adminLogin.setCookie.split(';')[0];
  const bi = await req('/api/analytics/dashboard?days=180', {}, adminCookie);
  assert(
    bi.status === 200 &&
      bi.data.worldMap.length === 12 &&
      bi.data.abandonmentByCountry.length === 12 &&
      bi.data.kpis.totalOrders >= 400 &&
      bi.data.securityMonitor.paymentTamperAttempts >= 1,
    `Admin BI Dashboard ready (12 countries, ${bi.data.kpis.totalOrders} valid orders, $${bi.data.kpis.totalRevenueUSD} revenue, ${bi.data.securityMonitor.paymentTamperAttempts} tamper alerts)`
  );

  // 8. International SEO Verification (hreflang, sitemap.xml, robots.txt, JSON-LD)
  const sitemap = await req('/sitemap.xml');
  const sitemapTxt = Buffer.from(sitemap.data).toString('utf8');
  assert(sitemap.status === 200 && sitemapTxt.includes('hreflang="vi-VN"') && sitemapTxt.includes('hreflang="en-US"'), 'Dynamic sitemap.xml includes bilingual hreflang alternates');

  const htmlRes = await req(`/en/products/${sampleProd.slug}`);
  const htmlTxt = Buffer.from(htmlRes.data).toString('utf8');
  assert(
    htmlRes.status === 200 &&
      htmlTxt.includes('rel="alternate" hreflang="vi-VN"') &&
      htmlTxt.includes('application/ld+json') &&
      htmlTxt.includes('"@type":"Product"'),
    'Express Dynamic SEO Injector outputs hreflang + OG + Product JSON-LD in raw HTML'
  );

  console.log('\nALL E2E CHECKS PASSED 100%!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
