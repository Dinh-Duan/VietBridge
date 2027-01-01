import express from 'express';
import mongoose from 'mongoose';
import ReturnRequest from '../models/ReturnRequest.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import {
  toCents,
  fromCents,
  isValidTwoDecimalPositive,
  resolveDeliveredAtMs,
  withKeyLock
} from '../services/settlementService.js';
import { withOrderLifecycleLock } from '../services/orderLifecycle.js';

const router = express.Router();
const ALLOWED_REASONS = ['shipment_issue', 'damaged_in_transit', 'wrong_item', 'not_as_described', 'missing_parts', 'customs_issue'];
const ELIGIBLE_ORDER_STATUSES = ['delivered', 'in_transit', 'cleared', 'customs_clearance'];
const ALLOWED_FAULT_PARTIES = ['unassigned', 'seller', 'carrier', 'platform', 'customs'];
const ALLOWED_DISPOSITIONS = ['none', 'restock', 'damaged_writeoff'];
const RETURN_WINDOW_DAYS = Math.max(1, Number(process.env.RETURN_WINDOW_DAYS || 14));
const MAX_REJECTED_RETURNS = 2;

function sanitizeEvidenceImages(input) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of input) {
    const u = String(raw || '').trim();
    if (!u || u.length > 260 || !u.startsWith('/uploads/') || u.includes('..')) continue;
    if (seen.has(u)) continue;
    seen.add(u);
    out.push(u);
    if (out.length >= 4) break;
  }
  return out;
}

function normalizeClaimedItems(order, rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) return { items: [], error: null };
  const orderItemsByProduct = new Map();
  for (const it of order.items || []) {
    const key = String(it.productId);
    const existing = orderItemsByProduct.get(key);
    if (existing) {
      existing.qty += it.qty;
    } else {
      orderItemsByProduct.set(key, { ...it });
    }
  }

  const seen = new Set();
  const normalized = [];
  for (const raw of rawItems) {
    const pid = String(raw?.productId || '');
    const match = orderItemsByProduct.get(pid);
    if (!match) {
      return { items: [], error: 'One or more claimed items do not belong to this order.' };
    }
    if (seen.has(pid)) continue;
    seen.add(pid);

    const qty = Number(raw?.qty ?? match.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > match.qty) {
      return { items: [], error: `Invalid return quantity for ${match.nameEn}.` };
    }
    const unitCents = toCents(match.unitPriceUSD);
    normalized.push({
      productId: match.productId,
      sku: match.sku || '',
      nameEn: match.nameEn || '',
      nameVi: match.nameVi || '',
      sellerId: match.sellerId,
      sellerName: match.sellerName || '',
      qty,
      unitPriceUSD: fromCents(unitCents),
      requestedAmountUSD: fromCents(unitCents * qty)
    });
  }
  return { items: normalized, error: null };
}

function getAffectedSellerIds(claim, order) {
  if (Array.isArray(claim.claimedItems) && claim.claimedItems.length > 0) {
    return [...new Set(claim.claimedItems.map((it) => String(it.sellerId)).filter(Boolean))].sort();
  }
  return [...new Set((order?.items || []).map((it) => String(it.sellerId)).filter(Boolean))].sort();
}

async function notifyOperators({ type, title, message, link }) {
  const operators = await User.find({ role: 'operator', isActive: true }).select('_id').lean();
  await Promise.allSettled(
    operators.map((op) => createNotification({ userId: op._id, type, title, message, link }))
  );
}

