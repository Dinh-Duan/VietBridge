import express from 'express';
import mongoose from 'mongoose';
import { cancellationMode, cancellationTransition, deliverCancellationNotice, finishCancellation, nextShipmentStatuses, refundedCents } from '../services/orderLifecycle.js';
import { computeOrderWorkshopSettlement, getRefundedCentsByOrderIds, getReturnBreakdownByOrderIds, toCents, fromCents } from '../services/settlementService.js';
import ReturnRequest from '../models/ReturnRequest.js';
import User from '../models/User.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Voucher from '../models/Voucher.js';
import CustomsDocument from '../models/CustomsDocument.js';
import AffiliatePartner from '../models/AffiliatePartner.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { calculateLandedCost } from '../services/landedCostService.js';
import { computeOrderActualDurations } from '../services/analyticsService.js';
import {
  createPaymentSignature,
  verifyPaymentSignature,
  buildVietQrData
} from '../services/paymentService.js';
import {
  completeOrderPostActions,
  evaluatePostCheckoutStatus,
  formatCustomsDocSummary,
  getTestFailStage,
  getTestGateName,
  recoverPendingPostCheckoutOrders,
  isTestHookEnabled,
  withOrderLifecycleLock,
  cancelScheduledOrderConfirmationEmails,
  waitOnTestGate,
  awaitGateEntered,
  releaseTestGate
} from '../services/checkoutRecoveryService.js';
import { dispatchDueEmails } from '../services/emailScheduler.js';
import EmailCampaign from '../models/EmailCampaign.js';
import { recordAudit } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { getExchangeRates } from '../services/exchangeRateService.js';

const router = express.Router();

// Reserve an annual sequence number before preparing payment, including concurrent checkouts.
async function allocateOrderNumber() {
  const year = new Date().getUTCFullYear();
  const counters = Order.db.collection('order_sequences');
  for (;;) {
    const row = await counters.findOneAndUpdate(
      {_id:String(year)}, { $inc:{value:1} }, {upsert:true, returnDocument:'after', includeResultMetadata:false}
    );
    const number = 'VB-' + year + '-' + String(row.value + 9999);
    if (!await Order.exists({orderNumber:number})) return number;
  }
}

function deliveryAddress(input, user, country) {
  const profile = user.shippingAddress;
  const saved = (profile?.country || user.country) === country ? profile : null;
  const address = input && Object.keys(input).length ? input : saved;
  if (!address || (address.country && address.country !== country)) return null;
  const values = {country};
  for (const key of ['fullName','street','postalCode','city','phone']) {
    const raw = address[key] || (key === 'fullName' ? user.name : '');
    if (typeof raw !== 'string' || !raw.trim()) return null;
    values[key] = raw.trim();
  }
  return values;
}
const ALLOWED_ORDER_STATUSES = [
  'lost',
  'pending_payment',
  'paid',
  'processing',
  'packed',
  'customs_clearance',
  'cleared',
  'in_transit',
  'delivered',
  'cancelled'
];
const POST_PACKED_STATUSES = ['packed', 'customs_clearance', 'cleared', 'in_transit', 'delivered'];

function getWorkshopProgress(order) {
  const uniqueSellerIds = [...new Set((order.items || []).map((i) => String(i.sellerId)).filter(Boolean))];
  const readySet = new Set((order.readySellerIds || []).map((id) => String(id)));
  const readyIds = uniqueSellerIds.filter((id) => readySet.has(id));
  const totalWorkshops = uniqueSellerIds.length;
  const readyCount = readyIds.length;
  return {
    uniqueSellerIds,
    readySellerIds: readyIds,
    readyCount,
    totalWorkshops,
    allReady: totalWorkshops > 0 ? readyCount >= totalWorkshops : true
  };
}

async function auditIfAbnormalCancellation(order, actor, ip) {
  const recentCancels = await Order.countDocuments({
    userId: order.userId,
    status: 'cancelled',
    updatedAt: { $gte: new Date(Date.now() - 24 * 3600 * 1000) }
  });

  if (recentCancels >= 2 || order.totalUSD >= 150) {
    await recordAudit({
      action: 'ORDER_CANCELLED_ABNORMAL',
      severity: 'warn',
      actor,
      ip,
      country: order.destinationCountry,
      resource: order.orderNumber,
      details: { recentCancels24h: recentCancels, totalUSD: order.totalUSD }
    });
  }
}

// Step 1 of Checkout: Generate Server-signed HMAC payment payload + Dynamic VietQR
router.post('/prepare-payment', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const {
      items,
      countryCode = 'US',
      carrierCode = 'DHL',
      currency = 'USD',
      voucherCode = '',
      incoterms = 'DDP',
      provider = 'stripe_sandbox',
      acceptedInquiryId = ''
    } = req.body;

    const quote = await calculateLandedCost({
      items,
      countryCode,
      carrierCode,
      currency,
      voucherCode,
      incoterms,
      acceptedInquiryId,
      buyerId: req.user._id
    });

    const orderRef = await allocateOrderNumber();
    const timestamp = Date.now();
    const hmacSignature = createPaymentSignature({
      orderRef,
      amountUSD: quote.pricing.totalUSD,
      currency: quote.pricing.currency,
      provider,
      timestamp
    });

    const amountVND = quote.pricing.totalUSD * (quote.pricing.vndRate || 25450);
    const vietQr = buildVietQrData({ amountVND, orderRef });

    res.json({
      orderRef,
      timestamp,
      hmacSignature,
      serverTotalUSD: quote.pricing.totalUSD,
      quote,
      vietQr
    });
  } catch (err) {
    if (err.code === 'INSUFFICIENT_STOCK') {
      return res.status(400).json({ error: 'INSUFFICIENT_STOCK', message: err.message, stockIssue: err.stockIssue });
    }
    res.status(400).json({ message: err.message });
  }
});

function normalizeIdempotencyKey(req) {
  const raw = req.body?.idempotencyKey || req.headers?.['idempotency-key'];
  if (typeof raw !== 'string') return undefined;
  const clean = raw.trim();
  return clean ? clean.slice(0, 128) : undefined;
}

