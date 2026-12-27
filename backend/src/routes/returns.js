import express from 'express';
import mongoose from 'mongoose';
import ReturnRequest from '../models/ReturnRequest.js';
import Order from '../models/Order.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';

const router = express.Router();
const ALLOWED_REASONS = ['damaged_in_transit', 'wrong_item', 'not_as_described', 'missing_parts', 'customs_issue'];
const ELIGIBLE_ORDER_STATUSES = ['delivered', 'in_transit', 'cleared'];

function sanitizeEvidenceImages(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((u) => String(u || '').trim())
    .filter((u) => u.startsWith('/uploads/') || u.startsWith('https://') || u.startsWith('http://'))
    .slice(0, 4);
}

// Buyer opens a return / refund request
router.post('/', requireAuth, async (req, res) => {
  try {
    const { orderId, reason, description, requestedRefundUSD, evidenceImages } = req.body;
    if (!mongoose.isValidObjectId(orderId)) {
      return res.status(400).json({ message: 'Valid orderId is required.' });
    }
    if (!ALLOWED_REASONS.includes(reason)) {
      return res.status(400).json({ message: 'Invalid return reason.' });
    }
    const cleanDesc = String(description || '').trim();
    if (cleanDesc.length < 5) {
      return res.status(400).json({ message: 'Please describe the issue (at least 5 characters).' });
    }

    const order = await Order.findById(orderId);
    if (!order) return res.status(404).json({ message: 'Order not found.' });
    if (String(order.userId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to request a return for this order.' });
    }
    if (!ELIGIBLE_ORDER_STATUSES.includes(order.status)) {
      return res.status(400).json({
        message: `Returns are only eligible for orders in status: ${ELIGIBLE_ORDER_STATUSES.join(', ')}.`
      });
    }

    const existingOpen = await ReturnRequest.findOne({
      orderId: order._id,
      status: { $in: ['pending', 'approved'] }
    });
    if (existingOpen) {
      return res.status(409).json({ message: 'An active return request already exists for this order.' });
    }

    const refundAmount = Math.min(
      order.totalUSD,
      Math.max(0.01, Number(requestedRefundUSD || order.totalUSD))
    );

    const claim = await ReturnRequest.create({
      orderId: order._id,
      orderNumber: order.orderNumber,
      userId: req.user._id,
      reason,
      description: cleanDesc.slice(0, 1500),
      evidenceImages: sanitizeEvidenceImages(evidenceImages),
      requestedRefundUSD: Number(refundAmount.toFixed(2))
    });

    await recordAudit({
      action: 'RETURN_REQUEST_OPENED',
      severity: 'warn',
      actor: req.user,
      ip: req.ip,
      country: order.destinationCountry,
      resource: order.orderNumber,
      details: { reason, requestedRefundUSD: claim.requestedRefundUSD }
    });

    res.status(201).json({ returnRequest: claim });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer's own return requests
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const returns = await ReturnRequest.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ returns });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Operator / Admin queue
router.get('/', requireAuth, requireRoles('operator', 'admin'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'all') {
      filter.status = String(req.query.status);
    }
    const returns = await ReturnRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ returns });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Operator / Admin resolves a return claim
router.patch('/:id', requireAuth, requireRoles('operator', 'admin'), async (req, res) => {
  try {
    const { status, resolutionNote = '' } = req.body;
    if (!['approved', 'rejected', 'refunded'].includes(status)) {
      return res.status(400).json({ message: 'Status must be approved, rejected, or refunded.' });
    }
    const claim = await ReturnRequest.findById(req.params.id);
    if (!claim) return res.status(404).json({ message: 'Return request not found.' });

    claim.status = status;
    claim.resolutionNote = String(resolutionNote || '').trim().slice(0, 1200);
    claim.resolvedByName = req.user.name;
    claim.resolvedAt = new Date();
    await claim.save();

    await recordAudit({
      action: 'RETURN_REQUEST_RESOLVED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: 'VN',
      resource: claim.orderNumber,
      details: { status, requestedRefundUSD: claim.requestedRefundUSD }
    });

    await createNotification({
      userId: claim.userId,
      type: 'return',
      title: `Yêu cầu đổi trả ${claim.orderNumber}: ${status.toUpperCase()}`,
      message: claim.resolutionNote || `Yêu cầu hoàn tiền $${claim.requestedRefundUSD} đã được cập nhật.`,
      link: `/en/orders?order=${claim.orderNumber}`
    });

    res.json({ returnRequest: claim });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
