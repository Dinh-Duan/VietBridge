import express from 'express';
import mongoose from 'mongoose';
import ReturnRequest from '../models/ReturnRequest.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import {
  toCents,
  fromCents,
  isValidTwoDecimalPositive, withKeyLock
} from '../services/settlementService.js';
import { withOrderLifecycleLock } from '../services/orderLifecycle.js';

const router = express.Router();
const ALLOWED_REASONS = ['shipment_issue', 'damaged_in_transit', 'wrong_item', 'not_as_described', 'missing_parts', 'customs_issue'];
const ELIGIBLE_ORDER_STATUSES = ['delivered', 'in_transit', 'cleared', 'customs_clearance'];

function sanitizeEvidenceImages(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((u) => String(u || '').trim())
    .filter((u) => u.startsWith('/uploads/') || u.startsWith('https://') || u.startsWith('http://'))
    .slice(0, 4);
}

// Buyer opens a return / refund request (serialized via the lifecycle lock + unique partial index)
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

    const outcome = await withOrderLifecycleLock(orderId, async () => {
      const order = await Order.findById(orderId).lean();
      if (!order) return { status: 404, body: { message: 'Order not found.' } };
      if (String(order.userId) !== String(req.user._id)) {
        return { status: 403, body: { message: 'Not authorized to request a return for this order.' } };
      }
      if (!ELIGIBLE_ORDER_STATUSES.includes(order.status)) {
        return {
          status: 400,
          body: { message: `Returns are only eligible for orders in status: ${ELIGIBLE_ORDER_STATUSES.join(', ')}.` }
        };
      }

      if (order.status !== 'delivered' && reason !== 'customs_issue' &&
          !(order.status === 'in_transit' && ['shipment_issue','damaged_in_transit'].includes(reason))) {
        return { status:400, body:{message:'Lý do không phù hợp với giai đoạn giao hàng.'} };
      }

      const existingOpen = await ReturnRequest.findOne({
        orderId: order._id,
        status: { $in: ['pending', 'approved'] }
      }).lean();
      if (existingOpen) {
        return {
          status: 409,
          body: {
            error: 'ACTIVE_RETURN_EXISTS',
            message: 'Đơn hàng này đang có một yêu cầu đổi trả đang xử lý.'
          }
        };
      }

      const priorRefunded = await ReturnRequest.find({
        orderId: order._id,
        status: 'refunded'
      })
        .select('requestedRefundUSD refundedAmountUSD')
        .lean();
      const priorRefundedCents = priorRefunded.reduce((sum, r) => {
        const amt = r.refundedAmountUSD !== null && r.refundedAmountUSD !== undefined ? r.refundedAmountUSD : r.requestedRefundUSD;
        return sum + toCents(amt);
      }, 0);
      const remainingCents = Math.max(0, toCents(order.totalUSD) - priorRefundedCents);
      if (remainingCents <= 0) {
        return {
          status: 400,
          body: {
            error: 'ORDER_FULLY_REFUNDED',
            message: 'Đơn hàng này đã được hoàn đủ 100% giá trị.'
          }
        };
      }

      const rawReq =
        requestedRefundUSD !== undefined && requestedRefundUSD !== '' && requestedRefundUSD !== null
          ? Number(requestedRefundUSD)
          : fromCents(remainingCents);
      if (!isValidTwoDecimalPositive(rawReq)) {
        return {status:400, body:{message:'Số tiền yêu cầu không hợp lệ hoặc vượt số còn có thể hoàn.'}};
      }
      const requestedCents = Math.min(remainingCents, toCents(rawReq));

      let claim;
      try {
        claim = await ReturnRequest.create({
          orderId: order._id,
          orderNumber: order.orderNumber,
          userId: req.user._id,
          reason,
          description: cleanDesc.slice(0, 1500),
          evidenceImages: sanitizeEvidenceImages(evidenceImages),
          requestedRefundUSD: fromCents(requestedCents)
        });
      } catch (createErr) {
        if (createErr?.code === 11000) {
          return {
            status: 409,
            body: {
              error: 'ACTIVE_RETURN_EXISTS',
              message: 'Đơn hàng này đang có một yêu cầu đổi trả đang xử lý.'
            }
          };
        }
        throw createErr;
      }

      await recordAudit({
        action: 'RETURN_REQUEST_OPENED',
        severity: 'warn',
        actor: req.user,
        ip: req.ip,
        country: order.destinationCountry,
        resource: order.orderNumber,
        details: { reason, requestedRefundUSD: claim.requestedRefundUSD }
      });

      return { status: 201, body: { returnRequest: claim } };
    });

    return res.status(outcome.status).json(outcome.body);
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
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const total = await ReturnRequest.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, parseInt(req.query.page, 10) || 1));
    const returns = await ReturnRequest.find(filter).sort({ createdAt: -1, _id:-1 })
      .skip((page-1)*pageSize).limit(pageSize).lean();
    res.json({ returns, pagination:{page, pageSize, total, totalPages} });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Operator / Admin resolves a return claim (supports partial refund, cent-exact cap, concurrency lock)