async function buildReplayResponse(existingOrder, { actor, ip, failStage = '' } = {}) {
  const statusEval = evaluatePostCheckoutStatus(existingOrder);
  if (statusEval.needsRetry) {
    const recovered = await completeOrderPostActions(existingOrder._id, { actor, ip, failStage });
    if (recovered) {
      return {
        ...recovered,
        idempotentReplay: true
      };
    }
  }

  const doc = existingOrder.documentId
    ? await CustomsDocument.findById(existingOrder.documentId).lean()
    : await CustomsDocument.findOne({ orderId: existingOrder._id }).lean();

  return {
    order: existingOrder,
    customsDocument: statusEval.documentStatus === 'ready' ? formatCustomsDocSummary(doc) : null,
    postCheckoutStatus: statusEval,
    idempotentReplay: true
  };
}

// Step 2 of Checkout: Verify HMAC + Idempotency + Atomic Stock Deduction + Create Order + Durable Post-Order Recovery
router.post('/checkout', requireAuth, requireRoles('customer'), async (req, res) => {
  const deductedItems = [];
  let voucherIncremented = '';
  let createdOrder = null;
  const idempotencyKey = normalizeIdempotencyKey(req);
  const failStage = getTestFailStage(req);

  try {
    const {
      items,
      countryCode = 'US',
      carrierCode = 'DHL',
      currency = 'USD',
      voucherCode = '',
      incoterms = 'DDP',
      shippingAddress = {},
      provider = 'stripe_sandbox',
      orderRef,
      timestamp,
      hmacSignature,
      clientClaimedTotalUSD,
      utm = {},
      affiliateCode = '',
      acceptedInquiryId = '',
      sessionId = 'live-session',
      language = 'en'
    } = req.body;

    // 0. Idempotency replay guard (resumes pending/failed post-order steps automatically)
    if (idempotencyKey) {
      const existing = await Order.findOne({ userId: req.user._id, idempotencyKey }).lean();
      if (existing) {
        const replayPayload = await buildReplayResponse(existing, {
          actor: req.user,
          ip: req.ip,
          failStage
        });
        return res.status(200).json(replayPayload);
      }
    }

    // 1. ALWAYS recalculate authoritative Landed Cost server-side from MongoDB
    const quote = await calculateLandedCost({
      items,
      countryCode,
      carrierCode,
      currency,
      voucherCode,
      incoterms,
      acceptedInquiryId,
      buyerId: req.user._id
    });

    if (voucherCode && voucherCode.trim() && ['EXHAUSTED', 'PER_USER_LIMIT'].includes(quote.voucherRejectedReason)) {
      return res.status(400).json({
        error: 'VOUCHER_EXHAUSTED',
        message: 'Mã ưu đãi đã hết lượt sử dụng. Vui lòng cập nhật lại đơn hàng.'
      });
    }

    const authoritativeTotal = quote.pricing.totalUSD;

    // 2. Mandatory Payment Integrity & HMAC Verification (Blocks unsigned or tampered payloads!)
    if (!hmacSignature || !timestamp || !orderRef) {
      await recordAudit({
        action: 'PAYMENT_TAMPER_DETECTED',
        severity: 'critical',
        actor: req.user,
        ip: req.ip,
        country: quote.country.code,
        resource: 'POST /api/orders/checkout',
        details: {
          reason: 'MISSING_HMAC_SIGNATURE',
          orderRef: orderRef || null,
          hasTimestamp: Boolean(timestamp),
          hasSignature: Boolean(hmacSignature)
        }
      });

      return res.status(400).json({
        error: 'PAYMENT_SIGNATURE_REQUIRED',
        message: 'Checkout requires a valid server-signed payment payload from /api/orders/prepare-payment.'
      });
    }

    const ref = String(orderRef).trim();
    const amountMismatch =
      clientClaimedTotalUSD !== undefined &&
      Math.abs(Number(clientClaimedTotalUSD) - authoritativeTotal) > 0.02;

    const hmacValid = verifyPaymentSignature({
      orderRef: ref,
      amountUSD: authoritativeTotal,
      currency: quote.pricing.currency,
      provider,
      timestamp,
      signature: hmacSignature
    });

    if (amountMismatch || !hmacValid) {
      await recordAudit({
        action: 'PAYMENT_TAMPER_DETECTED',
        severity: 'critical',
        actor: req.user,
        ip: req.ip,
        country: quote.country.code,
        resource: 'POST /api/orders/checkout',
        details: {
          orderRef: ref,
          clientClaimedTotalUSD: Number(clientClaimedTotalUSD),
          serverAuthoritativeUSD: authoritativeTotal,
          hmacValid
        }
      });

      return res.status(400).json({
        error: 'PAYMENT_INTEGRITY_FAILED',
        message: `Security Alert: Payment integrity check failed! Client claimed $${Number(
          clientClaimedTotalUSD
        ).toFixed(2)} vs Server authoritative $${authoritativeTotal.toFixed(
          2
        )} (HMAC valid: ${hmacValid}). Incident logged to Security Monitor.`
      });
    }

    const address = deliveryAddress(shippingAddress, req.user, quote.country.code);
    if (!address) return res.status(400).json({message:'Vui lòng xác nhận đầy đủ địa chỉ đúng quốc gia nhận hàng.'});

    // 3. Atomic stock deduction (variant-aware) with compensating rollback on failure
    for (const item of quote.items) {
      const hasVariant = Boolean(item.variantSku);
      const updated = hasVariant
        ? await Product.updateOne(
            {
              _id: item.productId,
              isActive: true,
              variants: { $elemMatch: { sku: item.variantSku, stock: { $gte: item.qty } } }
            },
            { $inc: { 'variants.$.stock': -item.qty, __v: 1 } }
          )
        : await Product.updateOne(
            { _id: item.productId, isActive: true, stock: { $gte: item.qty } },
            { $inc: { stock: -item.qty, __v: 1 } }
          );
      if (updated.modifiedCount === 0) {
        if (deductedItems.length > 0) {
          await Promise.all(
            deductedItems.map((d) =>
              d.variantSku
                ? Product.updateOne(
                    { _id: d.productId, 'variants.sku': d.variantSku },
                    { $inc: { 'variants.$.stock': d.qty, __v: 1 } }
                  )
                : Product.updateOne({ _id: d.productId }, { $inc: { stock: d.qty, __v: 1 } })
            )
          );
          deductedItems.length = 0;
        }
        // Handle idempotent retry race on the last unit(s) in stock
        if (idempotencyKey) {
          const existingOrder = await Order.findOne({ userId: req.user._id, idempotencyKey }).lean();
          if (existingOrder) {
            const replayPayload = await buildReplayResponse(existingOrder, {
              actor: req.user,
              ip: req.ip,
              failStage
            });
            return res.status(200).json(replayPayload);
          }
        }
        return res.status(400).json({ error: 'INSUFFICIENT_STOCK', message: `Insufficient stock for ${item.nameEn}` });
      }
      deductedItems.push({ productId: item.productId, variantSku: item.variantSku || '', qty: item.qty });
    }

    if (quote.appliedVoucher?.code) {
      const vUpdate = await Voucher.updateOne(
        {
          code: quote.appliedVoucher.code,
          isActive: true,
          expiresAt: { $gt: new Date() },
          $expr: { $lt: ['$usedCount', '$maxUses'] }
        },
        { $inc: { usedCount: 1 } }
      );
      if (vUpdate.modifiedCount === 0) {
        throw new Error(`Voucher ${quote.appliedVoucher.code} is no longer available or has reached its usage limit.`);
      }
      voucherIncremented = quote.appliedVoucher.code;
    }

    if (failStage === 'before_order_create') {
      throw new Error('Simulated failure before saving order');
    }

    // Optional Affiliate Partner attribution (commission credited idempotently in post-order step)
    let resolvedAffiliateCode = '';
    let affiliateCommissionUSD = 0;
    const normalizedRef = typeof affiliateCode === 'string' ? affiliateCode.trim().toUpperCase() : '';
    if (normalizedRef) {
      const affiliatePartner = await AffiliatePartner.findOne({ code: normalizedRef, isActive: true }).lean();
      if (affiliatePartner) {
        resolvedAffiliateCode = affiliatePartner.code;
        const merchDiscountUSD = quote.appliedVoucher?.discountType === 'free_shipping' ? 0 : quote.pricing.discountUSD;
        const commissionBaseUSD = Math.max(0, Number((quote.pricing.subtotalUSD - merchDiscountUSD).toFixed(2)));
        affiliateCommissionUSD = Number((commissionBaseUSD * affiliatePartner.commissionRate).toFixed(2));
      }
    }

    // 4. Create Order (persists durable postCheckout status before running side effects)
    const order = await Order.create({
      orderNumber: ref,
      userId: req.user._id,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      ...(acceptedInquiryId && {inquiryId:acceptedInquiryId}),
      buyerName: address.fullName,
      buyerEmail: req.user.email,
      buyerTimezone: req.user.timezone || quote.country.timezone,
      shippingAddress: address,
      items: quote.items,
      destinationCountry: quote.country.code,
      currency: quote.pricing.currency,
      exchangeRateAtOrder: quote.pricing.exchangeRate,
      incoterms,
      carrier: quote.selectedCarrier.code,
      carrierName: quote.selectedCarrier.name,
      orderNote: String(req.body.orderNote || '').trim().slice(0, 500),
      giftWrap: Boolean(req.body.giftWrap),
      giftMessage: req.body.giftWrap ? String(req.body.giftMessage || '').trim().slice(0, 300) : '',
      actualWeightKg: quote.weight.actualWeightKg,
      volumetricWeightKg: quote.weight.volumetricWeightKg,
      chargeableWeightKg: quote.weight.billedWeightKg,
      subtotalUSD: quote.pricing.subtotalUSD,
      shippingFeeUSD: quote.pricing.shippingFeeUSD,
      importDutyUSD: quote.pricing.importDutyUSD,
      vatUSD: quote.pricing.vatUSD,
      discountUSD: quote.pricing.discountUSD,
      voucherCode: quote.appliedVoucher?.code || '',
      totalUSD: quote.pricing.totalUSD,
      totalLocal: quote.pricing.totalLocal,
      shippingToOrderRatio: quote.pricing.shippingToOrderRatio,
      status: 'paid',
      customsHours: quote.selectedCarrier.avgCustomsHours,
      transitHours: quote.selectedCarrier.minDays * 24,
      timeline: [
        {
          status: 'paid',
          location: 'VietBridge Export Hub (HCMC, VN)',
          note: 'Payment confirmed',
          timestamp: new Date()
        }
      ],
      payment: {
        provider,
        sandboxRef: `SBX-${ref}`,
        hmacSignature,
        integrityVerified: true,
        paidAt: new Date(),
        status: 'succeeded'
      },
      utm: {
        source: utm.source || 'direct',
        medium: utm.medium || 'none',
        campaign: utm.campaign || 'organic'
      },
      affiliateCode: resolvedAffiliateCode,
      affiliateCommissionUSD,
      postCheckout: {
        documentStatus: 'pending',
        emailStatus: 'pending',
        affiliateRecorded: false,
        purchaseEventRecorded: false,
        notificationSent: false,
        language,
        sessionId,
        lastError: '',
        retryCount: 0,
        lastAttemptAt: new Date()
      }
    });
    createdOrder = order;

    // 5. Idempotently execute post-order steps (affiliate, RSA customs doc, email, purchase event, notification)
    const completed = await completeOrderPostActions(order._id, {
      actor: req.user,
      ip: req.ip,
      failStage
    });

    return res.status(201).json(completed);
  } catch (err) {
    if (deductedItems.length > 0 && !createdOrder) {
      await Promise.all(
        deductedItems.map((d) =>
          d.variantSku
            ? Product.updateOne(
                { _id: d.productId, 'variants.sku': d.variantSku },
                { $inc: { 'variants.$.stock': d.qty, __v: 1 } }
              )
            : Product.updateOne({ _id: d.productId }, { $inc: { stock: d.qty, __v: 1 } })
        )
      ).catch(() => {});
    }
    if (voucherIncremented && !createdOrder) {
      await Voucher.updateOne(
        { code: voucherIncremented, usedCount: { $gt: 0 } },
        { $inc: { usedCount: -1 } }
      ).catch(() => {});
    }
    if (err?.code === 11000 && idempotencyKey) {
      const existing = await Order.findOne({ userId: req.user._id, idempotencyKey }).lean();
      if (existing) {
        const replayPayload = await buildReplayResponse(existing, {
          actor: req.user,
          ip: req.ip,
          failStage
        });
        return res.status(200).json(replayPayload);
      }
    }
    if (err.code === 11000 && err.keyPattern?.inquiryId) {
      return res.status(409).json({message:'Báo giá đã được sử dụng.'});
    }
    res.status(400).json({ message: err.message });
  }
});