// Buyer opens a return / refund request (serialized via lifecycle lock + unique partial index)
router.post('/', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const { orderId, reason, description, requestedRefundUSD, evidenceImages, claimedItems } = req.body;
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

      const deliveredMs = resolveDeliveredAtMs(order);
      if (order.status === 'delivered' && deliveredMs) {
        const ageMs = Date.now() - deliveredMs;
        if (ageMs > RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000) {
          return {
            status: 400,
            body: {
              error: 'RETURN_WINDOW_EXPIRED',
              message: `Thời hạn gửi yêu cầu đổi trả (${RETURN_WINDOW_DAYS} ngày sau khi giao) đã kết thúc.`
            }
          };
        }
      }

      if (
        (order.status === 'in_transit' && reason !== 'shipment_issue') ||
        (['customs_clearance', 'cleared'].includes(order.status) && reason !== 'customs_issue')
      ) {
        return { status: 400, body: { message: 'Lý do không phù hợp với giai đoạn giao hàng.' } };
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

      const rejectedCount = await ReturnRequest.countDocuments({
        orderId: order._id,
        status: 'rejected'
      });
      if (rejectedCount >= MAX_REJECTED_RETURNS) {
        return {
          status: 400,
          body: {
            error: 'RETURN_ATTEMPT_LIMIT_REACHED',
            message: `Đơn hàng này đã đạt giới hạn tối đa ${MAX_REJECTED_RETURNS} lần khiếu nại bị từ chối.`
          }
        };
      }

      const { items: normalizedItems, error: itemError } = normalizeClaimedItems(order, claimedItems);
      if (itemError) {
        return { status: 400, body: { error: 'INVALID_CLAIMED_ITEMS', message: itemError } };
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

      const itemsSumCents = normalizedItems.reduce((sum, it) => sum + toCents(it.requestedAmountUSD), 0);
      const rawReq =
        requestedRefundUSD !== undefined && requestedRefundUSD !== '' && requestedRefundUSD !== null
          ? Number(requestedRefundUSD)
          : itemsSumCents > 0
            ? fromCents(Math.min(remainingCents, itemsSumCents))
            : fromCents(remainingCents);
      if (!isValidTwoDecimalPositive(rawReq)) {
        return { status: 400, body: { message: 'Số tiền yêu cầu không hợp lệ hoặc vượt số còn có thể hoàn.' } };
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
          claimedItems: normalizedItems,
          resolutionType: req.body.resolutionType === 'exchange' ? 'exchange' : 'refund',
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
        details: {
          reason,
          requestedRefundUSD: claim.requestedRefundUSD,
          claimedItemsCount: normalizedItems.length
        }
      });

      const affectedSellers = getAffectedSellerIds(claim, order);
      await Promise.allSettled([
        ...affectedSellers.map((sid) =>
          createNotification({
            userId: sid,
            type: 'return',
            title: `Khiếu nại mới · ${order.orderNumber}`,
            message: `Khách mở yêu cầu đổi trả (${reason}). Vui lòng kiểm tra và phản hồi trước khi sàn quyết toán.`,
            link: '/seller/returns'
          })
        ),
        notifyOperators({
          type: 'return',
          title: `Khiếu nại đổi trả mới · ${order.orderNumber}`,
          message: `Đề nghị hoàn $${claim.requestedRefundUSD.toFixed(2)} (${reason}).`,
          link: '/operator/returns'
        })
      ]);

      return { status: 201, body: { returnRequest: claim } };
    });

    return res.status(outcome.status).json(outcome.body);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer submits return shipment tracking number after claim is approved
