import express from 'express';
import Order from '../models/Order.js';
import CustomsDocument from '../models/CustomsDocument.js';
import {
  createSignedCustomsDocument,
  verifyCustomsDocument,
  generateCustomsPdfBuffer
} from '../services/documentService.js';
import { recordAudit } from '../services/auditService.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.js';

const router = express.Router();

function canReadOrder(user, order) {
  return user.role === 'admin' || user.role === 'operator' ||
    (user.role === 'customer' && String(order.userId) === String(user._id));
}

const documentRoles = requireRoles('customer', 'operator', 'admin');

// Public list of recent signed certificate numbers from DB (for verification quick-fill)
router.get('/samples', async (req, res) => {
  try {
    const docs = await CustomsDocument.find({})
      .sort({ signedAt: -1, createdAt: -1 })
      .limit(3)
      .select('docNumber')
      .lean();
    res.json({ docNumbers: docs.map((d) => d.docNumber) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get or lazily sign customs document for an order
router.get('/order/:orderId', requireAuth, documentRoles, async (req, res) => {
  try {
    const order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ message: 'Order not found' });
    if (!canReadOrder(req.user, order)) return res.status(403).json({ message: 'Access denied to this order document.' });

    let doc = await CustomsDocument.findOne({ orderId: order._id });
    if (!doc) {
      doc = await createSignedCustomsDocument(order);
      order.documentId = doc._id;
      order.documentNumber = doc.docNumber;
      await order.save();
    }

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

    if (!doc) {
      // Allow lookup by orderNumber suffix if an older seeded order hasn't been lazily signed yet
      doc = await createSignedCustomsDocument(order);
      order.documentId = doc._id;
      order.documentNumber = doc.docNumber;
      await order.save();
    }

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
        existing = await createSignedCustomsDocument(order);
        order.documentId = existing._id;
        order.documentNumber = existing.docNumber;
        await order.save();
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

    const order = req.user && req.user.role !== 'seller'
      ? await Order.findById(result.doc.orderId).select('userId')
      : null;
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
      canDownload: Boolean(order && canReadOrder(req.user, order))
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
