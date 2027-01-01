import express from 'express';
import mongoose from 'mongoose';
import { withOrderLifecycleLock } from '../services/orderLifecycle.js';
import Order from '../models/Order.js';
import CustomsDocument from '../models/CustomsDocument.js';
import {
  createSignedCustomsDocument,
  verifyCustomsDocument,
  generateCustomsPdfBuffer
} from '../services/documentService.js';
import { recordAudit } from '../services/auditService.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.js';
import { getRefundedCentsByOrderIds, toCents, fromCents } from '../services/settlementService.js';

const router = express.Router();

// Legacy seed orders have no post-checkout job. Do not bypass a failed job or issue after cancellation.
async function issueLegacyDocument(id) {
  return withOrderLifecycleLock(id, async () => {
    const order = await Order.findById(id);
    if (!order || order.status === 'cancelled' || order.cancelledAt ||
        ['pending','failed'].includes(order.postCheckout?.documentStatus)) return null;
    const doc = await createSignedCustomsDocument(order);
    order.documentId = doc._id;
    order.documentNumber = doc.docNumber;
    await order.save();
    return doc;
  });
}

function canReadOrder(user, order) {
  return user.role === 'admin' || user.role === 'operator' ||
    (user.role === 'customer' && String(order.userId) === String(user._id));
}

const documentRoles = requireRoles('customer', 'operator', 'admin');

// Public list of recent signed certificate numbers from active (non-cancelled, non-lost) orders
router.get('/samples', async (req, res) => {
  try {
    const docs = await CustomsDocument.find({})
      .sort({ signedAt: -1, createdAt: -1 })
      .limit(20)
      .select('docNumber orderId')
      .lean();
    const orderIds = docs.map((d) => d.orderId).filter(Boolean);
    const activeOrders = orderIds.length
      ? await Order.find({ _id: { $in: orderIds }, status: { $nin: ['cancelled', 'lost'] } }).select('_id').lean()
      : [];
    const activeSet = new Set(activeOrders.map((o) => String(o._id)));
    const valid = docs.filter((d) => activeSet.has(String(d.orderId))).slice(0, 3);
    res.json({ docNumbers: valid.map((d) => d.docNumber) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get or lazily sign customs document for an order
router.get('/order/:orderId', requireAuth, documentRoles, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
      return res.status(404).json({ message: 'Order not found' });
    }
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!canReadOrder(req.user, order)) return res.status(403).json({ message: 'Access denied to this order document.' });

    if (order.status === 'cancelled') return res.status(410).json({message:'Order cancelled.'});
    const doc = await CustomsDocument.findOne({orderId:order._id}) || await issueLegacyDocument(order._id);
    if (!doc) return res.status(409).json({message:'Customs documents unavailable.'});

    res.json({ document: doc });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Download genuine 2-page PDF Commercial Invoice + Packing List (with QR Code + Code128 Barcode + RSA Seal)
router.get('/:docNumber/pdf', requireAuth, documentRoles, async (req, res) => {
  try {
    const docNumber = String(req.params.docNumber).toUpperCase();
    let doc = await CustomsDocument.findOne({ docNumber });
    const order = doc
      ? await Order.findById(doc.orderId)
      : await Order.findOne({ orderNumber: docNumber.replace(/^INV-/, 'VB-') });
    if (!order) return res.status(404).json({ message: 'Customs document not found' });
    if (!canReadOrder(req.user, order)) return res.status(403).json({ message: 'Access denied to this order document.' });

    if (order.status === 'cancelled') return res.status(410).json({message:'Order cancelled.'});
    if (!doc) doc = await issueLegacyDocument(order._id);
    if (!doc) return res.status(409).json({message:'Customs documents unavailable.'});

    const clientBase = process.env.CLIENT_URL || 'http://localhost:5173';
    const pdfBuffer = await generateCustomsPdfBuffer(doc, clientBase);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${doc.docNumber}-Invoice-PackingList.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Public verification portal API (verifies SHA-256 hash & RSA-2048 signature)
router.get('/verify/:docNumber', optionalAuth, async (req, res) => {
  try {
    const docNumber = String(req.params.docNumber).toUpperCase().trim();
    const simulateTamper = req.query.simulateTamper === 'true';

    // Lazily sign if referencing an existing seeded order
    let existing = await CustomsDocument.findOne({ docNumber });
    if (!existing) {
      const orderNum = docNumber.replace(/^INV-/, 'VB-');
      const order = await Order.findOne({ orderNumber: orderNum });
      if (order) {
        existing = await issueLegacyDocument(order._id);
        if (!existing) return res.status(409).json({message:'Order cancelled or document not issued.'});
      }
    }

    const result = await verifyCustomsDocument(docNumber, simulateTamper);
    if (!result) {
      return res.status(404).json({
        error: 'DOCUMENT_NOT_FOUND',
        message: `No customs certificate found for ${docNumber}`
      });
    }

    await recordAudit({
      action: simulateTamper ? 'DOCUMENT_TAMPER_SIMULATION' : 'DOCUMENT_VERIFIED',
      severity: simulateTamper ? 'warn' : 'info',
      ip: req.ip,
      country: result.doc.consignee?.country || 'VN',
      resource: docNumber,
      details: {
        valid: result.verification.valid,
        simulatedTamper: simulateTamper
      }
    });

    const order = await Order.findById(result.doc.orderId).select('userId status totalUSD').lean();
    const cancelled = order?.status === 'cancelled';
    const lost = order?.status === 'lost';
    let refundedCents = 0;
    if (order) {
      const refMap = await getRefundedCentsByOrderIds([order._id]);
      refundedCents = refMap.get(String(order._id)) || 0;
    }
    const fullyRefunded = Boolean(order && refundedCents >= toCents(order.totalUSD));
    res.set('Cache-Control', 'private, no-store').json({
      document: {
        docNumber: result.doc.docNumber,
        barcodeValue: result.doc.barcodeValue,
        orderNumber: result.doc.orderNumber,
        exporter: result.doc.exporter,
        signedAt: result.doc.signedAt,
        verifiedCount: result.doc.verifiedCount
      },
      verification: result.verification,
      cancelled,
      lost,
      orderStatus: order?.status || null,
      refundedUSD: fromCents(refundedCents),
      fullyRefunded,
      canDownload: Boolean(req.user && !cancelled && order && canReadOrder(req.user, order))
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