router.patch('/:id/return-tracking', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Return request not found.' });
    }
    const tracking = String(req.body.returnTrackingNumber || '').trim().slice(0, 120);
    if (tracking.length < 3) {
      return res.status(400).json({ message: 'Please enter a valid return tracking number (min 3 characters).' });
    }
    const claim = await ReturnRequest.findById(req.params.id);
    if (!claim) return res.status(404).json({ message: 'Return request not found.' });
    if (String(claim.userId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to update this return request.' });
    }
    if (claim.status !== 'approved') {
      return res.status(400).json({ message: 'Return tracking can only be added once the claim is approved.' });
    }
    claim.returnTrackingNumber = tracking;
    await claim.save();
    await notifyOperators({
      type: 'return',
      title: `Mã vận đơn hoàn hàng · ${claim.orderNumber}`,
      message: `Khách đã cập nhật mã gửi trả: ${tracking}`,
      link: '/operator/returns'
    });
    res.json({ returnRequest: claim });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer's own return requests
router.get('/mine', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const returns = await ReturnRequest.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ returns });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller's scoped return / dispute queue (never leaks competing workshops' items or totals)
router.get('/seller', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const sellerId = String(req.user._id);
    const sellerOrders = await Order.find({ 'items.sellerId': req.user._id })
      .select('_id orderNumber status destinationCountry buyerName items createdAt')
      .lean();
    const orderMap = new Map(sellerOrders.map((o) => [String(o._id), o]));
    const orderIds = sellerOrders.map((o) => o._id);

    const filter = {
      orderId: { $in: orderIds },
      $or: [
        { 'claimedItems.0': { $exists: false } },
        { 'claimedItems.sellerId': req.user._id }
      ]
    };
    if (req.query.status && req.query.status !== 'all') {
      filter.status = String(req.query.status);
    }

    const pageSize = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const total = await ReturnRequest.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, parseInt(req.query.page, 10) || 1));

    const rawReturns = await ReturnRequest.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean();

    const returns = rawReturns.map((c) => {
      const order = orderMap.get(String(c.orderId));
      const myItems = (order?.items || []).filter((it) => String(it.sellerId) === sellerId);
      const myClaimedItems = (c.claimedItems || []).filter((it) => String(it.sellerId) === sellerId);
      const myResponse = (c.sellerResponses || []).find((r) => String(r.sellerId) === sellerId) || null;
      return {
        _id: c._id,
        orderId: c.orderId,
        orderNumber: c.orderNumber,
        orderStatus: order?.status || '',
        destinationCountry: order?.destinationCountry || '',
        buyerName: order?.buyerName || '',
        reason: c.reason,
        description: c.description,
        evidenceImages: c.evidenceImages || [],
        claimedItems: myClaimedItems,
        sellerItems: myItems,
        isMultiSellerClaim: (order?.items || []).some((it) => String(it.sellerId) !== sellerId),
        faultParty: c.faultParty || 'unassigned',
        inventoryDisposition: c.inventoryDisposition || 'none',
        requestedRefundUSD: c.requestedRefundUSD,
        refundedAmountUSD: c.refundedAmountUSD,
        status: c.status,
        resolutionNote: c.resolutionNote,
        resolvedByName: c.resolvedByName,
        resolvedAt: c.resolvedAt,
        sellerResponse: myResponse,
        resolutionType: c.resolutionType || 'refund',
        returnTrackingNumber: c.returnTrackingNumber || '',
        createdAt: c.createdAt
      };
    });

    res.json({ returns, pagination: { page, pageSize, total, totalPages } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller submits agreement or counter-dispute evidence on a return claim
router.post('/:id/seller-response', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Return request not found.' });
    }
    const { decision, comment, evidenceImages } = req.body || {};
    if (!['agree', 'dispute'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be "agree" or "dispute".' });
    }
    const cleanComment = String(comment || '').trim();
    if (cleanComment.length < 5) {
      return res.status(400).json({ message: 'Vui lòng nhập nội dung phản hồi (tối thiểu 5 ký tự).' });
    }

    const existing = await ReturnRequest.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ message: 'Return request not found.' });

    const outcome = await withOrderLifecycleLock(existing.orderId, async () => {
      const current = await ReturnRequest.findById(req.params.id).lean();
      if (!current) return { status: 404, body: { message: 'Return request not found.' } };
      if (!['pending', 'approved'].includes(current.status)) {
        return {
          status: 409,
          body: {
            error: 'INVALID_RETURN_STATE',
            message: 'Chỉ có thể phản hồi khi yêu cầu đổi trả chưa đóng.'
          }
        };
      }

      const order = await Order.findById(current.orderId).lean();
      const mySellerId = String(req.user._id);
      const affectedSellers = getAffectedSellerIds(current, order);
      if (!affectedSellers.includes(mySellerId)) {
        return { status: 403, body: { message: 'Not authorized to respond to this return claim.' } };
      }

      const entry = {
        sellerId: req.user._id,
        sellerName: req.user.shopName || req.user.name,
        decision,
        comment: cleanComment.slice(0, 1200),
        evidenceImages: sanitizeEvidenceImages(evidenceImages),
        respondedAt: new Date()
      };

      const nextResponses = (current.sellerResponses || []).filter((r) => String(r.sellerId) !== mySellerId);
      nextResponses.push(entry);

      const updated = await ReturnRequest.findOneAndUpdate(
        { _id: current._id, status: { $in: ['pending', 'approved'] } },
        { $set: { sellerResponses: nextResponses } },
        { new: true }
      );
      if (!updated) {
        return { status: 409, body: { message: 'Yêu cầu đổi trả vừa được xử lý.' } };
      }

      await recordAudit({
        action: 'RETURN_SELLER_RESPONDED',
        severity: 'info',
        actor: req.user,
        ip: req.ip,
        country: 'VN',
        resource: updated.orderNumber,
        details: { decision, evidenceCount: entry.evidenceImages.length }
      });

      await notifyOperators({
        type: 'return',
        title: `Xưởng phản hồi khiếu nại · ${updated.orderNumber}`,
        message: `${entry.sellerName} (${decision === 'agree' ? 'Đồng ý' : 'Phản biện'}): ${cleanComment.slice(0, 100)}`,
        link: '/operator/returns'
      });

      return { status: 200, body: { sellerResponse: entry } };
    });

    return res.status(outcome.status).json(outcome.body);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Operator / Admin queue with order context, prior refund totals, and search
router.get('/', requireAuth, requireRoles('operator', 'admin'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'all') {
      filter.status = String(req.query.status);
    }
    if (req.query.search && String(req.query.search).trim()) {
      const rx = new RegExp(String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.orderNumber = rx;
    }

    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const total = await ReturnRequest.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(totalPages, Math.max(1, parseInt(req.query.page, 10) || 1));
    const rawReturns = await ReturnRequest.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .lean();

    const orderIds = [...new Set(rawReturns.map((r) => String(r.orderId)))];
    const [orders, priorAgg] = await Promise.all([
      orderIds.length
        ? Order.find({ _id: { $in: orderIds } })
            .select('_id status totalUSD subtotalUSD destinationCountry buyerName buyerEmail items')
            .lean()
        : [],
      orderIds.length
        ? ReturnRequest.find({ orderId: { $in: orderIds }, status: 'refunded' })
            .select('orderId requestedRefundUSD refundedAmountUSD')
            .lean()
        : []
    ]);

    const orderMap = new Map(orders.map((o) => [String(o._id), o]));
    const refundedByOrder = new Map();
    for (const r of priorAgg) {
      const k = String(r.orderId);
      const amt = r.refundedAmountUSD !== null && r.refundedAmountUSD !== undefined ? r.refundedAmountUSD : r.requestedRefundUSD;
      refundedByOrder.set(k, (refundedByOrder.get(k) || 0) + toCents(amt));
    }

    const returns = rawReturns.map((c) => {
      const o = orderMap.get(String(c.orderId));
      const priorCents = refundedByOrder.get(String(c.orderId)) || 0;
      const totalCents = toCents(o?.totalUSD || 0);
      return {
        ...c,
        orderContext: o
          ? {
              orderStatus: o.status,
              totalUSD: o.totalUSD,
              subtotalUSD: o.subtotalUSD,
              destinationCountry: o.destinationCountry,
              buyerName: o.buyerName,
              buyerEmail: o.buyerEmail,
              priorRefundedUSD: fromCents(priorCents),
              remainingRefundableUSD: fromCents(Math.max(0, totalCents - priorCents)),
              items: (o.items || []).map((it) => ({
                productId: it.productId,
                sku: it.sku,
                nameEn: it.nameEn,
                nameVi: it.nameVi,
                sellerId: it.sellerId,
                sellerName: it.sellerName,
                qty: it.qty,
                unitPriceUSD: it.unitPriceUSD,
                lineTotalUSD: it.lineTotalUSD
              }))
            }
          : null
      };
    });

    res.json({ returns, pagination: { page, pageSize, total, totalPages } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Operator / Admin resolves a return claim (supports partial refund, faultParty, inventoryDisposition, seller notifications)
router.patch('/:id', requireAuth, requireRoles('operator', 'admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Return request not found.' });
    }
    const { status, resolutionNote = '', refundedAmountUSD, faultParty, inventoryDisposition } = req.body;
    if (!['approved', 'rejected', 'refunded'].includes(status)) {
      return res.status(400).json({ message: 'Status must be approved, rejected, or refunded.' });
    }
    if (faultParty !== undefined && !ALLOWED_FAULT_PARTIES.includes(faultParty)) {
      return res.status(400).json({ message: 'Invalid faultParty value.' });
    }
    if (inventoryDisposition !== undefined && !ALLOWED_DISPOSITIONS.includes(inventoryDisposition)) {
      return res.status(400).json({ message: 'Invalid inventoryDisposition value.' });
    }

    const cleanNote = String(resolutionNote || '').trim().slice(0, 1200);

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

      if (status === 'rejected' && cleanNote.length < 3) {
        return {
          status: 400,
          body: {
            error: 'REJECTION_NOTE_REQUIRED',
            message: 'Vui lòng nhập lý do từ chối khiếu nại (tối thiểu 3 ký tự).'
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
        return { status: 409, body: { message: 'Đơn không còn đủ điều kiện hoàn tiền.' } };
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

      const finalDisposition = inventoryDisposition || current.inventoryDisposition || 'none';
      const shouldRestock = status === 'refunded' && finalDisposition === 'restock' && !current.restockApplied;
      const updateSet = {
        status,
        resolutionNote: cleanNote,
        resolvedByName: req.user.name,
        resolvedAt: new Date(),
        ...(faultParty !== undefined ? { faultParty } : {}),
        ...(inventoryDisposition !== undefined ? { inventoryDisposition } : {}),
        ...(status === 'refunded' ? { refundedAmountUSD: confirmedRefundUSD } : {}),
        ...(shouldRestock ? { restockApplied: true } : {})
      };

      const saveResolution = () =>
        ReturnRequest.findOneAndUpdate(
          { _id: current._id, status: { $in: allowedFrom } },
          { $set: updateSet },
          { new: true }
        );

      const owners = status === 'refunded' && order ? [...new Set(order.items.map((i) => String(i.sellerId)))].sort() : [];
      const saveWithLocks = owners.reduceRight(
        (next, id) => () => withKeyLock('seller-payout:' + id, next),
        saveResolution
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

      if (shouldRestock && order) {
        const restockSource = updated.claimedItems?.length > 0 ? updated.claimedItems : order.items;
        const qtyMap = new Map();
        for (const it of restockSource) {
          const pid = String(it.productId);
          qtyMap.set(pid, (qtyMap.get(pid) || 0) + it.qty);
        }
        await Promise.allSettled(
          [...qtyMap.entries()].map(([pid, qty]) =>
            Product.updateOne(
              { _id: pid },
              { $inc: { stock: qty, __v: 1 } }
            )
          )
        );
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
          faultParty: updated.faultParty,
          inventoryDisposition: updated.inventoryDisposition,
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

      const affectedSellers = getAffectedSellerIds(updated, order);
      await Promise.allSettled([
        createNotification({
          userId: updated.userId,
          type: 'return',
          title: `Yêu cầu đổi trả ${updated.orderNumber}: ${statusViMap[updated.status] || updated.status}`,
          message: updated.resolutionNote || `Yêu cầu hoàn tiền (${amountDisplay}) đã được cập nhật.`,
          link: `/${buyerLang}/orders?order=${updated.orderNumber}`
        }),
        ...affectedSellers.map((sid) =>
          createNotification({
            userId: sid,
            type: 'return',
            title: `Cập nhật khiếu nại ${updated.orderNumber}: ${statusViMap[updated.status] || updated.status}`,
            message: updated.resolutionNote || `Vận hành đã cập nhật khiếu nại (${amountDisplay}).`,
            link: '/seller/returns'
          })
        )
      ]);

      return { status: 200, body: { returnRequest: updated } };
    });

    return res.status(outcome.status).json(outcome.body);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