router.patch('/:id', requireAuth, requireRoles('operator', 'admin'), async (req, res) => {
  try {
    const { status, resolutionNote = '', refundedAmountUSD } = req.body;
    if (!['approved', 'rejected', 'refunded'].includes(status)) {
      return res.status(400).json({ message: 'Status must be approved, rejected, or refunded.' });
    }

    const existing = await ReturnRequest.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ message: 'Return request not found.' });

    const outcome = await withOrderLifecycleLock(existing.orderId, async () => {
      const current = await ReturnRequest.findById(req.params.id).lean();
      if (!current) return { status: 404, body: { message: 'Return request not found.' } };

      if (['refunded', 'rejected'].includes(current.status)) {
        return {
          status: 400,
          body: {
            error: 'INVALID_RETURN_STATE',
            message: `Yêu cầu đổi trả đã ở trạng thái cuối "${current.status}" và không thể cập nhật lại.`
          }
        };
      }

      if (status === 'approved' && current.status !== 'pending') {
        return {
          status: 400,
          body: {
            error: 'INVALID_RETURN_STATE',
            message: `Không thể chuyển yêu cầu từ "${current.status}" sang "approved".`
          }
        };
      }

      const allowedFrom = status === 'approved' ? ['pending'] : ['pending', 'approved'];
      let confirmedRefundUSD = null;

      const order = await Order.findById(current.orderId).lean();
      if (status !== 'rejected' && (!order || !ELIGIBLE_ORDER_STATUSES.includes(order.status) || order.cancelledAt)) {
        return {status:409, body:{message:'Đơn không còn đủ điều kiện hoàn tiền.'}};
      }
      if (status === 'refunded') {
        const rawAmount =
          refundedAmountUSD !== undefined && refundedAmountUSD !== '' && refundedAmountUSD !== null
            ? refundedAmountUSD
            : current.requestedRefundUSD;

        if (!isValidTwoDecimalPositive(rawAmount)) {
          return {
            status: 400,
            body: {
              error: 'INVALID_REFUND_AMOUNT',
              message: 'Số tiền thực hoàn phải là số dương hợp lệ (tối đa 2 chữ số thập phân).'
            }
          };
        }

        const requestedCents = toCents(current.requestedRefundUSD);
        const refundCents = toCents(rawAmount);
        if (refundCents > requestedCents) {
          return {
            status: 400,
            body: {
              error: 'REFUND_EXCEEDS_REQUESTED',
              message: `Số tiền thực hoàn ($${fromCents(refundCents).toFixed(2)}) không được vượt quá số tiền khách đề nghị ($${fromCents(requestedCents).toFixed(2)}).`
            }
          };
        }

        const priorRefunded = await ReturnRequest.find({
          orderId: current.orderId,
          status: 'refunded',
          _id: { $ne: current._id }
        })
          .select('requestedRefundUSD refundedAmountUSD')
          .lean();

        const priorCents = priorRefunded.reduce((sum, r) => {
          const v = r.refundedAmountUSD !== null && r.refundedAmountUSD !== undefined ? r.refundedAmountUSD : r.requestedRefundUSD;
          return sum + toCents(v);
        }, 0);

        const orderTotalCents = toCents(order.totalUSD);
        const remainingCents = Math.max(0, orderTotalCents - priorCents);
        if (refundCents > remainingCents) {
          return {
            status: 400,
            body: {
              error: 'REFUND_EXCEEDS_ORDER_TOTAL',
              message: `Tổng tiền hoàn vượt quá số tiền đã thu của đơn hàng. Còn có thể hoàn tối đa $${fromCents(remainingCents).toFixed(2)}.`
            }
          };
        }

        confirmedRefundUSD = fromCents(refundCents);
      }

      const cleanNote = String(resolutionNote || '').trim().slice(0, 1200);
      const updateSet = {
        status,
        resolutionNote: cleanNote,
        resolvedByName: req.user.name,
        resolvedAt: new Date(),
        ...(status === 'refunded' ? { refundedAmountUSD: confirmedRefundUSD } : {})
      };

      const saveResolution = () => ReturnRequest.findOneAndUpdate(
        { _id: current._id, status: { $in: allowedFrom } },
        { $set: updateSet },
        { new: true }
      );

      // Payout eligibility must not change between a balance check and marking a payout paid.
      const owners = status === 'refunded' ? [...new Set(order.items.map(i => String(i.sellerId)))].sort() : [];
      const saveWithLocks = owners.reduceRight(
        (next, id) => () => withKeyLock('seller-payout:' + id, next), saveResolution
      );
      const updated = await saveWithLocks();

      if (!updated) {
        return {
          status: 400,
          body: {
            error: 'INVALID_RETURN_STATE',
            message: 'Yêu cầu đổi trả vừa được xử lý bởi người dùng khác.'
          }
        };
      }

      await recordAudit({
        action: 'RETURN_REQUEST_RESOLVED',
        severity: 'info',
        actor: req.user,
        ip: req.ip,
        country: 'VN',
        resource: updated.orderNumber,
        details: {
          previousStatus: current.status,
          status: updated.status,
          requestedRefundUSD: updated.requestedRefundUSD,
          ...(updated.status === 'refunded' ? { refundedAmountUSD: updated.refundedAmountUSD } : {})
        }
      });

      const buyer = await User.findById(updated.userId).select('preferredLang').lean();
      const buyerLang = buyer?.preferredLang === 'en' ? 'en' : 'vi';
      const statusViMap = {
        approved: 'Đã duyệt',
        rejected: 'Từ chối',
        refunded: 'Đã hoàn tiền'
      };
      const amountDisplay =
        updated.status === 'refunded'
          ? `$${Number(updated.refundedAmountUSD ?? updated.requestedRefundUSD).toFixed(2)}`
          : `$${Number(updated.requestedRefundUSD).toFixed(2)}`;

      await createNotification({
        userId: updated.userId,
        type: 'return',
        title: `Yêu cầu đổi trả ${updated.orderNumber}: ${statusViMap[updated.status] || updated.status}`,
        message: updated.resolutionNote || `Yêu cầu hoàn tiền (${amountDisplay}) đã được cập nhật.`,
        link: `/${buyerLang}/orders?order=${updated.orderNumber}`
      });

      return { status: 200, body: { returnRequest: updated } };
    });

    return res.status(outcome.status).json(outcome.body);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
