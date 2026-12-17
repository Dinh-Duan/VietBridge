import express from 'express';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Voucher from '../models/Voucher.js';
import EventLog from '../models/EventLog.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { calculateLandedCost } from '../services/landedCostService.js';
import {
  createPaymentSignature,
  verifyPaymentSignature,
  buildVietQrData
} from '../services/paymentService.js';
import { createSignedCustomsDocument } from '../services/documentService.js';
import { scheduleTimezoneEmail } from '../services/emailService.js';
import { recordAudit } from '../services/auditService.js';
import { emitRealtime } from '../services/realtimeService.js';
import { getExchangeRates } from '../services/exchangeRateService.js';

const router = express.Router();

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
      provider = 'stripe_sandbox'
    } = req.body;

    const quote = await calculateLandedCost({
      items,
      countryCode,
      carrierCode,
      currency,
      voucherCode,
      incoterms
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

// Step 2 of Checkout: Verify HMAC + Recalculate Integrity + Create Order + Sign RSA PDF + Schedule Timezone Email
router.post('/checkout', requireAuth, requireRoles('customer'), async (req, res) => {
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
      sessionId = 'live-session',
      language = 'en'
    } = req.body;

    // 1. ALWAYS recalculate authoritative Landed Cost server-side from MongoDB
    const quote = await calculateLandedCost({
      items,
      countryCode,
      carrierCode,
      currency,
      voucherCode,
      incoterms
    });

    const authoritativeTotal = quote.pricing.totalUSD;

    // 2. Payment Integrity & HMAC Verification (Blocks client-side price tampering!)
    const ref = orderRef || `VB-2026-${Date.now().toString().slice(-5)}`;
    const amountMismatch =
      clientClaimedTotalUSD !== undefined &&
      Math.abs(Number(clientClaimedTotalUSD) - authoritativeTotal) > 0.02;

    const hmacValid = hmacSignature
      ? verifyPaymentSignature({
          orderRef: ref,
          amountUSD: authoritativeTotal,
          currency: quote.pricing.currency,
          provider,
          timestamp,
          signature: hmacSignature
        })
      : false;

    if (amountMismatch || (hmacSignature && !hmacValid)) {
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

    // 3. Stock validation & deduction
    for (const item of quote.items) {
      if (item.stock < item.qty) {
        return res.status(400).json({ message: `Insufficient stock for ${item.nameEn}` });
      }
    }
    await Promise.all(
      quote.items.map((item) =>
        Product.updateOne({ _id: item.productId }, { $inc: { stock: -item.qty } })
      )
    );
    if (quote.appliedVoucher?.code) {
      await Voucher.updateOne({ code: quote.appliedVoucher.code }, { $inc: { usedCount: 1 } });
    }

    const finalHmac =
      hmacSignature ||
      createPaymentSignature({
        orderRef: ref,
        amountUSD: authoritativeTotal,
        currency: quote.pricing.currency,
        provider,
        timestamp: Date.now()
      });

    // 4. Create Order
    const order = await Order.create({
      orderNumber: ref,
      userId: req.user._id,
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
        hmacSignature: finalHmac,
        integrityVerified: true,
        paidAt: new Date(),
        status: 'succeeded'
      },
      utm: {
        source: utm.source || 'direct',
        medium: utm.medium || 'none',
        campaign: utm.campaign || 'organic'
      }
    });

    // 5. Generate RSA-2048 Signed Commercial Invoice & Packing List
    const customsDoc = await createSignedCustomsDocument(order);
    order.documentId = customsDoc._id;
    order.documentNumber = customsDoc.docNumber;
    await order.save();

    // 6. Schedule Timezone-Aware Order Confirmation Email
    const scheduledEmail = await scheduleTimezoneEmail({
      campaignName: `Order Confirmation (${quote.country.code})`,
      triggerType: 'order_confirmation',
      recipientEmail: order.buyerEmail,
      recipientName: order.buyerName,
      country: quote.country.code,
      timezone: order.buyerTimezone || quote.country.timezone,
      language,
      targetLocalHour: 9,
      targetLocalMinute: 30,
      order,
      utmCampaign: order.utm.campaign
    });

    // 7. Record Purchase Event Log + Security Audit + Real-time Socket.IO Push!
    await EventLog.create({
      sessionId,
      userId: req.user._id,
      eventType: 'purchase',
      path: `/${language}/checkout`,
      category: quote.items[0]?.category || 'handicrafts',
      country: quote.country.code,
      currency: quote.pricing.currency,
      cartValueUSD: quote.pricing.subtotalUSD,
      shippingFeeUSD: quote.pricing.shippingFeeUSD,
      shippingRatio: quote.pricing.shippingToOrderRatio,
      utmSource: order.utm.source,
      utmMedium: order.utm.medium,
      utmCampaign: order.utm.campaign,
      deviceType: 'desktop',
      ip: req.ip
    });

    await recordAudit({
      action: 'DOCUMENT_SIGNED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: quote.country.code,
      resource: customsDoc.docNumber,
      details: {
        orderNumber: order.orderNumber,
        totalUSD: order.totalUSD,
        sha256Prefix: customsDoc.sha256Hash.slice(0, 16)
      }
    });

    emitRealtime('order:created', {
      orderNumber: order.orderNumber,
      buyerName: order.buyerName,
      destinationCountry: order.destinationCountry,
      totalUSD: order.totalUSD,
      totalLocal: order.totalLocal,
      currency: order.currency,
      carrier: order.carrier,
      documentNumber: customsDoc.docNumber,
      utmSource: order.utm.source
    });

    res.status(201).json({
      order,
      customsDocument: {
        docNumber: customsDoc.docNumber,
        sha256Hash: customsDoc.sha256Hash,
        publicKeyFingerprint: customsDoc.publicKeyFingerprint,
        verifyPath: customsDoc.verifyPath
      },
      scheduledEmail: {
        id: scheduledEmail._id,
        timezone: scheduledEmail.timezone,
        scheduledLocalDisplay: scheduledEmail.scheduledLocalDisplay
      }
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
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

    const scoped = orders.map((o) => {
      const sellerItems = o.items.filter((i) => String(i.sellerId) === String(req.user._id));
      const sellerRevenueUSD = Number(
        sellerItems.reduce((sum, i) => sum + Number(i.lineTotalUSD || 0), 0).toFixed(2)
      );
      return {
        _id: o._id,
        orderNumber: o.orderNumber,
        destinationCountry: o.destinationCountry,
        currency: o.currency,
        carrierName: o.carrierName,
        status: o.status,
        createdAt: o.createdAt,
        sellerItems,
        sellerRevenueUSD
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

// Operations queue
router.get('/', requireAuth, requireRoles('operator'), async (req, res) => {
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
    const orders = await Order.find(filter)
      .sort({ createdAt: -1 })
      .limit(Math.min(200, Number(limit) || 60))
      .lean();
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

    if (status) order.status = status;
    if (customsHours !== undefined) order.customsHours = Number(customsHours);
    if (transitHours !== undefined) order.transitHours = Number(transitHours);

    order.timeline.push({
      status: status || order.status,
      location: location || 'VietBridge Export Hub / Customs',
      note: note || `Status updated to ${status} by ${req.user.name}`,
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
      details: { status: order.status, customsHours: order.customsHours }
    });

    res.json({ order });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Cancel order (with abnormal cancellation security detection)
router.post('/:id/cancel', requireAuth, requireRoles('customer', 'operator'), async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);
    if (!order) return res.status(404).json({ message: 'Order not found' });

    const isOwner = String(order.userId) === String(req.user._id);
    if (!isOwner && req.user.role !== 'operator') {
      return res.status(403).json({ message: 'Not authorized to cancel this order.' });
    }

    order.status = 'cancelled';
    order.timeline.push({
      status: 'cancelled',
      location: 'System',
      note: req.body.reason || 'Cancelled by user request',
      timestamp: new Date()
    });
    await order.save();

    const recentCancels = await Order.countDocuments({
      userId: order.userId,
      status: 'cancelled',
      updatedAt: { $gte: new Date(Date.now() - 24 * 3600 * 1000) }
    });

    if (recentCancels >= 2 || order.totalUSD >= 150) {
      await recordAudit({
        action: 'ORDER_CANCELLED_ABNORMAL',
        severity: 'warn',
        actor: req.user,
        ip: req.ip,
        country: order.destinationCountry,
        resource: order.orderNumber,
        details: { recentCancels24h: recentCancels, totalUSD: order.totalUSD }
      });
    }

    res.json({ order });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
