import express from 'express';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Voucher from '../models/Voucher.js';
import EventLog from '../models/EventLog.js';
import CustomsDocument from '../models/CustomsDocument.js';
import AffiliatePartner from '../models/AffiliatePartner.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { calculateLandedCost } from '../services/landedCostService.js';
import {
  createPaymentSignature,
  verifyPaymentSignature,
  buildVietQrData
} from '../services/paymentService.js';
import {
  completeOrderPostActions,
  formatCustomsDocSummary,
  getTestFailStage
} from '../services/checkoutRecoveryService.js';
import { recordAudit } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import { getExchangeRates } from '../services/exchangeRateService.js';

const router = express.Router();
const ALLOWED_ORDER_STATUSES = [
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

async function restoreOrderInventoryAndVoucher(order) {
  await Promise.all(
    (order.items || []).map((item) =>
      Product.updateOne({ _id: item.productId }, { $inc: { stock: item.qty } })
    )
  );
  if (order.voucherCode) {
    await Voucher.updateOne(
      { code: order.voucherCode, usedCount: { $gt: 0 } },
      { $inc: { usedCount: -1 } }
    );
  }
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

function computeElapsedHours(timeline, fromStatuses, fallback) {
  const entry = [...(timeline || [])].reverse().find((step) => fromStatuses.includes(step.status));
  if (!entry?.timestamp) return fallback;
  const elapsed = (Date.now() - new Date(entry.timestamp).getTime()) / (1000 * 3600);
  if (!Number.isFinite(elapsed) || elapsed < 0) return fallback;
  return Number(Math.max(0.5, elapsed).toFixed(1));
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

    const orderRef = `VB-2026-${String(Math.floor(2000 + Math.random() * 7999))}`;
    const timestamp = Date.now();
    const hmacSignature = createPaymentSignature({
      orderRef,
      amountUSD: quote.pricing.totalUSD,
      currency: quote.pricing.currency,
      provider,
      timestamp
    });

    const fx = await getExchangeRates();
    const amountVND = quote.pricing.totalUSD * (fx.rates.VND || 25450);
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
  const needsRecovery =
    existingOrder.status !== 'cancelled' &&
    (existingOrder.postCheckout?.documentStatus === 'pending' ||
      existingOrder.postCheckout?.documentStatus === 'failed' ||
      existingOrder.postCheckout?.emailStatus === 'pending' ||
      existingOrder.postCheckout?.emailStatus === 'failed' ||
      (!existingOrder.documentId && existingOrder.postCheckout?.documentStatus !== 'ready'));

  if (needsRecovery) {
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
  const docStatus = existingOrder.postCheckout?.documentStatus || (doc ? 'ready' : 'pending');
  const emailStatus = existingOrder.postCheckout?.emailStatus || 'ready';

  return {
    order: existingOrder,
    customsDocument: docStatus === 'ready' ? formatCustomsDocSummary(doc) : null,
    postCheckoutStatus: {
      complete: docStatus === 'ready' && emailStatus === 'ready',
      documentStatus: docStatus,
      emailStatus,
      needsRetry: !(docStatus === 'ready' && emailStatus === 'ready'),
      lastError: existingOrder.postCheckout?.lastError || ''
    },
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

    // 3. Atomic stock deduction with compensating rollback on failure
    for (const item of quote.items) {
      const updated = await Product.updateOne(
        { _id: item.productId, stock: { $gte: item.qty } },
        { $inc: { stock: -item.qty } }
      );
      if (updated.modifiedCount === 0) {
        if (deductedItems.length > 0) {
          await Promise.all(
            deductedItems.map((d) => Product.updateOne({ _id: d.productId }, { $inc: { stock: d.qty } }))
          );
          deductedItems.length = 0;
        }
        return res.status(400).json({ error: 'INSUFFICIENT_STOCK', message: `Insufficient stock for ${item.nameEn}` });
      }
      deductedItems.push({ productId: item.productId, qty: item.qty });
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
        affiliateCommissionUSD = Number((quote.pricing.subtotalUSD * affiliatePartner.commissionRate).toFixed(2));
      }
    }

    // 4. Create Order (persists durable postCheckout status before running side effects)
    const order = await Order.create({
      orderNumber: ref,
      userId: req.user._id,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      buyerName: shippingAddress.fullName || req.user.name,
      buyerEmail: req.user.email,
      buyerTimezone: req.user.timezone || quote.country.timezone,
      shippingAddress: {
        fullName: shippingAddress.fullName || req.user.name,
        street: shippingAddress.street || req.user.shippingAddress?.street || '100 Main Ave',
        city: shippingAddress.city || req.user.shippingAddress?.city || quote.country.name.en,
        postalCode: shippingAddress.postalCode || req.user.shippingAddress?.postalCode || '10001',
        country: quote.country.code,
        phone: shippingAddress.phone || req.user.shippingAddress?.phone || '+1-555-0100'
      },
      items: quote.items,
      destinationCountry: quote.country.code,
      currency: quote.pricing.currency,
      exchangeRateAtOrder: quote.pricing.exchangeRate,
      incoterms,
      carrier: quote.selectedCarrier.code,
      carrierName: quote.selectedCarrier.name,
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
          note: `Payment verified via ${provider} (HMAC-SHA256 OK)`,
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
        deductedItems.map((d) => Product.updateOne({ _id: d.productId }, { $inc: { stock: d.qty } }))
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
    res.status(400).json({ message: err.message });
  }
});

// Retry / poll durable post-order actions (RSA document signing + confirmation email)
router.post('/:id/retry-post-actions', requireAuth, requireRoles('customer', 'operator', 'admin'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).lean();
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (req.user.role === 'customer' && String(order.userId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to access this order.' });
    }
    const result = await completeOrderPostActions(order._id, {
      actor: req.user,
      ip: req.ip,
      failStage: getTestFailStage(req)
    });
    return res.json(result);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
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

    const emailMatch = String(order.buyerEmail || '').trim().toLowerCase() === verifier;
    const postalMatch = String(order.shippingAddress?.postalCode || '').trim().toLowerCase() === verifier;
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
        incoterms: order.incoterms,
        createdAt: order.createdAt,
        customsHours: order.customsHours,
        transitHours: order.transitHours,
        itemsCount: (order.items || []).reduce((s, i) => s + (i.qty || 1), 0),
        documentNumber: order.documentNumber || `INV-${order.orderNumber.replace(/^VB-/, '')}`,
        timeline: order.timeline || []
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Customer's own orders
router.get('/mine', requireAuth, requireRoles('customer'), async (req, res) => {
  const orders = await Order.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
  res.json({ orders });
});

// Seller's own workshop orders (strictly scoped to items belonging to this seller)
router.get('/seller', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const orders = await Order.find({ 'items.sellerId': req.user._id }).sort({ createdAt: -1 }).limit(100).lean();
    const mySellerId = String(req.user._id);

    const scoped = orders.map((o) => {
      const sellerItems = o.items.filter((i) => String(i.sellerId) === mySellerId);
      const sellerRevenueUSD = Number(
        sellerItems.reduce((sum, i) => sum + Number(i.lineTotalUSD || 0), 0).toFixed(2)
      );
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
        sellerRevenueUSD,
        sellerReady,
        readyWorkshopsCount: progress.readyCount,
        totalWorkshopsCount: progress.totalWorkshops
      };
    });

    const countrySummary = {};
    let totalSellerRevenueUSD = 0;
    for (const s of scoped) {
      if (s.status === 'cancelled') continue;
      totalSellerRevenueUSD += s.sellerRevenueUSD;
      countrySummary[s.destinationCountry] =
        (countrySummary[s.destinationCountry] || 0) + s.sellerRevenueUSD;
    }

    res.json({
      orders: scoped,
      summary: {
        totalOrders: scoped.length,
        totalSellerRevenueUSD: Number(totalSellerRevenueUSD.toFixed(2)),
        byCountry: Object.entries(countrySummary).map(([country, revenueUSD]) => ({
          country,
          revenueUSD: Number(revenueUSD.toFixed(2))
        }))
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller marks workshop order as packed & Ready to Ship (per-workshop atomic handover)
router.patch('/:id/seller-ready', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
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

      if (order.status === 'cancelled') {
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

      await createNotification({
        userId: updated.userId,
        type: 'order',
        title: allReady
          ? `Đơn ${updated.orderNumber} đã đóng gói xong`
          : `Đơn ${updated.orderNumber}: ${finalProgress.readyCount}/${finalProgress.totalWorkshops} xưởng đã đóng gói`,
        message: allReady
          ? `${workshopName} đã hoàn tất đóng gói và sẵn sàng bàn giao hãng vận chuyển.`
          : `${workshopName} đã bàn giao phần hàng của xưởng (${finalProgress.readyCount}/${finalProgress.totalWorkshops} xưởng hoàn tất).`,
        link: `/vi/orders?order=${updated.orderNumber}`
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
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Operations & Admin global orders queue
router.get('/', requireAuth, requireRoles('operator', 'admin'), async (req, res) => {
  try {
    const { status, country, search, queue, limit = 60 } = req.query;
    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (!filter.status && queue === 'customs') filter.status = { $in: ['customs_clearance', 'cleared'] };
    if (country && country !== 'all') filter.destinationCountry = country;
    if (search) {
      const rx = new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ orderNumber: rx }, { buyerName: rx }, { buyerEmail: rx }];
    }
    const rawOrders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(200, Number(limit) || 60))
      .lean();
    const orders = rawOrders.map((o) => {
      const progress = getWorkshopProgress(o);
      return {
        ...o,
        workshopProgress: {
          readyCount: progress.readyCount,
          totalWorkshops: progress.totalWorkshops,
          allReady: progress.allReady
        }
      };
    });
    res.json({ orders });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update shipment / customs clearance pipeline
router.patch('/:id/status', requireAuth, requireRoles('operator'), async (req, res) => {
  try {
    const { status, location, note, customsHours, transitHours } = req.body;
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    if (status && !ALLOWED_ORDER_STATUSES.includes(status)) {
      return res.status(400).json({ message: `Invalid order status: ${status}` });
    }

    const previousStatus = order.status;
    if (['cancelled', 'delivered'].includes(previousStatus)) {
      return res.status(400).json({
        error: 'INVALID_STATUS_TRANSITION',
        message: `Không thể cập nhật trạng thái cho đơn hàng đã ở trạng thái cuối "${previousStatus}".`
      });
    }

    const progress = getWorkshopProgress(order);
    if (
      status &&
      ['paid', 'processing'].includes(previousStatus) &&
      progress.totalWorkshops > 1 &&
      POST_PACKED_STATUSES.includes(status) &&
      !progress.allReady
    ) {
      return res.status(400).json({
        error: 'WORKSHOPS_NOT_ALL_READY',
        message: `Đơn có ${progress.totalWorkshops} xưởng nhưng mới xác nhận ${progress.readyCount}/${progress.totalWorkshops}. Chưa thể chuyển sang "${status}" khi còn thiếu xưởng bàn giao.`
      });
    }

    if (status === 'cancelled') {
      const claimed = await Order.findOneAndUpdate(
        { _id: order._id, status: { $nin: ['cancelled', 'delivered'] } },
        {
          $set: { status: 'cancelled', cancelledAt: new Date() },
          $push: {
            timeline: {
              status: 'cancelled',
              location: location || 'VietBridge Export Hub / Customs',
              note: note || `Status updated to cancelled by ${req.user.name}`,
              timestamp: new Date()
            }
          }
        },
        { new: true }
      );
      if (!claimed) {
        return res.status(400).json({
          error: 'INVALID_STATUS_TRANSITION',
          message: 'Đơn hàng đã ở trạng thái cuối và không thể hủy.'
        });
      }
      await restoreOrderInventoryAndVoucher(claimed);
      await auditIfAbnormalCancellation(claimed, req.user, req.ip);
      await recordAudit({
        action: 'ORDER_CANCELLED',
        severity: 'warn',
        actor: req.user,
        ip: req.ip,
        country: claimed.destinationCountry,
        resource: claimed.orderNumber,
        details: { previousStatus, status: 'cancelled' }
      });
      await createNotification({
        userId: claimed.userId,
        type: 'order',
        title: `Đơn ${claimed.orderNumber} đã hủy`,
        message: note || `Đơn hàng đã được hủy bởi vận hành (${req.user.name}).`,
        link: `/vi/orders?order=${claimed.orderNumber}`
      });
      return res.json({ order: claimed });
    }

    if (status) order.status = status;

    if (customsHours !== undefined && customsHours !== '') {
      order.customsHours = Math.max(0, Number(customsHours));
    } else if (status === 'cleared') {
      order.customsHours = computeElapsedHours(order.timeline, ['customs_clearance'], order.customsHours);
    }

    if (transitHours !== undefined && transitHours !== '') {
      order.transitHours = Math.max(0, Number(transitHours));
    } else if (status === 'delivered') {
      order.transitHours = computeElapsedHours(order.timeline, ['in_transit'], order.transitHours);
    }

    order.timeline.push({
      status: status || order.status,
      location: location || 'VietBridge Export Hub / Customs',
      note: note || `Status updated to ${status || order.status} by ${req.user.name}`,
      timestamp: new Date()
    });
    await order.save();

    await recordAudit({
      action: 'ORDER_STATUS_UPDATED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: order.destinationCountry,
      resource: order.orderNumber,
      details: { previousStatus, status: order.status, customsHours: order.customsHours, transitHours: order.transitHours }
    });

    await createNotification({
      userId: order.userId,
      type: 'order',
      title: `Cập nhật đơn ${order.orderNumber}: ${order.status}`,
      message: note || `Đơn hàng đã chuyển sang trạng thái "${order.status}" tại ${location || 'VietBridge Hub'}.`,
      link: `/vi/orders?order=${order.orderNumber}`
    });

    res.json({ order });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer confirms parcel delivery when shipment is cleared/in_transit
router.post('/:id/confirm-delivery', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (String(order.userId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to confirm delivery for this order.' });
    }
    if (!['in_transit', 'cleared'].includes(order.status)) {
      return res.status(400).json({
        error: 'INVALID_DELIVERY_STATE',
        message: `Cannot confirm delivery when order status is "${order.status}".`
      });
    }

    order.status = 'delivered';
    order.transitHours = computeElapsedHours(
      order.timeline,
      ['cleared', 'in_transit', 'packed', 'paid'],
      order.transitHours
    );
    order.timeline.push({
      status: 'delivered',
      location: order.shippingAddress?.city || order.destinationCountry,
      note: 'Buyer confirmed parcel delivery',
      timestamp: new Date()
    });
    await order.save();

    await recordAudit({
      action: 'ORDER_DELIVERY_CONFIRMED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: order.destinationCountry,
      resource: order.orderNumber,
      details: { transitHours: order.transitHours }
    });

    res.json({ order });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Cancel order (atomic guard prevents double stock/voucher restore on concurrent Buyer/Ops cancel)
router.post('/:id/cancel', requireAuth, requireRoles('customer', 'operator'), async (req, res) => {
  try {
    const existing = await Order.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ message: 'Order not found' });

    const isOwner = String(existing.userId) === String(req.user._id);
    if (!isOwner && req.user.role !== 'operator') {
      return res.status(403).json({ message: 'Not authorized to cancel this order.' });
    }

    if (existing.status === 'cancelled' || existing.status === 'delivered') {
      return res.status(400).json({
        error: 'INVALID_CANCELLATION_STATE',
        message: `Cannot cancel order with status "${existing.status}".`
      });
    }

    const order = await Order.findOneAndUpdate(
      { _id: existing._id, status: { $nin: ['cancelled', 'delivered'] } },
      {
        $set: { status: 'cancelled', cancelledAt: new Date() },
        $push: {
          timeline: {
            status: 'cancelled',
            location: req.user.role === 'operator' ? 'VietBridge Operations' : 'Customer Portal',
            note: req.body.reason?.trim() || 'Cancelled by user request',
            timestamp: new Date()
          }
        }
      },
      { new: true }
    );

    if (!order) {
      return res.status(400).json({
        error: 'INVALID_CANCELLATION_STATE',
        message: 'Order is already cancelled or delivered.'
      });
    }

    await restoreOrderInventoryAndVoucher(order);
    await auditIfAbnormalCancellation(order, req.user, req.ip);

    await recordAudit({
      action: 'ORDER_CANCELLED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: order.destinationCountry,
      resource: order.orderNumber,
      details: { reason: req.body.reason || 'Cancelled by user request', stockRestored: true }
    });

    res.json({ order, stockRestored: true });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
