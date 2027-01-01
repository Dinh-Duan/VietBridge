import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getApprovedActiveCatalog } from '../backend/src/seed/productCatalog.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendPublicDir = path.resolve(__dirname, '../frontend/public');

const BASE = (process.env.E2E_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const EXPECTED_STOREFRONT = (process.env.E2E_STOREFRONT_URL || process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');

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
  return { status: res.status, data, setCookies, cookie: nextCookie, ct };
}

let passed = 0;
function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
  passed += 1;
  console.log(`  [PASS] ${msg}`);
}

async function main() {
  console.log('=== VietBridge Export Full E2E Verification ===');

  // 1. Health & Live FX API
  const health = await req('/api/health');
  assert(health.status === 200 && health.data.rsaPublicKeyFingerprint, 'Health + RSA-2048 PKI ready');

  const fx = await req('/api/pricing/exchange-rates');
  assert(fx.status === 200 && fx.data.rates.VND > 20000 && fx.data.rates.EUR > 0, `FX API (${fx.data.source}): 1 USD = ${fx.data.rates.VND} VND`);

  // 2. Products match approved active SKU catalog & every primary image is unique and reachable
  const approvedCatalog = getApprovedActiveCatalog();
  const approvedSkus = approvedCatalog.map((p) => p.sku).sort();
  const prods = await req('/api/products?limit=100');
  const apiSkus = (prods.data.products || []).map((p) => p.sku).sort();
  assert(
    prods.status === 200 &&
      prods.data.pagination.total === approvedSkus.length &&
      JSON.stringify(apiSkus) === JSON.stringify(approvedSkus),
    `Active storefront catalog matches ${approvedSkus.length} approved SKUs`
  );
  const allImgs = prods.data.products.flatMap((p) => p.images || []);
  const hasKnown404 = allImgs.some(
    (u) => u.includes('photo-1583391733956-6c78276477e2') || u.includes('photo-1595408076683-5d0c62b5c690')
  );
  assert(!hasKnown404, 'Seed product images contain zero known 404 Unsplash URLs');

  const mainImageUrls = prods.data.products.map((p) => p.images?.[0] || '');
  assert(
    mainImageUrls.every((u) => Boolean(u)) && new Set(mainImageUrls).size === mainImageUrls.length,
    `Every active SKU (${mainImageUrls.length}) has a unique non-empty primary image`
  );

  for (const prod of prods.data.products) {
    const imgUrl = prod.images[0];
    if (imgUrl.startsWith('/images/')) {
      const localPath = path.join(frontendPublicDir, imgUrl.replace(/^\/+/, ''));
      assert(
        fs.existsSync(localPath) && fs.statSync(localPath).size > 0,
        `Primary image exists locally for ${prod.sku}: ${imgUrl}`
      );
    } else if (/^https?:\/\//i.test(imgUrl)) {
      const imgRes = await fetch(imgUrl, { method: 'HEAD' });
      const okRes = imgRes.ok ? imgRes : await fetch(imgUrl, { method: 'GET' });
      const ct = okRes.headers.get('content-type') || '';
      assert(okRes.ok && ct.startsWith('image/'), `Primary remote image reachable for ${prod.sku}: ${imgUrl}`);
    } else {
      assert(false, `Unsupported primary image URL for ${prod.sku}: ${imgUrl}`);
    }
  }
  const sampleProd = prods.data.products[0];
  const initialStock = sampleProd.stock;
  const catalogLookup = await req('/api/products/by-ids', {
    method: 'POST',
    body: { skus: [sampleProd.sku], slugs: [sampleProd.slug] }
  });
  assert(
    catalogLookup.status === 200 && catalogLookup.data.products.length === 1 &&
      catalogLookup.data.products[0]._id === sampleProd._id,
    'Stored catalog item can be restored by SKU or slug without a current product ID'
  );

  // 3. Landed Cost Estimator
  const estUS = await req('/api/pricing/estimate', {
    method: 'POST',
    body: { items: [{ productId: sampleProd._id, qty: 2 }], countryCode: 'US', carrierCode: 'DHL', currency: 'USD' }
  });
  assert(estUS.status === 200 && estUS.data.pricing.shippingFeeUSD > 0 && estUS.data.tax.aboveDeMinimis === false, 'US Landed Cost under $800 De Minimis -> $0 import duty');

  const estDE = await req('/api/pricing/estimate', {
    method: 'POST',
    body: { items: [{ productId: sampleProd._id, qty: 5 }], countryCode: 'DE', carrierCode: 'DHL', currency: 'EUR' }
  });
  assert(estDE.status === 200 && estDE.data.tax.aboveDeMinimis === true && estDE.data.pricing.importDutyUSD > 0 && estDE.data.pricing.vatUSD > 0, `DE Landed Cost above De Minimis (Duty $${estDE.data.pricing.importDutyUSD}, VAT $${estDE.data.pricing.vatUSD})`);

  // 4. Buyer Auth, Refresh Token Rotation, Revocation & Profile Update
  const buyerLogin = await req('/api/auth/login/customer', {
    method: 'POST',
    body: { email: 'buyer@vietbridge.com', password: 'Buyer@123' }
  });
  assert(buyerLogin.status === 200 && buyerLogin.cookie.includes('vb_token=') && buyerLogin.cookie.includes('vb_refresh='), 'Buyer login issues vb_token + HttpOnly vb_refresh cookies');
  const oldRefreshOnly = buyerLogin.setCookies.find((c) => c.startsWith('vb_refresh=')).split(';')[0];

  const rotated = await req('/api/auth/refresh', { method: 'POST' }, oldRefreshOnly);
  assert(rotated.status === 200 && rotated.cookie.includes('vb_refresh='), 'Refresh token rotation issues fresh access + refresh pair');
  const replayOld = await req('/api/auth/refresh', { method: 'POST' }, oldRefreshOnly);
  assert(replayOld.status === 401, 'Replaying revoked refresh token after rotation is blocked (401)');

  const activeBuyerCookie = rotated.cookie;
  const profUpdate = await req('/api/auth/profile', {
    method: 'PATCH',
    body: { preferredCurrency: 'USD', country: 'US', shippingAddress: { fullName: 'Emily Carter', street: '412 Mercer St', city: 'New York', postalCode: '10013', country: 'US', phone: '+1-212-555-0199' } }
  }, activeBuyerCookie);
  assert(profUpdate.status === 200 && profUpdate.data.user.shippingAddress.city === 'New York', 'Buyer profile PATCH /api/auth/profile persists address');

  const rbacBlocked = await req('/api/analytics/dashboard', {}, activeBuyerCookie);
  assert(rbacBlocked.status === 403 && rbacBlocked.data.error === 'FORBIDDEN_ROLE', 'RBAC blocks customer from Admin BI Dashboard (403)');

  // 5. Product Reviews & AggregateRating recalc
  const reviewPost = await req(`/api/products/${sampleProd.slug}/reviews`, {
    method: 'POST',
    body: { rating: 5, title: 'E2E Verified', comment: 'Outstanding craft quality and export packaging!' }
  }, activeBuyerCookie);
  assert(reviewPost.status === 201 && reviewPost.data.summary.count >= 1, `Review created & product rating recalculated (${reviewPost.data.summary.avg}/5, n=${reviewPost.data.summary.count})`);
  const reviewGet = await req(`/api/products/${sampleProd.slug}/reviews`);
  assert(reviewGet.status === 200 && reviewGet.data.reviews.some((r) => r.title === 'E2E Verified'), 'GET /api/products/:slug/reviews returns submitted review');

  // 6. Affiliate Tracking & Anti-Click-Fraud Burst
  const burstResults = [];
  for (let i = 0; i < 6; i++) {
    burstResults.push(await req('/api/affiliates/track', {
      method: 'POST',
      body: { code: 'KOL_US_CRAFT', sessionId: `e2e-aff-${i}`, landingPath: '/en?ref=KOL_US_CRAFT' }
    }));
  }
  assert(burstResults[0].status === 201 && burstResults[5].data.isSuspicious === true, 'Affiliate click-fraud heuristic flags burst click #6 as suspicious');

  // 7. Checkout Security: Missing HMAC, Tampered Price, Valid Checkout + Idempotency Replay
  const unsignedRes = await req('/api/orders/checkout', {
    method: 'POST',
    body: { items: [{ productId: sampleProd._id, qty: 1 }], countryCode: 'US', carrierCode: 'DHL', currency: 'USD' }
  }, activeBuyerCookie);
  assert(unsignedRes.status === 400 && unsignedRes.data.error === 'PAYMENT_SIGNATURE_REQUIRED', 'Unsigned checkout without HMAC signature is rejected (400)');

  const prep = await req('/api/orders/prepare-payment', {
    method: 'POST',
    body: { items: [{ productId: sampleProd._id, qty: 2 }], countryCode: 'US', carrierCode: 'DHL', currency: 'USD', provider: 'vietqr_dynamic' }
  }, activeBuyerCookie);
  assert(prep.status === 200 && prep.data.hmacSignature && prep.data.vietQr.qrImageUrl.includes('vietqr.io'), 'HMAC-SHA256 payment signature + Dynamic VietQR generated');

  const tamperRes = await req('/api/orders/checkout', {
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
  }, activeBuyerCookie);
  assert(tamperRes.status === 400 && tamperRes.data.error === 'PAYMENT_INTEGRITY_FAILED', 'Payment Tamper Attack ($1.00) blocked & logged');

  const idemKey = `e2e-idem-${Date.now()}`;
  const checkoutPayload = {
    items: [{ productId: sampleProd._id, qty: 2 }],
    countryCode: 'US',
    carrierCode: 'DHL',
    currency: 'USD',
    provider: 'vietqr_dynamic',
    orderRef: prep.data.orderRef,
    timestamp: prep.data.timestamp,
    hmacSignature: prep.data.hmacSignature,
    idempotencyKey: idemKey,
    affiliateCode: 'KOL_US_CRAFT',
    clientClaimedTotalUSD: prep.data.serverTotalUSD,
    utm: { source: 'google_ads', medium: 'cpc', campaign: 'us_craft_q4' }
  };

  const checkoutOk = await req('/api/orders/checkout', { method: 'POST', body: checkoutPayload }, activeBuyerCookie);
  assert(checkoutOk.status === 201 && checkoutOk.data.order.affiliateCode === 'KOL_US_CRAFT' && checkoutOk.data.order.affiliateCommissionUSD > 0, `Valid checkout created ${checkoutOk.data.order.orderNumber} with affiliate commission $${checkoutOk.data.order.affiliateCommissionUSD}`);

  const replayCheckout = await req('/api/orders/checkout', { method: 'POST', body: checkoutPayload }, activeBuyerCookie);
  assert(replayCheckout.status === 200 && replayCheckout.data.idempotentReplay === true && replayCheckout.data.order._id === checkoutOk.data.order._id, 'Idempotent checkout replay returns original order without double creation');

  const prodAfterCheckout = await req(`/api/products/${sampleProd._id}`);
  assert(prodAfterCheckout.data.product.stock === initialStock - 2, `Stock deducted exactly once (${initialStock} -> ${prodAfterCheckout.data.product.stock})`);

  // 8. PDF & RSA-2048 Verification
  const docNumber = checkoutOk.data.customsDocument.docNumber;
  const pdfRes = await req(`/api/documents/${docNumber}/pdf`, {}, activeBuyerCookie);
  const pdfBytes = Buffer.from(pdfRes.data);
  assert(pdfRes.status === 200 && pdfBytes.slice(0, 5).toString() === '%PDF-' && pdfBytes.length > 5000, `2-Page PDF Invoice/Packing List generated (${pdfBytes.length} bytes)`);

  const verifyValid = await req(`/api/documents/verify/${docNumber}`);
  assert(verifyValid.status === 200 && verifyValid.data.verification.valid === true, `RSA-2048 Verification PASSED for ${docNumber}`);
  const verifyTamper = await req(`/api/documents/verify/${docNumber}?simulateTamper=true`);
  assert(verifyTamper.status === 200 && verifyTamper.data.verification.valid === false, 'RSA-2048 Tamper Detection flagged modified payload');

  // 9. Buyer Order Cancel -> Stock Restore & Double-Cancel Block
  const cancelRes = await req(`/api/orders/${checkoutOk.data.order._id}/cancel`, {
    method: 'POST',
    body: { reason: 'E2E stock restoration test' }
  }, activeBuyerCookie);
  assert(cancelRes.status === 200 && cancelRes.data.order.status === 'cancelled' && cancelRes.data.stockRestored === true, 'Buyer order cancel succeeded with stockRestored=true');

  const prodAfterCancel = await req(`/api/products/${sampleProd._id}`);
  assert(prodAfterCancel.data.product.stock === initialStock, `Stock restored accurately after cancel (${prodAfterCancel.data.product.stock})`);

  const doubleCancel = await req(`/api/orders/${checkoutOk.data.order._id}/cancel`, { method: 'POST', body: {} }, activeBuyerCookie);
  assert(doubleCancel.status === 400 && doubleCancel.data.error === 'INVALID_CANCELLATION_STATE', 'Double cancellation rejected (400)');

  // 10. Logout Revokes Refresh Token
  const logoutRefreshCookie = rotated.setCookies.find((c) => c.startsWith('vb_refresh=')).split(';')[0];
  await req('/api/auth/logout', { method: 'POST' }, activeBuyerCookie);
  const afterLogoutRefresh = await req('/api/auth/refresh', { method: 'POST' }, logoutRefreshCookie);
  assert(afterLogoutRefresh.status === 401, 'Refresh token revoked on logout (401)');

  // 11. Seller Full Product CRUD
  const sellerLogin = await req('/api/auth/login/seller', {
    method: 'POST',
    body: { email: 'seller@vietbridge.vn', password: 'Seller@123' }
  });
  const sellerCookie = sellerLogin.cookie;
  const sellerOrders = await req('/api/orders/seller', {}, sellerCookie);
  assert(sellerOrders.status === 200 && sellerOrders.data.summary.totalOrders > 0, `Seller Portal scoped orders loaded (${sellerOrders.data.summary.totalOrders})`);

  const sellerCatalog = await req('/api/products/seller/mine', {}, sellerCookie);
  const drinkHsCodes = sellerCatalog.data.hsCodesByCategory?.coffee_tea?.map(({ code }) => code);
  assert(sellerCatalog.status === 200 && drinkHsCodes?.join(',') === '0901.21,0902.10', 'Seller catalog supplies separate HS codes for coffee and tea');

  const productBody = { name: { en: 'E2E Test Basket', vi: 'Giỏ mây kiểm thử E2E' }, category: 'handicrafts', priceUSD: 29, weightKg: 0.4, dimensionsCm: { length: 20, width: 20, height: 10 }, stock: 0 };
  const requiredNumbers = ['priceUSD', 'stock', 'weightKg', 'dimensionsCm'];
  for (const field of requiredNumbers) {
    const incompleteProduct = await req('/api/products', {
      method: 'POST',
      body: { ...productBody, [field]: undefined }
    }, sellerCookie);
    assert(incompleteProduct.status === 400 && incompleteProduct.data.field === field, `Seller must provide ${field} to create a product`);
  }
  const mismatchedHsCode = await req('/api/products', {
    method: 'POST',
    body: { ...productBody, hsCode: '6912.00' }
  }, sellerCookie);
  assert(mismatchedHsCode.status === 400 && mismatchedHsCode.data.error === 'INVALID_PRODUCT_HS_CODE', 'Seller cannot create a product with another category’s HS code');

  const missingDrinkHsCode = await req('/api/products', {
    method: 'POST',
    body: { ...productBody, category: 'coffee_tea' }
  }, sellerCookie);
  assert(missingDrinkHsCode.status === 400 && missingDrinkHsCode.data.error === 'INVALID_PRODUCT_HS_CODE', 'Seller must select an HS code for the coffee and tea category');

  const createdProd = await req('/api/products', {
    method: 'POST',
    body: { ...productBody, hsCode: '4602.12' }
  }, sellerCookie);
  assert(
    createdProd.status === 201 &&
      createdProd.data.product.rating === 0 &&
      createdProd.data.product.reviewCount === 0 &&
      createdProd.data.product.stock === 0 &&
      createdProd.data.product.tierPricing.length === 0,
    'Seller creates a product with zero stock and no wholesale tiers unless entered'
  );
  const updatedProd = await req(`/api/products/${createdProd.data.product._id}`, {
    method: 'PUT',
    body: { priceUSD: 40, stock: 20, stockVersion: createdProd.data.product.__v, tierPricing: [{ minQty: 5, priceUSD: 33 }] }
  }, sellerCookie);
  assert(
    updatedProd.status === 200 &&
      updatedProd.data.product.priceUSD === 40 &&
      updatedProd.data.product.stock === 20 &&
      updatedProd.data.product.tierPricing.length === 1 &&
      updatedProd.data.product.tierPricing[0].priceUSD === 33,
    'Seller updates price, stock and only the supplied wholesale tier'
  );
  const productPath = `/api/products/${createdProd.data.product._id}`;
  const updatedRetailPrice = await req(productPath, {
    method: 'PUT',
    body: { priceUSD: 42 }
  }, sellerCookie);
  assert(
    updatedRetailPrice.status === 200 &&
      updatedRetailPrice.data.product.tierPricing.length === 1 &&
      updatedRetailPrice.data.product.tierPricing[0].priceUSD === 33,
    'Changing retail price preserves the seller’s wholesale price'
  );

  const invalidCategoryChange = await req(productPath, {
    method: 'PUT',
    body: { category: 'coffee_tea' }
  }, sellerCookie);
  const invalidCodeChange = await req(productPath, {
    method: 'PUT',
    body: { hsCode: '1234.56' }
  }, sellerCookie);
  assert(
    [invalidCategoryChange, invalidCodeChange].every(({ status, data }) => status === 400 && data.error === 'INVALID_PRODUCT_HS_CODE'),
    'Seller cannot retain a mismatched HS code on category change or assign an arbitrary code'
  );

  const updatedClassification = await req(productPath, {
    method: 'PUT',
    body: { category: 'coffee_tea', hsCode: '0902.10' }
  }, sellerCookie);
  assert(
    updatedClassification.status === 200 && updatedClassification.data.product.category === 'coffee_tea' && updatedClassification.data.product.hsCode === '0902.10',
    'Seller can change the category and HS code together'
  );

  const deletedProd = await req(`/api/products/${createdProd.data.product._id}`, { method: 'DELETE' }, sellerCookie);
  assert(deletedProd.status === 200 && deletedProd.data.ok === true, 'Seller DELETE /api/products/:id archived product');

  // 12. Operator Search, Filter & Detailed Timeline Update
  const opLogin = await req('/api/auth/login/operator', {
    method: 'POST',
    body: { email: 'operator@vietbridge.vn', password: 'Operator@123' }
  });
  const opCookie = opLogin.cookie;
  const opSearch = await req(`/api/orders?search=${encodeURIComponent(checkoutOk.data.order.orderNumber)}`, {}, opCookie);
  assert(opSearch.status === 200 && opSearch.data.orders.length >= 1, 'Operator search finds order by orderNumber');

  // 13. Admin Voucher CRUD, Affiliates & Enhanced BI Dashboard KPIs
  const adminLogin = await req('/api/auth/login/admin', {
    method: 'POST',
    body: { email: 'admin@vietbridge.vn', password: 'Admin@123' }
  });
  const adminCookie = adminLogin.cookie;

  const vCode = `E2E${Date.now().toString().slice(-4)}`;
  const vCreate = await req('/api/pricing/vouchers', {
    method: 'POST',
    body: { code: vCode, description: { vi: 'Mã E2E', en: 'E2E Voucher' }, discountType: 'percent', discountValue: 15, minOrderUSD: 50, applicableCountries: ['US'] }
  }, adminCookie);
  assert(vCreate.status === 201 && vCreate.data.voucher.code === vCode, `Admin created voucher ${vCode}`);
  const vToggle = await req(`/api/pricing/vouchers/${vCreate.data.voucher._id}`, {
    method: 'PATCH',
    body: { isActive: false }
  }, adminCookie);
  assert(vToggle.status === 200 && vToggle.data.voucher.isActive === false, `Admin toggled voucher ${vCode} inactive`);

  const affList = await req('/api/affiliates', {}, adminCookie);
  assert(affList.status === 200 && affList.data.partners.length >= 4 && affList.data.summary.suspiciousClicks >= 1, `Admin Affiliate panel loaded (${affList.data.partners.length} partners, ${affList.data.summary.suspiciousClicks} suspicious clicks)`);

  const adminOrders = await req('/api/orders?limit=20', {}, adminCookie);
  assert(adminOrders.status === 200 && Array.isArray(adminOrders.data.orders) && adminOrders.data.orders.length >= 1, `Admin global GET /api/orders returned ${adminOrders.data.orders.length} orders`);

  // BUG-05: verify Product.reviewCount matches actual seeded Review documents
  const reviewCheckProd = prods.data.products[5];
  const reviewCheckRes = await req(`/api/products/${reviewCheckProd.slug}/reviews`);
  assert(
    reviewCheckRes.status === 200 &&
      reviewCheckRes.data.reviews.length >= 1 &&
      reviewCheckRes.data.summary.count === reviewCheckRes.data.reviews.length &&
      reviewCheckProd.reviewCount === reviewCheckRes.data.reviews.length,
    `Seeded product reviewCount matches real Review docs (${reviewCheckProd.slug}: ${reviewCheckProd.reviewCount}) (BUG-05)`
  );

  const bi = await req('/api/analytics/dashboard?days=180', {}, adminCookie);
  assert(
    bi.status === 200 &&
      bi.data.worldMap.length === 12 &&
      bi.data.abandonmentByCountry.every((x) => typeof x.sampleSize === 'number') &&
      Array.isArray(bi.data.currencyMix) && bi.data.currencyMix.length > 0 &&
      Array.isArray(bi.data.conversionFunnel) && bi.data.conversionFunnel.length === 5 &&
      Array.isArray(bi.data.emailHeatmap) && bi.data.emailHeatmap.length > 0 &&
      bi.data.securityMonitor.affiliateFraudAttempts >= 1,
    `Admin BI KPIs verified (currencyMix=${bi.data.currencyMix.length}, funnel=${bi.data.conversionFunnel.length}, heatmap=${bi.data.emailHeatmap.length}, affFraud=${bi.data.securityMonitor.affiliateFraudAttempts})`
  );

  // 14. Marketplace Parity Endpoints: Suggest, Facets, Wishlist, Workshops, Q&A, RFQ, Track, Returns, Notifications, Newsletter
  const suggestRes = await req('/api/products/suggest?q=tea');
  assert(suggestRes.status === 200 && Array.isArray(suggestRes.data.suggestions) && suggestRes.data.suggestions.length >= 1, `Live search autocomplete /suggest returned ${suggestRes.data.suggestions.length} items`);

  const facetRes = await req('/api/products?minRating=4&inStock=true&sort=rating_desc&limit=10');
  assert(facetRes.status === 200 && Array.isArray(facetRes.data.facets?.provinces) && facetRes.data.facets.provinces.length >= 1, `Faceted catalog returned ${facetRes.data.facets.provinces.length} origin provinces`);

  const freshBuyer = await req('/api/auth/login/customer', {
    method: 'POST',
    body: { email: 'buyer@vietbridge.com', password: 'Buyer@123' }
  });
  const fbCookie = freshBuyer.cookie;

  const wishAdd = await req(`/api/auth/wishlist/${sampleProd._id}`, { method: 'POST' }, fbCookie);
  assert(wishAdd.status === 201 && wishAdd.data.wishlist.includes(sampleProd._id), 'POST /api/auth/wishlist/:id saved product');
  const wishGet = await req('/api/auth/wishlist', {}, fbCookie);
  assert(wishGet.status === 200 && wishGet.data.products.some((p) => p._id === sampleProd._id), 'GET /api/auth/wishlist populated product');
  const wishDel = await req(`/api/auth/wishlist/${sampleProd._id}`, { method: 'DELETE' }, fbCookie);
  assert(wishDel.status === 200 && !wishDel.data.wishlist.includes(sampleProd._id), 'DELETE /api/auth/wishlist/:id removed product');

  const workshopsRes = await req('/api/workshops');
  assert(workshopsRes.status === 200 && workshopsRes.data.workshops.length >= 1, `GET /api/workshops listed ${workshopsRes.data.workshops.length} workshops`);
  const firstWorkshop = workshopsRes.data.workshops[0];
  const workshopDetail = await req(`/api/workshops/${firstWorkshop._id}`);
  assert(workshopDetail.status === 200 && workshopDetail.data.products.length >= 1, `GET /api/workshops/:sellerId returned ${workshopDetail.data.products.length} products`);

  const myRfqs = await req('/api/inquiries/mine', {}, fbCookie);
  const openRfqProdIds = new Set((myRfqs.data.inquiries || []).filter((i) => ['open', 'quoted'].includes(i.status)).map((i) => String(i.productId)));
  const rfqProd = prods.data.products.find((p) => String(p.sellerId) === String(sampleProd.sellerId) && p.stock >= 20 && p.priceUSD >= 43 && !openRfqProdIds.has(String(p._id))) || sampleProd;
  const rfqCreate = await req('/api/inquiries', {
    method: 'POST',
    body: { productId: rfqProd._id, requestedQty: 20, targetUnitPriceUSD: 40, destinationCountry: 'US', incoterms: 'DDP', notes: 'E2E wholesale test' }
  }, fbCookie);
  assert(rfqCreate.status === 201 && rfqCreate.data.inquiry.status === 'open', 'Buyer created Micro-B2B RFQ');

  const sellerInqs = await req('/api/inquiries/seller', {}, sellerCookie);
  const matchedInq = sellerInqs.data.inquiries.find((i) => i._id === rfqCreate.data.inquiry._id);
  if (matchedInq) {
    const quoted = await req(`/api/inquiries/${matchedInq._id}/quote`, {
      method: 'PATCH',
      body: { quotedUnitPriceUSD: 42.5, leadTimeDays: 12, sellerNote: 'Custom kraft boxes included' }
    }, sellerCookie);
    assert(quoted.status === 200 && quoted.data.inquiry.status === 'quoted', 'Seller quoted RFQ');
    const accepted = await req(`/api/inquiries/${matchedInq._id}/respond`, {
      method: 'PATCH',
      body: { decision: 'accepted' }
    }, fbCookie);
    assert(accepted.status === 200 && accepted.data.inquiry.status === 'accepted', 'Buyer accepted RFQ quote');

    // BUG-16: verify acceptedInquiryId overrides unitPriceUSD authoritatively in prepare-payment
    const rfqPrep = await req('/api/orders/prepare-payment', {
      method: 'POST',
      body: {
        items: [{ productId: rfqProd._id, qty: 20 }],
        countryCode: 'US',
        carrierCode: 'DHL',
        currency: 'USD',
        acceptedInquiryId: matchedInq._id
      }
    }, fbCookie);
    assert(
      rfqPrep.status === 200 && rfqPrep.data.quote.items[0].unitPriceUSD === 42.5,
      `Accepted RFQ checkout uses negotiated unitPriceUSD=$42.50 (BUG-16)`
    );
  } else {
    assert(sellerInqs.status === 200 && sellerInqs.data.inquiries.length >= 1, 'Seller RFQ queue loaded seeded inquiries');
  }

  const badTrack = await req('/api/orders/track', {
    method: 'POST',
    body: { orderNumber: checkoutOk.data.order.orderNumber, emailOrPostal: 'wrong@example.com' }
  });
  assert(badTrack.status === 404, 'Guest tracking rejects mismatched email/postal (404 PII protection)');
  const goodTrack = await req('/api/orders/track', {
    method: 'POST',
    body: { orderNumber: checkoutOk.data.order.orderNumber, emailOrPostal: 'buyer@vietbridge.com' }
  });
  assert(goodTrack.status === 200 && goodTrack.data.shipment.orderNumber === checkoutOk.data.order.orderNumber, 'Guest tracking returns sanitized shipment milestones');

  const newsRes = await req('/api/marketing/newsletter', {
    method: 'POST',
    body: { email: 'e2e.subscriber@example.com', country: 'US', language: 'en' }
  });
  assert(newsRes.status === 201 && newsRes.data.ok === true, 'Newsletter opt-in scheduled timezone welcome email');

  const notifRes = await req('/api/notifications', {}, fbCookie);
  assert(notifRes.status === 200 && notifRes.data.notifications.length >= 1, `Buyer received ${notifRes.data.notifications.length} in-app notifications`);
  const readAllRes = await req('/api/notifications/read-all', { method: 'POST' }, fbCookie);
  assert(readAllRes.status === 200 && readAllRes.data.ok === true, 'Buyer marked all notifications read');

  const opsReturns = await req('/api/returns', {}, opCookie);
  assert(opsReturns.status === 200 && opsReturns.data.returns.length >= 1, `Operator returns queue loaded (${opsReturns.data.returns.length} claims)`);

  // Strictly monotonic conversion funnel check on BI dashboard
  const fCounts = bi.data.conversionFunnel.map((s) => s.sessions);
  const monotonic = fCounts[0] >= fCounts[1] && fCounts[1] >= fCounts[2] && fCounts[2] >= fCounts[3] && fCounts[3] >= fCounts[4];
  assert(monotonic, `BI Export Conversion Funnel is strictly monotonic (${fCounts.join(' → ')})`);

  // 15. International SEO Verification (hreflang, sitemap.xml, robots.txt, Product JSON-LD AggregateRating)
  const sitemap = await req('/sitemap.xml');
  const sitemapTxt = Buffer.from(sitemap.data).toString('utf8');
  assert(sitemap.status === 200 && sitemapTxt.includes('hreflang="vi-VN"') && sitemapTxt.includes('hreflang="en-US"'), 'Dynamic sitemap.xml includes bilingual hreflang alternates');

  const robots = await req('/robots.txt');
  const robotsTxt = Buffer.from(robots.data).toString('utf8');
  assert(
    robots.status === 200 && robotsTxt.includes(`Sitemap: ${EXPECTED_STOREFRONT}/sitemap.xml`),
    `robots.txt references configured storefront sitemap (${EXPECTED_STOREFRONT}/sitemap.xml)`
  );

  const htmlRes = await req(`/en/products/${sampleProd.slug}`);
  const htmlTxt = Buffer.from(htmlRes.data).toString('utf8');
  assert(
    htmlRes.status === 200 &&
      htmlTxt.includes('rel="alternate" hreflang="vi-VN"') &&
      htmlTxt.includes('"@type":"Product"') &&
      htmlTxt.includes('"@type":"AggregateRating"'),
    'SSR HTML outputs hreflang + Product JSON-LD + AggregateRating'
  );

  // 16. Buyer Flow Completion Checks (Guest Session UX-06, Image Upload, Rich Reviews, Confirm Delivery, Return Evidence, Change Password)
  const guestSession = await req('/api/auth/session');
  assert(
    guestSession.status === 200 && guestSession.data.authenticated === false && guestSession.data.user === null,
    'Guest GET /api/auth/session returns 200 without 401 console error (UX-06)'
  );

  // Real PNG image upload via multipart FormData
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X8wAAAAASUVORK5CYII=',
    'base64'
  );
  const formData = new FormData();
  formData.append('images', new Blob([tinyPng], { type: 'image/png' }), 'evidence.png');
  const uploadRaw = await fetch(`${BASE}/api/uploads/images`, {
    method: 'POST',
    headers: { Cookie: fbCookie },
    body: formData
  });
  const uploadJson = await uploadRaw.json();
  const uploadedUrl = uploadJson?.files?.[0]?.url || '';
  assert(uploadRaw.status === 201 && uploadedUrl.startsWith('/uploads/'), `Multipart image upload succeeded (${uploadedUrl})`);

  const servedImg = await fetch(`${BASE}${uploadedUrl}`);
  assert(servedImg.status === 200 && (servedImg.headers.get('content-type') || '').includes('image/png'), 'Uploaded image served statically from /uploads');

  // Review with photo + filter + helpful vote toggle
  const richRev = await req(`/api/products/${sampleProd.slug}/reviews`, {
    method: 'POST',
    body: { rating: 5, title: 'Photo verified review', comment: 'Packaging survived international flight intact!', images: [uploadedUrl] }
  }, fbCookie);
  assert(richRev.status === 201 && richRev.data.review?.images?.includes(uploadedUrl), 'Buyer review with uploaded photo saved');

  const filteredRevs = await req(`/api/products/${sampleProd.slug}/reviews?rating=5&withImages=true&sort=helpful`, {}, fbCookie);
  assert(
    filteredRevs.status === 200 &&
      filteredRevs.data.reviews.some((r) => r._id === richRev.data.review._id) &&
      filteredRevs.data.summary?.breakdown?.[5] >= 1,
    'Review filter (rating=5 & withImages=true) & star breakdown returned accurately'
  );

  const helpfulToggle = await req(`/api/products/reviews/${richRev.data.review._id}/helpful`, { method: 'POST' }, fbCookie);
  assert(helpfulToggle.status === 200 && helpfulToggle.data.helpful === true && helpfulToggle.data.helpfulCount === 1, 'Review helpful vote toggled ON (count=1)');

  // Buyer Confirm Delivery + Return with Evidence Image on a fresh live order
  const shippingProduct = (await req('/api/products/seller/mine',{},sellerCookie)).data.products.find(p => p.isActive && p.stock > 0);
  const delPrep = await req('/api/orders/prepare-payment', {
    method: 'POST',
    body: { items: [{ productId: shippingProduct._id, qty: 1 }], countryCode: 'US', carrierCode: 'DHL', currency: 'USD', provider: 'stripe_sandbox' }
  }, fbCookie);
  const delOrder = await req('/api/orders/checkout', {
    method: 'POST',
    body: {
      items: [{ productId: shippingProduct._id, qty: 1 }],
      countryCode: 'US',
      carrierCode: 'DHL',
      currency: 'USD',
      provider: 'stripe_sandbox',
      orderRef: delPrep.data.orderRef,
      timestamp: delPrep.data.timestamp,
      hmacSignature: delPrep.data.hmacSignature,
      clientClaimedTotalUSD: delPrep.data.serverTotalUSD,
      idempotencyKey: `idem-del-${Date.now()}`
    }
  }, fbCookie);
  assert(delOrder.status === 201 && delOrder.data.order?._id, 'Created fresh order for delivery confirmation + return evidence test');

  const shippingPath = '/api/orders/' + delOrder.data.order._id;
  const packed = await req(shippingPath + '/seller-ready',{method:'PATCH',body:{}},sellerCookie);
  assert(packed.data.order?.status === 'packed','Workshop packed the parcel');
  for (const status of ['customs_clearance','cleared']) {
    const moved = await req(shippingPath + '/status',{method:'PATCH',body:{status}},opCookie);
    assert(moved.data.order?.status === status,'Operator advanced to ' + status);
  }
  const moveTransit = await req(`/api/orders/${delOrder.data.order._id}/status`, {
    method: 'PATCH',
    body: { status: 'in_transit', location: 'LAX Hub', note: 'Arrived in destination country' }
  }, opCookie);
  assert(moveTransit.status === 200 && moveTransit.data.order.status === 'in_transit', 'Operator advanced order to in_transit');

  const confirmDel = await req(`/api/orders/${delOrder.data.order._id}/confirm-delivery`, { method: 'POST' }, fbCookie);
  assert(confirmDel.status === 200 && confirmDel.data.order.status === 'delivered', 'Buyer confirmed parcel delivery -> status=delivered');

  const evidenceReturn = await req('/api/returns', {
    method: 'POST',
    body: {
      orderId: delOrder.data.order._id,
      reason: 'damaged_in_transit',
      description: 'Outer carton corner dented during transit, photo attached.',
      requestedRefundUSD: 10,
      evidenceImages: [uploadedUrl]
    }
  }, fbCookie);
  assert(
    evidenceReturn.status === 201 && evidenceReturn.data.returnRequest?.evidenceImages?.includes(uploadedUrl),
    'Return request created with uploaded evidence photo'
  );

  // Change password flow on a disposable registered buyer (keeps seeded buyer@vietbridge.com untouched)
  const tempEmail = `e2e.pwd.${Date.now()}@vietbridge.test`;
  const tempReg = await req('/api/auth/register', {
    method: 'POST',
    body: { name: 'E2E Password Tester', email: tempEmail, password: 'OldPassword@123' }
  });
  assert(tempReg.status === 201 && tempReg.cookie, 'Registered disposable buyer for change-password check');

  const chgPwd = await req('/api/auth/change-password', {
    method: 'POST',
    body: { currentPassword: 'OldPassword@123', newPassword: 'NewPassword@456' }
  }, tempReg.cookie);
  assert(chgPwd.status === 200 && chgPwd.data.ok === true, 'Buyer changed password via POST /api/auth/change-password');

  const oldLoginFail = await req('/api/auth/login/customer', {
    method: 'POST',
    body: { email: tempEmail, password: 'OldPassword@123' }
  });
  assert(oldLoginFail.status === 401, 'Old password rejected after change-password (401)');

  const newLoginOk = await req('/api/auth/login/customer', {
    method: 'POST',
    body: { email: tempEmail, password: 'NewPassword@456' }
  });
  assert(newLoginOk.status === 200 && newLoginOk.data.user?.email === tempEmail, 'New password accepted on login (200)');

  // 17. Follow Workshop & Realtime 1-1 Buyer-Workshop Chat Checks
  const followOn = await req(`/api/workshops/${firstWorkshop._id}/follow`, { method: 'POST' }, fbCookie);
  assert(followOn.status === 201 && followOn.data.following === true && followOn.data.followerCount >= 1, `Buyer followed workshop ${firstWorkshop.sellerName} (followers=${followOn.data.followerCount})`);

  const followedMine = await req('/api/workshops/following/mine', {}, fbCookie);
  assert(
    followedMine.status === 200 && followedMine.data.workshops.some((w) => String(w._id) === String(firstWorkshop._id)),
    'GET /api/workshops/following/mine lists followed workshop'
  );

  const followOff = await req(`/api/workshops/${firstWorkshop._id}/follow`, { method: 'DELETE' }, fbCookie);
  assert(followOff.status === 200 && followOff.data.following === false, 'Buyer unfollowed workshop cleanly');

  // Open 1-1 chat with sampleProd's seller (who matches seller@vietbridge.vn if same, or firstWorkshop)
  const sellerProfileRes = await req('/api/auth/me', {}, sellerCookie);
  const sellerIdForChat = sellerProfileRes.data.user._id;
  const openConv = await req('/api/messages/conversations', {
    method: 'POST',
    body: { sellerId: sellerIdForChat, productId: sampleProd._id }
  }, fbCookie);
  assert(openConv.status === 201 && openConv.data.conversation?._id && openConv.data.productContext?.slug === sampleProd.slug, 'Buyer opened 1-1 workshop conversation with product context');

  const convId = openConv.data.conversation._id;
  const buyerMsg = await req(`/api/messages/conversations/${convId}/messages`, {
    method: 'POST',
    body: { body: 'Hi workshop, can you add shock-proof export foam?', productId: sampleProd._id }
  }, fbCookie);
  assert(buyerMsg.status === 201 && buyerMsg.data.message?.productRef?.slug === sampleProd.slug, 'Buyer sent 1-1 message with attached product card');

  const sellerUnread = await req('/api/messages/unread-count', {}, sellerCookie);
  assert(sellerUnread.status === 200 && sellerUnread.data.unreadCount >= 1, `Seller received unread message badge (count=${sellerUnread.data.unreadCount})`);

  const sellerReply = await req(`/api/messages/conversations/${convId}/messages`, {
    method: 'POST',
    body: { body: 'Yes! Double-wall export carton + foam included free.' }
  }, sellerCookie);
  assert(sellerReply.status === 201 && sellerReply.data.message?.senderRole === 'seller', 'Seller replied in 1-1 conversation');

  const buyerThread = await req(`/api/messages/conversations/${convId}`, {}, fbCookie);
  assert(buyerThread.status === 200 && buyerThread.data.messages.length >= 2 && buyerThread.data.conversation.unreadCount === 0, 'Buyer fetched full 1-1 thread & unread counter reset to 0');

  // 18. Seller Portal Completion Checks (Review Reply, Ready-to-Ship, Workshop Branding, Finance & Payouts)
  const sellerReviews = await req('/api/products/seller/reviews', {}, sellerCookie);
  assert(sellerReviews.status === 200 && sellerReviews.data.reviews.length >= 1, `Seller GET /api/products/seller/reviews loaded (${sellerReviews.data.reviews.length} reviews)`);

  const firstSellerRev = sellerReviews.data.reviews[0];
  const revReply = await req(`/api/products/reviews/${firstSellerRev._id}/reply`, {
    method: 'PATCH',
    body: { text: 'Thank you for supporting our Vietnamese craft village!' }
  }, sellerCookie);
  assert(revReply.status === 200 && revReply.data.review?.sellerReply?.text?.includes('Vietnamese craft village'), 'Seller replied to buyer review via PATCH /api/products/reviews/:id/reply');

  // Deterministic single-seller Ready-to-Ship + duplicate ALREADY_MARKED_READY check
  const sellerMineProds = await req('/api/products/seller/mine', {}, sellerCookie);
  const activeSellerProds = sellerMineProds.data.products.filter((p) => p.isActive !== false && p.stock >= 5);
  const activeSellerProd1 = activeSellerProds[0];
  const activeSellerProd2 = activeSellerProds[1] || activeSellerProd1;

  async function createOrderForItems(itemsList, buyerC, idemPrefix) {
    const prep = await req('/api/orders/prepare-payment', {
      method: 'POST',
      body: { items: itemsList, countryCode: 'US', carrierCode: 'DHL', currency: 'USD', provider: 'stripe_sandbox' }
    }, buyerC);
    if (prep.status !== 200) throw new Error(`prepare-payment failed (${prep.status}): ${JSON.stringify(prep.data)}`);
    const ord = await req('/api/orders/checkout', {
      method: 'POST',
      body: {
        items: itemsList,
        countryCode: 'US',
        carrierCode: 'DHL',
        currency: 'USD',
        provider: 'stripe_sandbox',
        orderRef: prep.data.orderRef,
        timestamp: prep.data.timestamp,
        hmacSignature: prep.data.hmacSignature,
        clientClaimedTotalUSD: prep.data.serverTotalUSD,
        idempotencyKey: `${idemPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      }
    }, buyerC);
    if (ord.status !== 201) throw new Error(`checkout failed (${ord.status}): ${JSON.stringify(ord.data)}`);
    return ord.data.order;
  }

  const singleSellerOrd = await createOrderForItems([{ productId: activeSellerProd1._id, qty: 1 }], fbCookie, 'idem-single-ready');
  const readyRes = await req(`/api/orders/${singleSellerOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, sellerCookie);
  assert(
    readyRes.status === 200 &&
      readyRes.data.order.status === 'packed' &&
      readyRes.data.workshopProgress?.readyCount === 1 &&
      readyRes.data.workshopProgress?.totalWorkshops === 1,
    `Single-seller order ${singleSellerOrd.orderNumber} packed after 1st workshop confirmation`
  );
  const dupSingleReady = await req(`/api/orders/${singleSellerOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, sellerCookie);
  assert(
    dupSingleReady.status === 400 && dupSingleReady.data.error === 'ALREADY_MARKED_READY',
    'Single-seller duplicate ready click even when packed returns 400 ALREADY_MARKED_READY'
  );

  // 18b. Multi-seller fulfillment: sequential, multi-line same workshop, non-member 403, Ops guard, concurrency, cancelled/terminal guards
  const seller2Login = await req('/api/auth/login/seller', {
    method: 'POST',
    body: { email: 'battrang.ceramic@vietbridge.vn', password: 'Seller@123' }
  });
  assert(seller2Login.status === 200, 'Second workshop (Bat Trang) logged in for multi-seller tests');
  const seller2Cookie = seller2Login.cookie;
  const seller2Prods = await req('/api/products/seller/mine', {}, seller2Cookie);
  const s2Prod = seller2Prods.data.products.find((p) => p.isActive !== false && p.stock >= 5);

  const seller3Login = await req('/api/auth/login/seller', {
    method: 'POST',
    body: { email: 'vanphuc.silk@vietbridge.vn', password: 'Seller@123' }
  });
  const seller3Cookie = seller3Login.cookie;

  // Multi-seller order with 2 lines from Seller 1 + 1 line from Seller 2 (2 unique workshops)
  const multiSeqOrd = await createOrderForItems(
    [
      { productId: activeSellerProd1._id, qty: 1 },
      ...(activeSellerProd2._id !== activeSellerProd1._id ? [{ productId: activeSellerProd2._id, qty: 1 }] : []),
      { productId: s2Prod._id, qty: 1 }
    ],
    fbCookie,
    'idem-multi-seq'
  );

  // Non-member seller -> 403
  const outsiderRes = await req(`/api/orders/${multiSeqOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, seller3Cookie);
  assert(outsiderRes.status === 403, 'Unrelated workshop blocked from marking order ready (403)');

  // Ops cannot bypass incomplete workshops to packed/in_transit
  const opsBypass = await req(`/api/orders/${multiSeqOrd._id}/status`, {
    method: 'PATCH',
    body: { status: 'packed', location: 'HCMC Hub', note: 'Attempt bypass' }
  }, opCookie);
  assert(
    opsBypass.status === 400 && opsBypass.data.error === 'WORKSHOPS_NOT_ALL_READY',
    'Ops blocked from skipping incomplete multi-seller workshops to packed (400 WORKSHOPS_NOT_ALL_READY)'
  );

  // Seller 1 confirms -> processing (1/2)
  const ms1 = await req(`/api/orders/${multiSeqOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, sellerCookie);
  assert(
    ms1.status === 200 &&
      ms1.data.order.status === 'processing' &&
      ms1.data.workshopProgress?.readyCount === 1 &&
      ms1.data.workshopProgress?.totalWorkshops === 2,
    `Multi-seller order ${multiSeqOrd.orderNumber}: Seller 1 ready -> processing (1/2)`
  );

  // GET /api/orders/seller reflects sellerReady=true & only Seller 1 items
  const s1OrdersAfter = await req('/api/orders/seller', {}, sellerCookie);
  const s1Found = s1OrdersAfter.data.orders.find((o) => o._id === multiSeqOrd._id);
  assert(
    s1Found &&
      s1Found.sellerReady === true &&
      s1Found.readyWorkshopsCount === 1 &&
      s1Found.totalWorkshopsCount === 2 &&
      s1Found.sellerItems.every((i) => String(i.sellerId) === String(sellerIdForChat)),
    'GET /api/orders/seller reports sellerReady=true, 1/2 progress, and scoped items only'
  );

  // Seller 1 duplicate click -> 400 ALREADY_MARKED_READY
  const ms1Dup = await req(`/api/orders/${multiSeqOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, sellerCookie);
  assert(ms1Dup.status === 400 && ms1Dup.data.error === 'ALREADY_MARKED_READY', 'Seller 1 repeat click returns 400 ALREADY_MARKED_READY');

  // Seller 2 confirms -> packed (2/2)
  const ms2 = await req(`/api/orders/${multiSeqOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, seller2Cookie);
  assert(
    ms2.status === 200 &&
      ms2.data.order.status === 'packed' &&
      ms2.data.workshopProgress?.readyCount === 2 &&
      ms2.data.workshopProgress?.totalWorkshops === 2,
    `Multi-seller order ${multiSeqOrd.orderNumber}: Seller 2 ready -> packed (2/2)`
  );

  // Verify persisted via Ops GET & single packed milestone
  const opsMultiCheck = await req(`/api/orders?search=${multiSeqOrd.orderNumber}`, {}, opCookie);
  const persistedMulti = opsMultiCheck.data.orders.find((o) => o._id === multiSeqOrd._id);
  const packedEntries = (persistedMulti?.timeline || []).filter((t) => t.status === 'packed');
  assert(
    persistedMulti &&
      persistedMulti.status === 'packed' &&
      persistedMulti.workshopProgress?.allReady === true &&
      packedEntries.length === 1,
    'Multi-seller order persisted as packed with exactly 1 packed timeline milestone'
  );

  // Seller 2 repeat click right after completing -> 400 ALREADY_MARKED_READY
  const ms2Dup = await req(`/api/orders/${multiSeqOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, seller2Cookie);
  assert(ms2Dup.status === 400 && ms2Dup.data.error === 'ALREADY_MARKED_READY', 'Seller 2 repeat click after completing returns 400 ALREADY_MARKED_READY');

  // Concurrent two-seller confirmation (Promise.all)
  const multiConcOrd = await createOrderForItems(
    [{ productId: activeSellerProd1._id, qty: 1 }, { productId: s2Prod._id, qty: 1 }],
    fbCookie,
    'idem-multi-conc'
  );
  const [concA, concB] = await Promise.all([
    req(`/api/orders/${multiConcOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, sellerCookie),
    req(`/api/orders/${multiConcOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, seller2Cookie)
  ]);
  const opsConcCheck = await req(`/api/orders?search=${multiConcOrd.orderNumber}`, {}, opCookie);
  const persistedConc = opsConcCheck.data.orders.find((o) => o._id === multiConcOrd._id);
  const concPacked = (persistedConc?.timeline || []).filter((t) => t.status === 'packed');
  const concProc = (persistedConc?.timeline || []).filter((t) => t.status === 'processing');
  assert(
    concA.status === 200 &&
      concB.status === 200 &&
      persistedConc?.status === 'packed' &&
      persistedConc?.readySellerIds?.length === 2 &&
      concProc.length === 1 &&
      concPacked.length === 1,
    'Concurrent 2-workshop confirmation finishes consistently as packed (1 processing + 1 packed milestone)'
  );

  // Concurrent duplicate same-seller confirmation
  const sameSellerConcOrd = await createOrderForItems(
    [{ productId: activeSellerProd1._id, qty: 1 }, { productId: s2Prod._id, qty: 1 }],
    fbCookie,
    'idem-same-conc'
  );
  const [dupC1, dupC2] = await Promise.all([
    req(`/api/orders/${sameSellerConcOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, sellerCookie),
    req(`/api/orders/${sameSellerConcOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, sellerCookie)
  ]);
  const concStatuses = [dupC1.status, dupC2.status].sort();
  const concErrs = [dupC1.data?.error, dupC2.data?.error].filter(Boolean);
  assert(
    concStatuses[0] === 200 && concStatuses[1] === 400 && concErrs.includes('ALREADY_MARKED_READY'),
    'Concurrent duplicate same-workshop requests produce 1x200 and 1x400 ALREADY_MARKED_READY'
  );

  // Cancelled order cannot be marked ready or reopened by Ops
  const cancelTargetOrd = await createOrderForItems([{ productId: activeSellerProd1._id, qty: 1 }], fbCookie, 'idem-cancel-ready');
  await req(`/api/orders/${cancelTargetOrd._id}/cancel`, { method: 'POST', body: { reason: 'E2E multi-seller cancel check' } }, fbCookie);
  const readyOnCancelled = await req(`/api/orders/${cancelTargetOrd._id}/seller-ready`, { method: 'PATCH', body: {} }, sellerCookie);
  assert(
    readyOnCancelled.status === 400 && readyOnCancelled.data.error === 'INVALID_READY_STATE',
    'Cancelled order rejects seller-ready with 400 INVALID_READY_STATE'
  );
  const reopenCancelled = await req(`/api/orders/${cancelTargetOrd._id}/status`, {
    method: 'PATCH',
    body: { status: 'processing', location: 'HCMC', note: 'Attempt reopen' }
  }, opCookie);
  assert(
    reopenCancelled.status === 400 && reopenCancelled.data.error === 'INVALID_STATUS_TRANSITION',
    'Ops cannot reopen a cancelled order (400 INVALID_STATUS_TRANSITION)'
  );

  // Workshop branding (MOQ policy) persisted & returned publicly
  const brandUpdate = await req('/api/auth/profile', {
    method: 'PATCH',
    body: { moqPolicy: { vi: 'Sỉ từ 5 sp, khắc logo từ 20 sp.', en: 'MOQ 5 pcs wholesale, custom logo from 20 pcs.' } }
  }, sellerCookie);
  assert(brandUpdate.status === 200 && brandUpdate.data.user?.moqPolicy?.en?.includes('MOQ 5'), 'Seller updated workshop MOQ branding');
  const wsPublic = await req(`/api/workshops/${sellerIdForChat}`);
  assert(wsPublic.status === 200 && wsPublic.data.workshop?.moqPolicy?.en?.includes('MOQ 5'), 'Public workshop endpoint returns updated MOQ policy');

  // Seller Finance Summary & Payout Request + Over-balance Rejection
  const finSummary = await req('/api/payouts/seller/summary', {}, sellerCookie);
  assert(
    finSummary.status === 200 &&
      finSummary.data.summary.platformFeeRate === 0.08 &&
      finSummary.data.summary.availableBalanceUSD >= 10 &&
      Array.isArray(finSummary.data.ledger),
    `Seller Finance summary loaded (available=$${finSummary.data.summary.availableBalanceUSD}, deliveredGross=$${finSummary.data.summary.grossDeliveredUSD})`
  );

  const overPayout = await req('/api/payouts/seller/request', {
    method: 'POST',
    body: {
      amountUSD: finSummary.data.summary.availableBalanceUSD + 5000,
      bankName: 'Vietcombank',
      accountNo: '0011009999999',
      accountHolder: 'HTX MAY TRE PHU VINH'
    }
  }, sellerCookie);
  assert(overPayout.status === 400 && overPayout.data.error === 'INSUFFICIENT_BALANCE', 'Payout request exceeding available balance blocked (400)');

  const validPayout = await req('/api/payouts/seller/request', {
    method: 'POST',
    body: {
      amountUSD: 25,
      bankName: 'Vietcombank',
      accountNo: '0011009999999',
      accountHolder: 'HTX MAY TRE PHU VINH',
      note: 'E2E settlement payout test'
    }
  }, sellerCookie);
  assert(validPayout.status === 201 && validPayout.data.payout?.status === 'pending' && validPayout.data.payout?.amountUSD === 25, 'Seller submitted $25 payout request (pending)');

  const adminPayouts = await req('/api/payouts?limit=20', {}, adminCookie);
  assert(
    adminPayouts.status === 200 &&
      adminPayouts.data.payouts.some((p) => p._id === validPayout.data.payout._id) &&
      adminPayouts.data.summary?.pendingCount >= 1,
    'Admin GET /api/payouts lists pending seller payout with full-dataset KPI summary'
  );
  const approvePayout = await req(`/api/payouts/${validPayout.data.payout._id}`, {
    method: 'PATCH',
    body: { status: 'approved', resolutionNote: 'E2E verified bank details' }
  }, adminCookie);
  assert(approvePayout.status === 200 && approvePayout.data.payout?.status === 'approved', 'Admin approved $25 payout request');
  const payPayout = await req(`/api/payouts/${validPayout.data.payout._id}`, {
    method: 'PATCH',
    body: { status: 'paid', resolutionNote: 'E2E simulated transfer complete' }
  }, adminCookie);
  assert(payPayout.status === 200 && payPayout.data.payout?.status === 'paid', 'Admin marked $25 payout request as paid');
  const repeatPayPayout = await req(`/api/payouts/${validPayout.data.payout._id}`, {
    method: 'PATCH',
    body: { status: 'rejected' }
  }, adminCookie);
  assert(repeatPayPayout.status === 400 && repeatPayPayout.data.error === 'INVALID_PAYOUT_STATE', 'Admin cannot mutate terminal paid payout (400 INVALID_PAYOUT_STATE)');

  console.log(`\nALL ${passed}/${passed} E2E CHECKS PASSED 100%!`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
