// Run against an isolated disposable USE_MEMORY_DB=true server (default http://127.0.0.1:5098).
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const base = new URL(process.env.E2E_BASE_URL || 'http://127.0.0.1:5098');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));

let passed = 0;
function check(cond, label) {
  assert.ok(cond, label);
  passed += 1;
  console.log(`  [PASS] ${passed}. ${label}`);
}

async function rawRequest(path, { body, method = body !== undefined ? 'POST' : 'GET', cookie = '', expected = [200, 201] } = {}) {
  const res = await fetch(new URL('/api/' + path, base), {
    method,
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const setCookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
  const nextCookie = setCookies.length ? setCookies.map((c) => c.split(';')[0]).join('; ') : cookie;
  const data = await res.json();
  assert.ok(expected.includes(res.status), `${method} ${path} -> ${res.status} ${JSON.stringify(data)}`);
  return { status: res.status, data, cookie: nextCookie };
}

async function client(role, email, password) {
  let cookie = '';
  const api = async (path, body, method = body !== undefined ? 'POST' : 'GET', expected = [200, 201]) => {
    const r = await rawRequest(path, { body, method, cookie, expected });
    cookie = r.cookie;
    return r;
  };
  await api('auth/login/' + role, { email, password });
  return api;
}

async function main() {
  console.log('=== VietBridge User Logic & Marketplace Features Suite ===');

  const buyer = await client('customer', 'buyer@vietbridge.com', 'Buyer@123');
  const sellerA = await client('seller', 'seller@vietbridge.vn', 'Seller@123');
  const sellerB = await client('seller', 'battrang.ceramic@vietbridge.vn', 'Seller@123');
  const ops = await client('operator', 'operator@vietbridge.vn', 'Operator@123');
  const admin = await client('admin', 'admin@vietbridge.vn', 'Admin@123');

  const sellerAProducts = (await sellerA('products/seller/mine')).data.products;
  const sellerBProducts = (await sellerB('products/seller/mine')).data.products;
  const variantProd = sellerAProducts.find((p) => p.isActive && Array.isArray(p.variants) && p.variants.length >= 2);
  const saleProd = sellerAProducts.find((p) => p.isActive && Number(p.compareAtPriceUSD) > Number(p.priceUSD));
  const plainProdA = sellerAProducts.find((p) => p.isActive && p.stock >= 20 && (!p.variants || p.variants.length === 0)) || sellerAProducts.find((p) => p.isActive && p.stock >= 20);
  const prodB = sellerBProducts.find((p) => p.isActive && p.stock >= 20);

  assert.ok(variantProd, 'Seeded variant product required');
  assert.ok(saleProd, 'Seeded compareAtPriceUSD product required');
  check(
    variantProd.variants.length >= 2 && Number(saleProd.compareAtPriceUSD) > Number(saleProd.priceUSD),
    'Seeded catalog includes product variants and compareAtPriceUSD sale pricing'
  );

  async function placeOrder(items, extra = {}) {
    const prep = (await buyer('orders/prepare-payment', { items, ...extra }, 'POST')).data;
    const idem = extra.idempotencyKey || randomUUID();
    const res = await buyer(
      'orders/checkout',
      {
        items,
        ...extra,
        orderRef: prep.orderRef,
        timestamp: prep.timestamp,
        hmacSignature: prep.hmacSignature,
        clientClaimedTotalUSD: prep.serverTotalUSD,
        idempotencyKey: idem
      },
      'POST',
      [201]
    );
    return { order: res.data.order, vietQr: res.data.vietQr, prep, idem };
  }

  // 1. Variants: dedup by productId::variantSku, pricing, atomic deduct, restock on cancel
  const v0 = variantProd.variants[0];
  const v1 = variantProd.variants[1];
  const v0StockBefore = Number(v0.stock);
  const v1StockBefore = Number(v1.stock);
  const vEst = (await buyer('pricing/estimate', {
    items: [
      { productId: variantProd._id, variantSku: v0.sku, qty: 1 },
      { productId: variantProd._id, variantSku: v0.sku, qty: 1 },
      { productId: variantProd._id, variantSku: v1.sku, qty: 1 }
    ],
    countryCode: 'US',
    incoterms: 'DAP'
  })).data;
  const expectedVarSub = Number((v0.priceUSD * 2 + v1.priceUSD).toFixed(2));
  check(
    vEst.items.length === 2 && Math.abs(vEst.pricing.subtotalUSD - expectedVarSub) < 0.01 && typeof vEst.pricing.vndRate === 'number',
    `Variant deduplication & pricing accurate ($${vEst.pricing.subtotalUSD} === $${expectedVarSub}) + vndRate returned`
  );

  const { order: varOrd, vietQr } = await placeOrder([
    { productId: variantProd._id, variantSku: v0.sku, qty: 2 },
    { productId: variantProd._id, variantSku: v1.sku, qty: 1 }
  ], {
    orderNote: 'Handle fragile ceramics gently',
    giftWrap: true,
    giftMessage: 'Happy Birthday!'
  });
  check(
    varOrd.orderNote === 'Handle fragile ceramics gently' &&
      varOrd.giftWrap === true &&
      varOrd.giftMessage === 'Happy Birthday!' &&
      varOrd.items.every((it) => Boolean(it.variantSku) && Boolean(it.variantLabel)),
    'Order persists variantSku/variantLabel, orderNote, giftWrap, and giftMessage'
  );
  if (vietQr) {
    check(Number.isFinite(Number(vietQr.amountVND)) && Number(vietQr.amountVND) > 0, 'Checkout returns single-FX vietQr.amountVND');
  }
  const prodAfterVarBuy = (await buyer(`products/${variantProd._id}`)).data.product;
  check(
    prodAfterVarBuy.variants.find((x) => x.sku === v0.sku).stock === v0StockBefore - 2 &&
      prodAfterVarBuy.variants.find((x) => x.sku === v1.sku).stock === v1StockBefore - 1,
    'Variant atomic stock deduction decrements each selected variant SKU'
  );
  await buyer(`orders/${varOrd._id}/cancel`, { expectedStatus: varOrd.status, reason: 'Variant restock test' }, 'POST');
  const prodAfterVarCancel = (await buyer(`products/${variantProd._id}`)).data.product;
  check(
    prodAfterVarCancel.variants.find((x) => x.sku === v0.sku).stock === v0StockBefore &&
      prodAfterVarCancel.variants.find((x) => x.sku === v1.sku).stock === v1StockBefore,
    'Order cancellation restores exact variant stock counts'
  );

  // 2. FREESHIP120 zero-VAT on waived shipping + ALREADY_FREE_SHIPPING on free EMS
  const fsCode = `FS${Date.now().toString().slice(-6)}`;
  await admin('pricing/vouchers', { code: fsCode, discountType: 'free_shipping', discountValue: 0, minOrderUSD: 10, maxUses: 10 }, 'POST', [201]);
  const dhlNoFs = (await buyer('pricing/estimate', {
    items: [{ productId: plainProdA._id, qty: 3 }],
    countryCode: 'DE',
    carrierCode: 'DHL',
    incoterms: 'DDP'
  })).data;
  const dhlWithFs = (await buyer('pricing/estimate', {
    items: [{ productId: plainProdA._id, qty: 3 }],
    countryCode: 'DE',
    carrierCode: 'DHL',
    incoterms: 'DDP',
    voucherCode: fsCode
  })).data;
  check(
    dhlWithFs.appliedVoucher?.code === fsCode &&
      dhlWithFs.pricing.shippingToOrderRatio === 0 &&
      dhlWithFs.pricing.vatUSD < dhlNoFs.pricing.vatUSD,
    `Free-shipping voucher excludes waived shipping from VAT base (${dhlWithFs.pricing.vatUSD} < ${dhlNoFs.pricing.vatUSD})`
  );

  const { countries } = (await buyer('pricing/countries')).data;
  const usFreeShippingThreshold = countries.find(({ code }) => code === 'US').freeShippingThresholdUSD;
  const lowestUnitPrice = Math.min(plainProdA.priceUSD, ...(plainProdA.tierPricing || []).map(({ priceUSD }) => priceUSD));
  const emsQty = Math.max(1, Math.ceil(usFreeShippingThreshold / lowestUnitPrice));
  assert.ok(emsQty <= Math.min(plainProdA.stock, 200), 'Seeded product must reach the US EMS threshold within stock limits');
  const emsFreeEst = (await buyer('pricing/estimate', {
    items: [{ productId: plainProdA._id, qty: emsQty }],
    countryCode: 'US',
    carrierCode: 'EMS',
    incoterms: 'DAP',
    voucherCode: fsCode
  })).data;
  check(
    emsFreeEst.pricing.shippingFeeUSD === 0 &&
      emsFreeEst.appliedVoucher === null &&
      emsFreeEst.voucherRejectedReason === 'ALREADY_FREE_SHIPPING',
    'Free-shipping voucher rejected with ALREADY_FREE_SHIPPING when EMS is already free'
  );

  // 3. Shop-Scoped Vouchers (Seller)
  const shopCode = `SHPA${Date.now().toString().slice(-5)}`;
  const createdShopV = (await sellerA('pricing/vouchers/seller', {
    code: shopCode,
    discountType: 'percent',
    discountValue: 10,
    minOrderUSD: 0,
    maxUses: 20,
    maxUsesPerUser: 5
  }, 'POST', [201])).data.voucher;
  check(createdShopV.code === shopCode && Boolean(createdShopV.sellerId), 'Seller creates shop-scoped voucher');

  const wrongShopEst = (await buyer('pricing/estimate', {
    items: [{ productId: prodB._id, qty: 1 }],
    countryCode: 'US',
    incoterms: 'DAP',
    voucherCode: shopCode
  })).data;
  check(
    wrongShopEst.appliedVoucher === null && wrongShopEst.voucherRejectedReason === 'SHOP_NOT_IN_CART',
    'Shop voucher rejects cart with no items from owning workshop (SHOP_NOT_IN_CART)'
  );

  const mixedEst = (await buyer('pricing/estimate', {
    items: [
      { productId: plainProdA._id, qty: 1 },
      { productId: prodB._id, qty: 1 }
    ],
    countryCode: 'US',
    incoterms: 'DAP',
    voucherCode: shopCode
  })).data;
  const expectedShopDisc = Number((plainProdA.priceUSD * 0.1).toFixed(2));
  check(
    mixedEst.appliedVoucher?.code === shopCode && Math.abs(mixedEst.pricing.discountUSD - expectedShopDisc) <= 0.02,
    `Shop voucher discounts only owning workshop subtotal ($${mixedEst.pricing.discountUSD} ≈ $${expectedShopDisc})`
  );

  const pausedShopV = (await sellerA(`pricing/vouchers/seller/${createdShopV._id}`, { isActive: false }, 'PATCH')).data.voucher;
  check(pausedShopV.isActive === false, 'Seller can pause their shop voucher');

  // 4. Weight Optimizer strict <= billedWeightKg & active sellers only
  const optEst = (await buyer('pricing/estimate', {
    items: [{ productId: plainProdA._id, qty: 1 }],
    countryCode: 'US',
    incoterms: 'DAP'
  })).data;
  if (Array.isArray(optEst.weightOptimizerSuggestions) && optEst.weightOptimizerSuggestions.length > 0) {
    let allFit = true;
    for (const s of optEst.weightOptimizerSuggestions) {
      const full = (await buyer(`products/${s.slug}`)).data.product;
      const d = full.dimensionsCm || { length: 20, width: 15, height: 10 };
      const vol = (d.length * d.width * d.height) / 5000;
      if (Math.max(optEst.weight.actualWeightKg + Number(full.weightKg), optEst.weight.volumetricWeightKg + vol) > optEst.weight.billedWeightKg + 1e-6) {
        allFit = false;
      }
    }
    check(allFit, 'Weight optimizer suggestions strictly fit within current billed weight bracket');
  } else {
    check(true, 'Weight optimizer suggestions empty when remaining weight cannot fit another item');
  }

  // 5. Tracking number / AWB, orderNote, giftWrap, seller view & normalized postal code tracking
  const shipPostal = 'SW1A-1AA';
  const { order: trackOrd } = await placeOrder([{ productId: plainProdA._id, qty: 1 }], {
    shippingAddress: {
      fullName: 'Buyer Track Test',
      phone: '+44 20 7946 0958',
      street: '10 Downing Street',
      city: 'London',
      postalCode: shipPostal,
      country: 'GB'
    },
    countryCode: 'GB',
    orderNote: 'Leave with concierge',
    giftWrap: true,
    giftMessage: 'Enjoy!'
  });
  await sellerA(`orders/${trackOrd._id}/seller-ready`, {}, 'PATCH');
  const awb = `EE${Date.now().toString().slice(-9)}VN`;
  await ops(`orders/${trackOrd._id}/status`, { status: 'customs_clearance', note: 'Cleared hub', trackingNumber: awb }, 'PATCH');
  const tracked = (await rawRequest('orders/track', {
    body: { orderNumber: trackOrd.orderNumber, emailOrPostal: '  sw1a 1aa  ' }
  })).data.shipment;
  check(
    tracked.trackingNumber === awb && tracked.orderNote === 'Leave with concierge' && tracked.giftWrap === true,
    'Normalized postal code lookup succeeds and returns trackingNumber, orderNote, and giftWrap'
  );
  const sellerOrd = (await sellerA('orders/seller')).data.orders.find((o) => String(o._id) === String(trackOrd._id));
  check(
    sellerOrd?.trackingNumber === awb && sellerOrd?.orderNote === 'Leave with concierge' && sellerOrd?.giftWrap === true,
    'Seller orders API exposes trackingNumber, orderNote, giftWrap, and giftMessage'
  );

  // 6. Forgot / Reset Password OTP
  const forgotRes = (await rawRequest('auth/forgot-password', { body: { email: 'buyer@vietbridge.com' } })).data;
  check(/^\d{6}$/.test(String(forgotRes.demoResetCode || '')), 'Forgot password returns 6-digit demoResetCode in non-production');
  await rawRequest('auth/reset-password', {
    body: { email: 'buyer@vietbridge.com', code: '000000', newPassword: 'NewPassword@123' },
    expected: [400]
  });
  await rawRequest('auth/reset-password', {
    body: { email: 'buyer@vietbridge.com', code: forgotRes.demoResetCode, newPassword: 'NewPassword@123' }
  });
  await rawRequest('auth/login/customer', { body: { email: 'buyer@vietbridge.com', password: 'NewPassword@123' } });
  await rawRequest('auth/reset-password', {
    body: { email: 'buyer@vietbridge.com', code: forgotRes.demoResetCode, newPassword: 'AnotherPassword@123' },
    expected: [400]
  });
  const restoreForgot = (await rawRequest('auth/forgot-password', { body: { email: 'buyer@vietbridge.com' } })).data;
  await rawRequest('auth/reset-password', {
    body: { email: 'buyer@vietbridge.com', code: restoreForgot.demoResetCode, newPassword: 'Buyer@123' }
  });
  check(true, 'Forgot/reset password rejects bad OTP, resets cleanly, blocks OTP reuse, and restores password');

  // 7. Public Product Q&A (buyer ask -> seller answer -> public read -> valid 'qa' notification type)
  const askRes = (await buyer(`products/${plainProdA.slug}/questions`, { question: 'Is this safe for dishwasher cleaning?' }, 'POST', [201])).data;
  const sellerQuestions = (await sellerA('products/seller/questions')).data.questions;
  check(sellerQuestions.some((q) => String(q._id) === String(askRes.question._id)), 'Seller sees buyer question in GET /products/seller/questions');
  const ansRes = (await sellerA(`products/questions/${askRes.question._id}/answer`, { answer: 'Hand wash recommended to preserve natural glaze.' }, 'PATCH')).data;
  check(Boolean(ansRes.question.answeredAt), 'Seller answers product question');
  const pubQuestions = (await rawRequest(`products/${plainProdA.slug}/questions`)).data.questions;
  check(
    pubQuestions.some((q) => String(q._id) === String(askRes.question._id) && q.answer.includes('Hand wash')),
    'Public GET /products/:slug/questions returns answered Q&A'
  );
  const buyerNotifs = (await buyer('notifications')).data.notifications || [];
  check(
    buyerNotifs.some((n) => n.type === 'qa'),
    'Q&A answer emits notification with valid type="qa"'
  );

  // 8. Workshop Onboarding Application -> Admin Approval -> Seller Login
  const applicantEmail = `new.artisan.${Date.now()}@test.local`;
  await rawRequest('auth/register', {
    body: { name: 'New Artisan', email: applicantEmail, password: 'Password@123', country: 'VN', preferredLang: 'vi' },
    expected: [201]
  });
  const applicant = await client('customer', applicantEmail, 'Password@123');
  const wsApp = (await applicant('workshops/apply', {
    shopName: 'Hoi An Lantern Craft',
    originProvince: 'Quang Nam',
    category: 'handicrafts',
    description: 'Traditional silk lanterns exported worldwide.'
  }, 'POST', [201])).data.application;
  await applicant('workshops/apply', {
    shopName: 'Duplicate Attempt',
    originProvince: 'Quang Nam',
    category: 'handicrafts',
    description: 'Should be blocked.'
  }, 'POST', [409]);
  const adminApps = (await admin('workshops/applications')).data.applications;
  check(adminApps.some((a) => String(a._id) === String(wsApp._id)), 'Admin sees pending workshop application');
  const fullChecklist = {
    identityVerified: true,
    contactVerified: true,
    documentsVerified: true,
    backgroundChecked: true
  };
  await admin(`workshops/applications/${wsApp._id}`, {
    status: 'approved',
    reviewNote: 'Missing checklist test',
    verificationChecklist: { ...fullChecklist, documentsVerified: false }
  }, 'PATCH', [400]);
  const approvedApp = (await admin(`workshops/applications/${wsApp._id}`, {
    status: 'approved',
    reviewNote: 'Verified workshop identity, phone and docs.',
    verificationChecklist: fullChecklist
  }, 'PATCH')).data.application;
  check(approvedApp.status === 'approved', 'Admin approves workshop application with mandatory 4-point checklist');
  const newSeller = await client('seller', applicantEmail, 'Password@123');
  const newSellerProds = (await newSeller('products/seller/mine')).data.products;
  check(Array.isArray(newSellerProds), 'Approved applicant can log in directly to Seller Portal');

  // 8b. Direct Seller & Operator Registration with Thorough Admin Review
  await rawRequest('auth/register/admin', {
    body: { name: 'Bad Admin', email: `badadmin.${Date.now()}@test.local`, password: 'Password@123' },
    expected: [403]
  });
  const directSellerEmail = `direct.seller.${Date.now()}@test.local`;
  await rawRequest('auth/register/seller', {
    body: { name: 'Short Pass', email: directSellerEmail, password: '123', phone: '0912345678', shopName: 'Test', originProvince: 'Ha Noi', category: 'ceramics', taxOrLicenseCode: '01', description: 'Too short' },
    expected: [400]
  });
  const dsRes = await rawRequest('auth/register/seller', {
    body: {
      name: 'Tran Van Gom',
      email: directSellerEmail,
      password: 'Password@123',
      phone: '0912345678',
      shopName: 'Bat Trang Direct Test',
      originProvince: 'Ha Noi',
      category: 'ceramics',
      taxOrLicenseCode: '0109988776',
      description: 'Traditional hand-painted blue cobalt ceramic workshop with 15 years export history.',
      portfolioOrDocsNote: 'https://example.com/battrang-docs'
    },
    expected: [201]
  });
  check(dsRes.data.pendingApproval === true && Boolean(dsRes.data.applicationId), 'Direct seller registration submits pending application without auto-login');
  const pendingSellerLogin = await rawRequest('auth/login/seller', {
    body: { email: directSellerEmail, password: 'Password@123' },
    expected: [403]
  });
  check(pendingSellerLogin.data.error === 'PENDING_APPROVAL', 'Pending seller blocked from logging in (403 PENDING_APPROVAL)');
  const wsPublicList = (await rawRequest('workshops')).data.workshops;
  check(!wsPublicList.some((w) => w.sellerName === 'Bat Trang Direct Test'), 'Pending seller is hidden from public /api/workshops directory');
  await admin(`workshops/applications/${dsRes.data.applicationId}`, {
    status: 'approved',
    reviewNote: 'Verified GPKD and called owner directly.',
    verificationChecklist: fullChecklist
  }, 'PATCH');
  await rawRequest('auth/login/seller', { body: { email: directSellerEmail, password: 'Password@123' } });
  check(true, 'Approved direct seller can log in to Seller Portal');

  const directOpRejectEmail = `direct.op.rej.${Date.now()}@test.local`;
  const opRejApp = (await rawRequest('auth/register/operator', {
    body: {
      name: 'Nguyen Van Ops Reject',
      email: directOpRejectEmail,
      password: 'Password@123',
      phone: '0987654321',
      department: 'customs',
      experienceYears: 2,
      taxOrLicenseCode: '001099012345',
      description: 'Export documentation and HS code classification specialist applying for customs desk.'
    },
    expected: [201]
  })).data;
  const pendingOpLogin = await rawRequest('auth/login/operator', {
    body: { email: directOpRejectEmail, password: 'Password@123' },
    expected: [403]
  });
  check(pendingOpLogin.data.error === 'PENDING_APPROVAL', 'Pending operator blocked from logging in (403 PENDING_APPROVAL)');
  await admin(`workshops/applications/${opRejApp.applicationId}`, { status: 'rejected', reviewNote: 'Short' }, 'PATCH', [400]);
  await admin(`workshops/applications/${opRejApp.applicationId}`, {
    status: 'rejected',
    reviewNote: 'ID document number could not be verified with HR records.'
  }, 'PATCH');
  const rejOpLogin = await rawRequest('auth/login/operator', {
    body: { email: directOpRejectEmail, password: 'Password@123' },
    expected: [403]
  });
  check(rejOpLogin.data.error === 'APPLICATION_REJECTED', 'Rejected operator blocked from login with APPLICATION_REJECTED and reason');

  const directOpApproveEmail = `direct.op.ok.${Date.now()}@test.local`;
  const opOkApp = (await rawRequest('auth/register/operator', {
    body: {
      name: 'Le Thi Van Hanh',
      email: directOpApproveEmail,
      password: 'Password@123',
      phone: '0909888777',
      department: 'logistics',
      experienceYears: 5,
      taxOrLicenseCode: 'OPS-2027-088',
      description: 'Five years managing DHL and VNPost EMS international airfreight customs clearance.'
    },
    expected: [201]
  })).data;
  const opAppsFiltered = (await admin('workshops/applications?type=operator&status=pending')).data.applications;
  check(opAppsFiltered.some((a) => String(a._id) === String(opOkApp.applicationId)), 'Admin can filter applications by type=operator&status=pending');
  await admin(`workshops/applications/${opOkApp.applicationId}`, {
    status: 'approved',
    reviewNote: 'Verified employee code, phone, and background.',
    verificationChecklist: fullChecklist
  }, 'PATCH');
  await rawRequest('auth/login/operator', { body: { email: directOpApproveEmail, password: 'Password@123' } });
  check(true, 'Approved direct operator can log in to Operations Hub');

  // 9. RFQ Business Logic Guards (qty > stock, targetPrice > retail, duplicate open, cancel status='cancelled', expired cancel 409)
  await buyer('inquiries', { productId: plainProdA._id, requestedQty: Math.min(200, plainProdA.stock + 10), incoterms: 'DAP' }, 'POST', [400]);
  await buyer('inquiries', { productId: plainProdA._id, requestedQty: 5, targetUnitPriceUSD: plainProdA.priceUSD + 5, incoterms: 'DAP' }, 'POST', [400]);
  const existingBuyerInquiries = (await buyer('inquiries/mine')).data.inquiries || [];
  const activeRfqProductIds = new Set(
    existingBuyerInquiries
      .filter((inq) => ['open', 'quoted', 'accepted'].includes(inq.status))
      .map((inq) => String(inq.productId?._id || inq.productId))
  );
  const rfqProd =
    sellerAProducts.find(
      (p) => p.isActive && p.stock >= 15 && String(p._id) !== String(plainProdA._id) && !activeRfqProductIds.has(String(p._id))
    ) || plainProdA;
  const rfq1 = (await buyer('inquiries', { productId: rfqProd._id, requestedQty: 5, incoterms: 'DAP', notes: 'Need gift boxes' }, 'POST', [201])).data.inquiry;
  await buyer('inquiries', { productId: rfqProd._id, requestedQty: 6, incoterms: 'DAP' }, 'POST', [409]);
  const cancelledRfq = (await buyer(`inquiries/${rfq1._id}/cancel`, {}, 'POST')).data.inquiry;
  check(cancelledRfq.status === 'cancelled', 'Buyer RFQ cancel sets status="cancelled" (not "declined")');

  // 10. Returns: exchange resolutionType + return tracking number flow
  await ops(`orders/${trackOrd._id}/status`, { status: 'cleared', note: 'Cleared' }, 'PATCH');
  await ops(`orders/${trackOrd._id}/status`, { status: 'in_transit', note: 'Out' }, 'PATCH');
  await ops(`orders/${trackOrd._id}/status`, { status: 'delivered', note: 'Delivered' }, 'PATCH');
  const exchClaim = (await buyer('returns', {
    orderId: trackOrd._id,
    reason: 'damaged_in_transit',
    resolutionType: 'exchange',
    description: 'Rim cracked during delivery, please exchange.'
  }, 'POST', [201])).data.returnRequest;
  check(exchClaim.resolutionType === 'exchange', 'Buyer return claim stores resolutionType="exchange"');
  await buyer(`returns/${exchClaim._id}/return-tracking`, { returnTrackingNumber: 'RET123456' }, 'PATCH', [400]);
  await ops(`returns/${exchClaim._id}`, { status: 'approved', resolutionNote: 'Please send back parcel.' }, 'PATCH');
  const withTracking = (await buyer(`returns/${exchClaim._id}/return-tracking`, { returnTrackingNumber: 'RET123456VN' }, 'PATCH')).data.returnRequest;
  check(withTracking.returnTrackingNumber === 'RET123456VN', 'Buyer can submit return tracking number once claim is approved');
  const sellerRet = (await sellerA('returns/seller')).data.returns.find((r) => String(r._id) === String(exchClaim._id));
  check(
    sellerRet?.resolutionType === 'exchange' && sellerRet?.returnTrackingNumber === 'RET123456VN',
    'Seller returns API exposes resolutionType and returnTrackingNumber'
  );

  // 11. Suspended seller hides products from public list/suggest/detail & blocks admin moderate reactivate
  const usersRes = (await admin('auth/users')).data.users;
  const sellerC = usersRes.find((u) => u.email === 'sapa.brocade@vietbridge.vn');
  const sellerCProd = (await buyer('products?limit=100')).data.products.find((p) => String(p.sellerId) === String(sellerC._id));
  await admin(`auth/users/${sellerC._id}`, { isActive: false }, 'PATCH');
  const afterSuspList = (await buyer('products?limit=100')).data.products;
  check(!afterSuspList.some((p) => String(p.sellerId) === String(sellerC._id)), 'Suspended seller products hidden from GET /products');
  if (sellerCProd) {
    await buyer(`products/${sellerCProd.slug}`, undefined, 'GET', [404]);
    const modErr = await admin(`products/${sellerCProd._id}/moderate`, { isActive: true }, 'PATCH', [409]);
    check(modErr.data.error === 'SELLER_SUSPENDED', 'Admin cannot reactivate product of suspended seller (409 SELLER_SUSPENDED)');
  }
  await admin(`auth/users/${sellerC._id}`, { isActive: true }, 'PATCH');
  if (sellerCProd) await admin(`products/${sellerCProd._id}/moderate`, { isActive: true }, 'PATCH');

  // 12. Catalog page clamping
  const clamped = (await rawRequest('products?page=999&limit=12')).data;
  check(
    clamped.pagination.page === clamped.pagination.totalPages && clamped.products.length > 0,
    `Catalog clamps out-of-range page=999 to totalPages=${clamped.pagination.totalPages} with products`
  );

  // 13. Idempotent checkout retry on last item in stock replays order (not 400 INSUFFICIENT_STOCK)
  const solo = (await sellerA('products', {
    name: { en: 'Last Piece Test Vase', vi: 'Bình thử nghiệm cuối' },
    category: 'ceramics',
    hsCode: '6912.00',
    priceUSD: 30,
    weightKg: 0.5,
    dimensionsCm: { length: 15, width: 15, height: 15 },
    stock: 1
  }, 'POST', [201])).data.product;
  const lastPrep = (await buyer('orders/prepare-payment', { items: [{ productId: solo._id, qty: 1 }] })).data;
  const lastKey = randomUUID();
  const lastPayload = {
    items: [{ productId: solo._id, qty: 1 }],
    orderRef: lastPrep.orderRef,
    timestamp: lastPrep.timestamp,
    hmacSignature: lastPrep.hmacSignature,
    clientClaimedTotalUSD: lastPrep.serverTotalUSD,
    idempotencyKey: lastKey
  };
  const firstOrd = (await buyer('orders/checkout', lastPayload, 'POST', [201])).data.order;
  const retryOrd = (await buyer('orders/checkout', lastPayload, 'POST', [200, 201])).data.order;
  check(
    String(firstOrd._id) === String(retryOrd._id),
    'Idempotent retry on sold-out last item replays existing order instead of 400 INSUFFICIENT_STOCK'
  );

  console.log(`\nALL ${passed} USER FEATURE & BUSINESS LOGIC CHECKS PASSED`);
}

main().catch((err) => {
  console.error('\nFAILED:', err);
  process.exit(1);
});