// Retry / poll durable post-order actions (coordinated via per-order lifecycle lock; blocked on cancelled orders)
router.post('/:id/retry-post-actions', requireAuth, requireRoles('customer', 'operator', 'admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Order not found' });
    }
    const order = await Order.findById(req.params.id).lean();
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (req.user.role === 'customer' && String(order.userId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to access this order.' });
    }
    if (order.status === 'cancelled' || order.cancelledAt) {
      await cancelScheduledOrderConfirmationEmails(order.orderNumber).catch(() => {});
      return res.status(400).json({
        error: 'ORDER_CANCELLED',
        message: 'Đơn hàng đã bị hủy, không thể chạy lại xử lý sau thanh toán.'
      });
    }
    const result = await completeOrderPostActions(order._id, {
      actor: req.user,
      ip: req.ip,
      failStage: getTestFailStage(req),
      testGate: getTestGateName(req)
    });
    if (result?.cancelled) {
      return res.status(400).json({
        error: 'ORDER_CANCELLED',
        message: 'Đơn hàng đã bị hủy, không thể chạy lại xử lý sau thanh toán.'
      });
    }
    return res.json({
      ...result,
      order: result.order ? { ...result.order, cancellationMode: cancellationMode(result.order) } : result.order
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Controlled test-only recovery/scheduler/gate endpoints (active ONLY when ENABLE_CHECKOUT_TEST_HOOKS=true)
router.post('/internal/recover-pending', requireAuth, requireRoles('admin'), async (_req, res) => {
  if (!isTestHookEnabled()) return res.status(404).json({ message: 'Not found' });
  const result = await recoverPendingPostCheckoutOrders();
  return res.json(result);
});

router.post('/internal/dispatch-due-emails', requireAuth, requireRoles('admin'), async (req, res) => {
  if (!isTestHookEnabled()) return res.status(404).json({ message: 'Not found' });
  if (req.body?.makeDueOrderNumber) {
    await EmailCampaign.updateMany(
      { orderNumber: String(req.body.makeDueOrderNumber), triggerType: 'order_confirmation', status: 'scheduled' },
      { $set: { scheduledUtcAt: new Date(Date.now() - 60_000) } }
    );
  }
  const result = await dispatchDueEmails({ testGate: getTestGateName(req) });
  return res.json(result);
});

router.post('/internal/test-gate', requireAuth, requireRoles('admin'), async (req, res) => {
  if (!isTestHookEnabled()) return res.status(404).json({ message: 'Not found' });
  const { action, name } = req.body || {};
  if (action === 'wait-entered') {
    const entered = await awaitGateEntered(name, Number(req.body.timeoutMs) || 5000);
    return res.json({ entered });
  }
  if (action === 'release') {
    const released = releaseTestGate(name);
    return res.json({ released });
  }
  return res.status(400).json({ message: 'Invalid test-gate action' });
});

// Public Guest Order Tracking (PII-safe: requires matching email or postal code)
router.post('/track', async (req, res) => {
  try {
    const orderNumber = String(req.body.orderNumber || '').trim().toUpperCase();
    const verifier = String(req.body.emailOrPostal || '').trim().toLowerCase();
    if (!orderNumber || !verifier) {
      return res.status(400).json({ message: 'Order number and email or postal code are required.' });
    }

    const order = await Order.findOne({ orderNumber }).lean();
    if (!order) {
      return res.status(404).json({ message: 'No shipment matches that order number and verification detail.' });
    }

    const normPostal = (v) => String(v || '').replace(/[\s-]+/g, '').toLowerCase();
    const emailMatch = String(order.buyerEmail || '').trim().toLowerCase() === verifier;
    const postalMatch = normPostal(order.shippingAddress?.postalCode) === normPostal(verifier);
    if (!emailMatch && !postalMatch) {
      return res.status(404).json({ message: 'No shipment matches that order number and verification detail.' });
    }

    return res.json({
      shipment: {
        orderNumber: order.orderNumber,
        status: order.status,
        destinationCountry: order.destinationCountry,
        carrier: order.carrier,
        carrierName: order.carrierName,
        trackingNumber: order.trackingNumber || '',
        orderNote: order.orderNote || '',
        giftWrap: Boolean(order.giftWrap),
        incoterms: order.incoterms,
        createdAt: order.createdAt,
        customsHours: order.customsHours,
        transitHours: order.transitHours,
        itemsCount: (order.items || []).reduce((s, i) => s + (i.qty || 1), 0),
        documentNumber: order.status === 'cancelled' ? '' : order.documentNumber || '',
        timeline: order.timeline || []
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Customer's own orders
router.get('/mine', requireAuth, requireRoles('customer'), async (req, res) => {
  const orders = await Order.find({ userId: req.user._id }).select('-cancellation.recallResponses').sort({ createdAt: -1 }).lean();
  res.json({ orders: orders.map(o => ({...o, cancellationMode:cancellationMode(o)})) });
});

// Seller's own workshop orders (strictly scoped to items belonging to this seller)
router.get('/seller', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const orders = await Order.find({ 'items.sellerId': req.user._id }).sort({ createdAt: -1 }).lean();
    const mySellerId = String(req.user._id);

    const { refundedCentsMap, attributionByOrder, openDisputeByOrder } = await getReturnBreakdownByOrderIds(orders.map((o) => o._id));
    const scoped = orders.map((o) => {
      const orderKey = String(o._id);
      const sellerItems = o.items.filter((i) => String(i.sellerId) === mySellerId);
      const grossRevenueUSD = Number(
        sellerItems.reduce((sum, i) => sum + Number(i.lineTotalUSD || 0), 0).toFixed(2)
      );
      const orderRefundedCents = refundedCentsMap.get(orderKey) || 0;
      const settlement = computeOrderWorkshopSettlement(o, orderRefundedCents, attributionByOrder.get(orderKey) || null);
      const w = settlement.workshops.get(mySellerId);
      const sellerRevenueUSD = o.status === 'cancelled'
        ? 0
        : w
          ? fromCents(Math.max(0, w.grossCents - Math.round((w.grossCents * w.refundedDeductionCents) / Math.max(1, w.netBeforeRefundCents))))
          : grossRevenueUSD;
      const openInfo = openDisputeByOrder.get(orderKey);
      const hasOpenReturn = Boolean(openInfo && (openInfo.claimedSellerIds.size === 0 || openInfo.claimedSellerIds.has(mySellerId)));
      const progress = getWorkshopProgress(o);
      const sellerReady = progress.readySellerIds.includes(mySellerId);
      return {
        _id: o._id,
        orderNumber: o.orderNumber,
        buyerName: o.buyerName,
        shippingCity: o.shippingAddress?.city || '',
        incoterms: o.incoterms,
        destinationCountry: o.destinationCountry,
        currency: o.currency,
        carrierName: o.carrierName,
        status: o.status,
        createdAt: o.createdAt,
        sellerItems,
        grossRevenueUSD,
        refundedDeductionUSD: w ? fromCents(w.refundedDeductionCents) : 0,
        refundStatus: w ? w.refundStatus : 'none',
        hasOpenReturn,
        openReturnStatus: hasOpenReturn ? openInfo.status : null,
        openReturnCount: hasOpenReturn ? openInfo.count : 0,
        sellerRevenueUSD,
        cancellationPending: o.cancellation?.state === 'requested',
        recallRequestedAt: o.cancellation?.requestedAt,
        canRecall: o.cancellation?.recallResponses?.find((r) => String(r.sellerId) === mySellerId)?.canRecall,
        orderNote: o.orderNote || '',
        giftWrap: Boolean(o.giftWrap),
        giftMessage: o.giftMessage || '',
        trackingNumber: o.trackingNumber || '',
        sellerReady,
        readyWorkshopsCount: progress.readyCount,
        totalWorkshopsCount: progress.totalWorkshops
      };
    });

    const countrySummary = {};
    let totalSellerRevenueUSD = 0;
    for (const s of scoped) {
      if (s.status === 'cancelled' || s.status === 'lost') continue;
      totalSellerRevenueUSD += s.sellerRevenueUSD;
      countrySummary[s.destinationCountry] =
        (countrySummary[s.destinationCountry] || 0) + s.sellerRevenueUSD;
    }

    res.json({
      orders: scoped,
      summary: {
        totalOrders: scoped.length,
        totalSellerRevenueUSD: Number(totalSellerRevenueUSD.toFixed(2)),
        byCountry: Object.entries(countrySummary)
          .map(([country, revenueUSD]) => ({
            country,
            revenueUSD: Number(revenueUSD.toFixed(2))
          }))
          .sort((a, b) => b.revenueUSD - a.revenueUSD)
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/:id/recall', requireAuth, requireRoles('seller'), async (req, res) => {
  // Workshop input informs Ops. Physical inspection is still required before restocking.
  const { canRecall, requestedAt } = req.body || {};
  if (typeof canRecall !== 'boolean' || !Number.isFinite(Date.parse(requestedAt))) {
    return res.status(400).json({ message: 'Invalid recall response.' });
  }
  try {
    await withShipmentOrder(req, res, async current => {
      const sellerId = String(req.user._id);
      if (!getWorkshopProgress(current).readySellerIds.includes(sellerId)) {
        return res.status(403).json({ message: 'Only workshops that handed over goods may respond.' });
      }
      const responses = (current.cancellation?.recallResponses || []).filter(r => String(r.sellerId) !== sellerId);
      responses.push({ sellerId, canRecall, respondedAt: new Date() });
      const result = await Order.updateOne({
        _id: current._id, updatedAt: current.updatedAt,
        'cancellation.state': 'requested', 'cancellation.requestedAt': new Date(requestedAt)
      }, { $set: { 'cancellation.recallResponses': responses } }, { runValidators: true });
      if (!result.matchedCount) return res.status(409).json({ message: 'Yêu cầu hủy đã thay đổi. Vui lòng tải lại đơn.' });
      await recordAudit({
        action: 'ORDER_RECALL_RESPONDED',
        severity: canRecall ? 'info' : 'warn',
        actor: req.user,
        ip: req.ip,
        country: 'VN',
        resource: current.orderNumber,
        details: { canRecall }
      });
      const opsUsers = await User.find({ role: 'operator', isActive: true }).select('_id').lean();
      await Promise.allSettled(
        opsUsers.map((op) => createNotification({
          userId: op._id,
          type: 'order',
          title: `Phản hồi thu hồi · ${current.orderNumber}`,
          message: `${req.user.shopName || req.user.name}: ${canRecall ? 'Có thể thu hồi kiện hàng' : 'KHÔNG thể thu hồi kiện hàng'}.`,
          link: '/operator'
        }))
      );
      res.json({ canRecall });
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Atomic handover per workshop.
router.patch('/:id/seller-ready', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Order not found' });
    }
    return await withOrderLifecycleLock(req.params.id, async () => {
      const mySellerId = String(req.user._id);
      const workshopName = req.user.shopName || req.user.name;
      const customNote = String(req.body?.note || '').trim();
      const location = `${workshopName} (${req.user.originProvince || 'Vietnam'})`;
      const MAX_RETRIES = 6;

      for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
        const order = await Order.findById(req.params.id).lean();
        if (!order) return res.status(404).json({ message: 'Order not found' });

        const progress = getWorkshopProgress(order);
        if (!progress.uniqueSellerIds.includes(mySellerId)) {
          return res.status(403).json({
            error: 'FORBIDDEN_WORKSHOP',
            message: 'This order does not contain items from your workshop.'
          });
        }

        if (order.cancellation?.state === 'requested') return res.status(409).json({message:'Đang chờ duyệt hủy đơn.'});
        if (order.status === 'cancelled' || order.cancelledAt) {
          return res.status(400).json({
            error: 'INVALID_READY_STATE',
            message: 'Order has been cancelled and cannot be marked Ready to Ship.'
          });
        }

        if (progress.readySellerIds.includes(mySellerId)) {
          return res.status(400).json({
            error: 'ALREADY_MARKED_READY',
            message: 'Xưởng của bạn đã xác nhận đóng gói cho đơn hàng này trước đó.'
          });
        }

        if (!['paid', 'processing'].includes(order.status)) {
          return res.status(400).json({
            error: 'INVALID_READY_STATE',
            message: `Order with status "${order.status}" cannot be marked Ready to Ship.`
          });
        }

        const nextReadyCount = progress.readyCount + 1;
        const totalWorkshops = progress.totalWorkshops;
        const allReady = nextReadyCount >= totalWorkshops;
        const nextStatus = allReady ? 'packed' : 'processing';
        const defaultNote = allReady
          ? (totalWorkshops > 1
            ? `${nextReadyCount}/${totalWorkshops} xưởng đã đóng gói (${workshopName}) — Hoàn tất bàn giao xuất khẩu`
            : `Xưởng ${workshopName} đã đóng gói chuẩn xuất khẩu và sẵn sàng bàn giao vận chuyển`)
          : `${nextReadyCount}/${totalWorkshops} xưởng đã đóng gói (${workshopName} đã bàn giao xuất khẩu)`;

        const readyCountCondition = progress.readyCount === 0
          ? { $or: [{ readySellerIds: { $exists: false } }, { readySellerIds: { $size: 0 } }] }
          : { readySellerIds: { $size: progress.readyCount } };

        const updated = await Order.findOneAndUpdate(
          {
            _id: order._id,
            status: order.status,
            'cancellation.state': { $ne: 'requested' },
            cancelledAt: null,
            $and: [
              { readySellerIds: { $ne: req.user._id } },
              readyCountCondition
            ]
          },
          {
            $addToSet: { readySellerIds: req.user._id },
            $set: { status: nextStatus },
            $push: {
              timeline: {
                status: nextStatus,
                location,
                note: customNote || defaultNote,
                timestamp: new Date()
              }
            }
          },
          { new: true }
        );

        if (!updated) {
          continue;
        }

        const finalProgress = getWorkshopProgress(updated);
        await recordAudit({
          action: 'SELLER_READY_TO_SHIP',
          severity: 'info',
          actor: req.user,
          ip: req.ip,
          country: updated.destinationCountry,
          resource: updated.orderNumber,
          details: {
            workshopName,
            readyCount: finalProgress.readyCount,
            totalWorkshops: finalProgress.totalWorkshops,
            resultingStatus: updated.status
          }
        });

        const buyerUser = await User.findById(updated.userId).select('preferredLang').lean();
        const buyerLang = buyerUser?.preferredLang === 'en' ? 'en' : 'vi';
        await createNotification({
          userId: updated.userId,
          type: 'order',
          title: allReady
            ? `Đơn ${updated.orderNumber} đã đóng gói xong`
            : `Đơn ${updated.orderNumber}: ${finalProgress.readyCount}/${finalProgress.totalWorkshops} xưởng đã đóng gói`,
          message: allReady
            ? `${workshopName} đã hoàn tất đóng gói và sẵn sàng bàn giao hãng vận chuyển.`
            : `${workshopName} đã bàn giao phần hàng của xưởng (${finalProgress.readyCount}/${finalProgress.totalWorkshops} xưởng hoàn tất).`,
          link: `/${buyerLang}/orders?order=${updated.orderNumber}`
        });

        return res.json({
          order: updated,
          workshopProgress: {
            readyCount: finalProgress.readyCount,
            totalWorkshops: finalProgress.totalWorkshops,
            allReady: finalProgress.allReady
          }
        });
      }

      return res.status(409).json({
        error: 'CONCURRENT_UPDATE_CONFLICT',
        message: 'Đơn hàng đang được cập nhật đồng thời. Vui lòng thử lại.'
      });
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Operations & Admin global orders queue
router.get('/', requireAuth, requireRoles('operator', 'admin'), async (req, res) => {
  try {
    const { status, country, search, queue, limit = 60, page } = req.query;
    const filter = {};
    if (status === 'cancel_requested') filter['cancellation.state'] = 'requested';
    else if (status && status !== 'all') filter.status = status;
    if (!filter.status && queue === 'customs') filter.status = { $in: ['customs_clearance', 'cleared'] };
    if (country && country !== 'all') filter.destinationCountry = country;
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ orderNumber: rx }, { buyerName: rx }, { buyerEmail: rx }];
    }
    const requestedLimit = Number(limit);
    const pageSize = Number.isSafeInteger(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 200) : 60;
    const ordersQuery = Order.find(filter).sort({ createdAt: -1, _id: -1 }).limit(pageSize);
    let pagination;
    if (page !== undefined) {
      const requestedPage = Number(page);
      if (!Number.isSafeInteger(requestedPage) || requestedPage < 1) {
        return res.status(400).json({ message: 'Page must be a positive integer.' });
      }
      const total = await Order.countDocuments(filter);
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const currentPage = Math.min(requestedPage, totalPages);
      ordersQuery.skip((currentPage - 1) * pageSize);
      pagination = { page: currentPage, pageSize, total, totalPages };
    }
    const rawOrders = await ordersQuery.lean();
    const refunds = await getRefundedCentsByOrderIds(rawOrders.map(o => o._id));
    const orders = rawOrders.map((o) => {
      const progress = getWorkshopProgress(o);
      const totalCents = toCents(o.totalUSD);
      const returnRefundedCents = refunds.get(String(o._id)) || 0;
      const cancelRefundedCents =
        o.status === 'cancelled' && o.cancellation?.refundedAt
          ? toCents(o.cancellation.refundUSD)
          : 0;
      const orderRefundedCents = Math.min(totalCents, returnRefundedCents + cancelRefundedCents);
      const netCents = Math.max(0, totalCents - orderRefundedCents);
      const actualDurations = computeOrderActualDurations(o.timeline);
      return {
        ...o,
        actualCustomsHours: actualDurations.actualCustomsHours,
        actualTransitHours: actualDurations.actualTransitHours,
        refundedUSD: fromCents(orderRefundedCents),
        netUSD: fromCents(netCents),
        cancellationMode: cancellationMode(o),
        allowedNext: nextShipmentStatuses(o, progress.allReady, returnRefundedCents),
        workshopProgress: {
          readyCount: progress.readyCount,
          totalWorkshops: progress.totalWorkshops,
          allReady: progress.allReady
        }
      };
    });
    res.json({ orders, ...(pagination && { pagination }) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Read inside the same lock as cancellation and checkout recovery. The conditional
// write also rejects a stale snapshot if another process changed the status.
function withShipmentOrder(req, res, transition) {
  const id = req.params.id.toLowerCase();
  return withOrderLifecycleLock(id, async () => {
    const current = await Order.findById(id).lean();
    if (!current) return res.status(404).json({ message: 'Order not found' });
    const gate = getTestGateName(req);
    if (gate) await waitOnTestGate(gate);
    return transition(current);
  });
}

function writeShipmentTransition(current, changes, location, note) {
  return Order.findOneAndUpdate(
    { _id: current._id, status: current.status, cancelledAt: null, 'cancellation.state':{$ne:'requested'} },
    {
      $set: changes,
      $push: { timeline: { status: changes.status, location, note, timestamp: new Date() } }
    },
    { new: true, runValidators: true }
  );
}

// Update shipment / customs clearance pipeline
router.patch('/:id/status', requireAuth, requireRoles('operator'), async (req, res) => {
  try {
    const { status, location, note, customsHours, transitHours } = req.body;
    if (status === 'cancelled') return await cancelOrder(req, res);
    if (!ALLOWED_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ message: `Invalid order status: ${status}` });
    }

    await withShipmentOrder(req, res, async (current) => {
      const previousStatus = current.status;
      if (['cancelled', 'delivered', 'lost'].includes(previousStatus) || current.cancelledAt) {
        return res.status(400).json({
          error: 'INVALID_STATUS_TRANSITION',
          message: `Không thể cập nhật trạng thái cho đơn hàng đã ở trạng thái cuối "${previousStatus}".`
        });
      }

      const progress = getWorkshopProgress(current);
      if (
        ['paid', 'processing'].includes(previousStatus) &&
        progress.totalWorkshops >= 1 &&
        POST_PACKED_STATUSES.includes(status) &&
        !progress.allReady
      ) {
        return res.status(400).json({
          error: 'WORKSHOPS_NOT_ALL_READY',
          message: `Đơn có ${progress.totalWorkshops} xưởng nhưng mới xác nhận ${progress.readyCount}/${progress.totalWorkshops}. Chưa thể chuyển sang "${status}" khi còn thiếu xưởng bàn giao.`
        });
      }

      const refunded = await refundedCents(current._id);
      if (!nextShipmentStatuses(current, progress.allReady, refunded).includes(status) ||
          (req.body.expectedStatus && req.body.expectedStatus !== previousStatus)) {
        return res.status(400).json({ error: 'INVALID_STATUS_TRANSITION', message: 'Không thể chuyển tới mốc này. Kiểm tra bàn giao, chứng từ và trạng thái mới nhất.' });
      }
      if (status === 'delivered' && await ReturnRequest.exists({ orderId: current._id, status: { $in: ['pending', 'approved'] } })) {
        return res.status(409).json({
          error: 'ACTIVE_RETURN_EXISTS',
          message: 'Không thể xác nhận đã giao khi đơn hàng còn khiếu nại/đổi trả chưa giải quyết.'
        });
      }
      if (status === 'lost' && !note?.trim()) return res.status(400).json({ message: 'Cần ghi lý do thất lạc.' });
      const changes = { status, ...(status === 'delivered' ? { deliveredAt: new Date() } : {}) };
      if (typeof req.body.trackingNumber === 'string' && req.body.trackingNumber.trim()) {
        changes.trackingNumber = req.body.trackingNumber.trim().slice(0, 80);
      }
      if (customsHours !== undefined && customsHours !== '') {
        const ch = Number(customsHours);
        if (!Number.isFinite(ch) || ch < 0) return res.status(400).json({ message: 'Số giờ thông quan không hợp lệ.' });
        changes.customsHours = ch;
        changes.customsHoursConfirmed = true;
      }
      if (transitHours !== undefined && transitHours !== '') {
        const th = Number(transitHours);
        if (!Number.isFinite(th) || th < 0) return res.status(400).json({ message: 'Số giờ vận chuyển không hợp lệ.' });
        changes.transitHours = th;
        changes.transitHoursConfirmed = true;
      }

      const order = await writeShipmentTransition(
        current, changes, location || 'VietBridge Export Hub / Customs',
        note || `Status updated to ${changes.status} by ${req.user.name}`
      );
      if (!order) {
        return res.status(400).json({
          error: 'INVALID_STATUS_TRANSITION',
          message: 'Trạng thái đơn hàng vừa thay đổi. Vui lòng tải lại đơn hàng.'
        });
      }

      await recordAudit({
        action: 'ORDER_STATUS_UPDATED',
        severity: 'info',
        actor: req.user, ip: req.ip, country: order.destinationCountry, resource: order.orderNumber,
        details: { previousStatus, status, customsHours: order.customsHours, transitHours: order.transitHours }
      });
      const buyer = await User.findById(order.userId).select('preferredLang').lean();
      const buyerLang = buyer?.preferredLang === 'en' ? 'en' : 'vi';
      const sellerIds = [...new Set(order.items.map((it) => String(it.sellerId)))];
      await Promise.allSettled([
        createNotification({
          userId: order.userId,
          type: 'order',
          title: 'Cập nhật đơn ' + order.orderNumber + ': ' + order.status,
          message: note || 'Cập nhật hành trình tại ' + (location || 'VietBridge Hub'),
          link: `/${buyerLang}/orders?order=${order.orderNumber}`
        }),
        ...(status === 'delivered' || status === 'lost'
          ? sellerIds.map((sid) => createNotification({
              userId: sid,
              type: 'order',
              title: status === 'delivered' ? `Đã giao hàng · ${order.orderNumber}` : `Kiện hàng thất lạc · ${order.orderNumber}`,
              message: status === 'delivered'
                ? 'Khách đã nhận hàng. Doanh thu xưởng đã chuyển sang quyết toán.'
                : 'Vận hành đã đánh dấu kiện hàng thất lạc.',
              link: status === 'delivered' ? '/seller/finance' : '/seller/orders'
            }))
          : [])
      ]);
      res.json({ order });
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Only an outstanding delivery in transit can be confirmed by the buyer.
router.post('/:id/confirm-delivery', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    await withShipmentOrder(req, res, async (current) => {
      if (String(current.userId) !== String(req.user._id)) {
        return res.status(403).json({ message: 'Not authorized to confirm delivery for this order.' });
      }
      if (current.status !== 'in_transit' || current.cancelledAt || await refundedCents(current._id) >= toCents(current.totalUSD)) {
        return res.status(400).json({
          error: 'INVALID_DELIVERY_STATE',
          message: `Cannot confirm delivery when order status is "${current.status}".`
        });
      }
      if (await ReturnRequest.exists({ orderId: current._id, status: { $in: ['pending', 'approved'] } })) {
        return res.status(409).json({
          error: 'ACTIVE_RETURN_EXISTS',
          message: 'Cannot confirm delivery while an open return or shipment claim exists.'
        });
      }

      const order = await writeShipmentTransition(
        current, { status: 'delivered', deliveredAt: new Date() }, current.shippingAddress?.city || current.destinationCountry,
        'Buyer confirmed parcel delivery'
      );
      if (!order) {
        return res.status(400).json({
          error: 'INVALID_DELIVERY_STATE',
          message: 'Order status changed. Please reload the order.'
        });
      }
      await recordAudit({
        action: 'ORDER_DELIVERY_CONFIRMED',
        severity: 'info',
        actor: req.user,
        ip: req.ip,
        country: order.destinationCountry,
        resource: order.orderNumber,
        details: { transitHours: order.transitHours }
      });
      const sellerIds = [...new Set(order.items.map((it) => String(it.sellerId)))];
      await Promise.allSettled(
        sellerIds.map((sid) => createNotification({
          userId: sid,
          type: 'order',
          title: `Đã giao hàng · ${order.orderNumber}`,
          message: 'Khách đã xác nhận nhận hàng. Doanh thu xưởng đã chuyển sang quyết toán.',
          link: '/seller/finance'
        }))
      );
      res.json({ order });
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

async function cancelOrder(req, res) {
  return withShipmentOrder(req, res, async current => {
    if (String(current.userId) !== String(req.user._id) && req.user.role !== 'operator') {
      return res.status(403).json({ message: 'Not authorized to cancel this order.' });
    }
    const body = req.body || {};
    if (body.expectedStatus && body.expectedStatus !== current.status) {
      return res.status(409).json({message:'Trạng thái đã thay đổi. Vui lòng tải lại đơn.'});
    }
    let order;
    try {
      order = await cancellationTransition(current, req.user, body);
    } catch (err) {
      return res.status(err.statusCode || 400).json({
        error: err.code || 'INVALID_CANCELLATION_STATE',
        message: err.message
      });
    }
    if (!order) return res.status(409).json({message:'Order changed. Reload before proceeding.'});
    const cancelled = order.status === 'cancelled';
    await recordAudit({
      action: cancelled ? 'ORDER_CANCELLED' : 'ORDER_CANCEL_REQUEST_' + order.cancellation.state.toUpperCase(),
      severity: 'info', actor: req.user, ip: req.ip, country: order.destinationCountry, resource: order.orderNumber,
      details: { previousStatus:current.status, reason:order.cancellation.reason, refundUSD:order.cancellation.refundUSD }
    });
    if (cancelled) {
      await auditIfAbnormalCancellation(order, req.user, req.ip);
      try {
        order = await finishCancellation(order, getTestFailStage(req));
      } catch (err) {
        console.error('[Cancellation] Recovery pending:', err.message);
        return res.status(202).json({order, stockRestored:false, recoveryPending:true});
      }
    } else {
      try {
        order = await deliverCancellationNotice(order, getTestFailStage(req));
      } catch (err) {
        console.error('[Cancellation] Notice recovery pending:', err.message);
        return res.status(202).json({ order, stockRestored: false, recoveryPending: true });
      }
    }
    res.json({order, stockRestored:cancelled});
  });
}

router.post('/:id/cancel', requireAuth, requireRoles('customer', 'operator'), async (req,res) => {
  try { await cancelOrder(req,res); }
  catch (err) { res.status(400).json({message:err.message}); }
});

export default router;
