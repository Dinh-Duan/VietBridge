import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Voucher from '../models/Voucher.js';
import ReturnRequest from '../models/ReturnRequest.js';
import EmailCampaign from '../models/EmailCampaign.js';
import User from '../models/User.js';
import { createNotification } from './notificationService.js';
import { toCents, fromCents, withKeyLock } from './settlementService.js';

const MAX_BUYER_CANCEL_REQUESTS = 2;

// Serializes all lifecycle writes for one order in this server process.
export function withOrderLifecycleLock(id, fn) {
  return withKeyLock('order-lifecycle:' + String(id).toLowerCase(), fn);
}

export function cancellationMode(order) {
  if (!['pending_payment', 'paid', 'processing', 'packed'].includes(order.status) || order.cancelledAt) return null;
  if (order.cancellation?.state === 'requested') return 'pending';
  if (order.cancellation?.state === 'declined' && (order.cancellation?.requestCount || 0) >= MAX_BUYER_CANCEL_REQUESTS) {
    return null;
  }
  return order.status === 'packed' || order.readySellerIds?.length ? 'request' : 'direct';
}

export function nextShipmentStatuses(order, allReady, refunded = 0) {
  if (order.cancellation?.state === 'requested' || order.cancelledAt) return [];
  if (['customs_clearance', 'cleared', 'in_transit'].includes(order.status) && refunded >= toCents(order.totalUSD)) {
    return ['lost'];
  }
  return {
    paid: ['processing'],
    packed: allReady && order.documentNumber && order.postCheckout?.documentStatus === 'ready' ? ['customs_clearance'] : [],
    customs_clearance: ['cleared'],
    cleared: ['in_transit'],
    in_transit: ['delivered']
  }[order.status] || [];
}

export async function refundedCents(orderId) {
  const claims = await ReturnRequest.find({ orderId, status: 'refunded' }).select('refundedAmountUSD requestedRefundUSD').lean();
  return claims.reduce((n, r) => n + toCents(r.refundedAmountUSD ?? r.requestedRefundUSD), 0);
}

export async function notifyCancellation(order, failStage = '') {
  const state = order.cancellation.state;
  const title = {
    requested: 'Đang chờ duyệt hủy',
    declined: 'Yêu cầu hủy bị từ chối',
    recovering: 'Đã hủy'
  }[state];

  const buyerMessage = state === 'recovering'
    ? 'Đã hủy đơn hàng. Đã ghi nhận hoàn tiền: $' + order.cancellation.refundUSD.toFixed(2)
    : state === 'requested' ? 'Tạm dừng đóng gói và chờ vận hành xác nhận.' : 'Tiếp tục xử lý đơn hàng.';

  // Scoped message for sellers — never leak buyer's full multi-seller order total/refundUSD
  const sellerMessage = state === 'recovering'
    ? 'Đơn hàng đã bị hủy. Vui lòng dừng giao vận và kiểm tra kho của xưởng.'
    : state === 'requested' ? 'Tạm dừng đóng gói và chờ vận hành xác nhận.' : 'Tiếp tục xử lý đơn hàng.';

  const buyer = await User.findById(order.userId).select('preferredLang').lean();
  const buyerLang = buyer?.preferredLang === 'en' ? 'en' : 'vi';

  const sellers = new Set(order.items.map((i) => String(i.sellerId)));
  const users = [String(order.userId), ...sellers];
  const results = await Promise.all(users.map((userId) => {
    const isSeller = sellers.has(userId);
    return createNotification({
      userId,
      type: 'order',
      title: title + ' · ' + order.orderNumber,
      message: isSeller ? sellerMessage : buyerMessage,
      link: isSeller ? '/seller/orders' : `/${buyerLang}/orders?order=${order.orderNumber}`,
      dedupeKey: ['cancel', order._id, state, order.cancellation.requestedAt?.getTime(), userId].join(':'),
      simulateWriteError: failStage === 'cancel_notify' || (failStage === 'cancel_notify_seller' && isSeller)
    });
  }));
  if (results.some((r) => !r)) throw new Error('Cancellation notification pending');

  // Best-effort alert to operators when a buyer requests cancellation (never blocks fault-injection invariant)
  if (state === 'requested' && !failStage) {
    const operators = await User.find({ role: 'operator', isActive: true }).select('_id').lean();
    await Promise.allSettled(
      operators.map((op) => createNotification({
        userId: op._id,
        type: 'order',
        title: `Yêu cầu hủy đơn · ${order.orderNumber}`,
        message: 'Khách yêu cầu hủy đơn đã đóng gói/bàn giao. Vui lòng kiểm tra thu hồi hàng.',
        link: '/operator',
        dedupeKey: ['cancel-ops', order._id, order.cancellation.requestedAt?.getTime(), op._id].join(':')
      }))
    );
  }
}

export async function deliverCancellationNotice(order, failStage = '') {
  if (!order?.cancellation?.notificationPending || !['requested', 'declined'].includes(order.cancellation.state)) {
    return order;
  }
  await notifyCancellation(order, failStage);
  const updated = await Order.findOneAndUpdate(
    {
      _id: order._id,
      'cancellation.state': order.cancellation.state,
      'cancellation.requestedAt': order.cancellation.requestedAt,
      'cancellation.notificationPending': true
    },
    { $set: { 'cancellation.notificationPending': false } },
    { new: true }
  );
  return updated || order;
}

// The receipt and quantity change share a single atomic write on standalone MongoDB.
// Retrying a partially completed cancellation never adds inventory or voucher uses twice.
export async function finishCancellation(order, failStage = '') {
  if (order.status !== 'cancelled' || order.cancellation?.state !== 'recovering') return order;
  const skipSellerIds = new Set((order.cancellation?.skipRestockSellerIds || []).map(String));
  const plainQuantities = new Map();
  const variantQuantities = new Map();
  for (const item of order.items) {
    if (skipSellerIds.has(String(item.sellerId))) continue;
    const id = String(item.productId);
    if (item.variantSku) {
      const key = `${id}::${String(item.variantSku).toUpperCase()}`;
      variantQuantities.set(key, (variantQuantities.get(key) || 0) + item.qty);
    } else {
      plainQuantities.set(id, (plainQuantities.get(id) || 0) + item.qty);
    }
  }
  const restockTargets = new Set([...plainQuantities.keys(), ...[...variantQuantities.keys()].map((k) => k.split('::')[0])]);
  for (const _id of restockTargets) {
    const inc = { __v: 1 };
    const arrayFilters = [];
    const plainQty = plainQuantities.get(_id) || 0;
    if (plainQty > 0) inc.stock = plainQty;
    let vIdx = 0;
    for (const [key, vQty] of variantQuantities.entries()) {
      const [pid, sku] = key.split('::');
      if (pid !== _id) continue;
      inc[`variants.$[v${vIdx}].stock`] = vQty;
      arrayFilters.push({ [`v${vIdx}.sku`]: sku });
      vIdx += 1;
    }
    const result = await Product.updateOne(
      { _id, restoredOrders: { $ne: order._id } },
      { $inc: inc, $addToSet: { restoredOrders: order._id } },
      ...(arrayFilters.length ? [{ arrayFilters }] : [])
    );
    if (!result.matchedCount && !(await Product.exists({ _id, restoredOrders: order._id }))) {
      console.warn(`[Cancellation] Product ${_id} missing during restock for ${order.orderNumber}; continuing recovery.`);
      continue;
    }
    if (failStage === 'cancel_stock') throw new Error('Simulated inventory interruption');
  }
  if (order.voucherCode) {
    await Voucher.updateOne(
      { code: order.voucherCode, usedCount: { $gt: 0 }, restoredOrders: { $ne: order._id } },
      { $inc: { usedCount: -1 }, $addToSet: { restoredOrders: order._id } }
    );
  }
  if (failStage === 'cancel_voucher') throw new Error('Simulated voucher interruption');
  await EmailCampaign.updateMany(
    { orderNumber: order.orderNumber, triggerType: 'order_confirmation', status: 'scheduled' },
    { $set: { status: 'cancelled', cancelledAt: order.cancelledAt } }
  );
  await notifyCancellation(order, failStage);
  return Order.findOneAndUpdate(
    { _id: order._id, 'cancellation.state': 'recovering' },
    { $set: { 'cancellation.state': 'completed', 'cancellation.notificationPending': false } },
    { new: true }
  );
}

export async function recoverCancellations(limit) {
  const orders = await Order.find({
    $or: [
      { status: 'cancelled', 'cancellation.state': 'recovering' },
      { 'cancellation.state': { $in: ['requested', 'declined'] }, 'cancellation.notificationPending': true }
    ]
  }).limit(limit);
  for (const item of orders) {
    await withOrderLifecycleLock(item._id, async () => {
      const current = await Order.findById(item._id);
      if (!current) return;
      if (current.status === 'cancelled' && current.cancellation?.state === 'recovering') {
        return finishCancellation(current);
      }
      if (['requested', 'declined'].includes(current.cancellation?.state) && current.cancellation?.notificationPending) {
        return deliverCancellationNotice(current);
      }
    }).catch((e) => console.error('[Cancellation]', item.orderNumber, e.message));
  }
}

export async function cancellationTransition(current, actor, body) {
  const mode = cancellationMode(current);
  const buyer = actor.role === 'customer';
  const decision = body.decision;
  if (!mode || (buyer && mode === 'pending') ||
      (decision && (buyer || mode !== 'pending' || !['approve', 'decline'].includes(decision))) ||
      (!buyer && mode === 'pending' && !decision)) {
    throw new Error('Không thể hủy ở trạng thái hiện tại. Hãy tải lại đơn.');
  }
  if (decision && body.requestedAt && +new Date(body.requestedAt) !== +current.cancellation.requestedAt) {
    const err = new Error('Yêu cầu hủy đã thay đổi. Vui lòng tải lại đơn.');
    err.statusCode = 409;
    throw err;
  }
  const decline = decision === 'decline';
  const request = buyer && mode === 'request';
  if (!buyer && !decline && mode !== 'direct' && body.inventoryConfirmed !== true) {
    throw new Error('Cần xác nhận đã thu hồi và kiểm tra kiện hàng.');
  }

  let skipRestockSellerIds = [];
  if (!buyer && !decline && mode === 'pending') {
    const unrecalled = (current.cancellation?.recallResponses || [])
      .filter((r) => r.canRecall === false)
      .map((r) => r.sellerId);
    if (unrecalled.length > 0 && body.overrideUnrecalled !== true) {
      const err = new Error('Có xưởng đã báo không thể thu hồi kiện hàng. Cần xác nhận ghi đè để hủy và bỏ qua hoàn kho cho xưởng đó.');
      err.statusCode = 409;
      err.code = 'UNRECALLED_WORKSHOP_GOODS';
      throw err;
    }
    if (unrecalled.length > 0 && body.overrideUnrecalled === true) {
      skipRestockSellerIds = unrecalled;
    }
  } else if (!buyer && !decline && mode === 'request' && Array.isArray(body.skipRestockSellerIds) && body.skipRestockSellerIds.length > 0) {
    const readySet = new Set((current.readySellerIds || []).map(String));
    skipRestockSellerIds = [...new Set(body.skipRestockSellerIds.map(String).filter((id) => readySet.has(id)))];
  }

  if (await ReturnRequest.exists({ orderId: current._id, status: { $in: ['pending', 'approved', 'refunded'] } })) {
    throw new Error('Đơn đang có yêu cầu đổi trả hoặc đã được hoàn tiền.');
  }
  const now = new Date();
  const note = String(body.reason || body.note || '').trim().slice(0, 500);
  if (decline && !note) throw new Error('Cần nêu lý do từ chối.');
  const prevCount = current.cancellation?.requestCount || 0;
  const cancellation = {
    reason: mode === 'pending' ? current.cancellation.reason : note,
    requestedAt: mode === 'pending' ? current.cancellation.requestedAt : now,
    requestCount: request ? prevCount + 1 : prevCount,
    skipRestockSellerIds,
    state: request ? 'requested' : decline ? 'declined' : 'recovering',
    notificationPending: true,
    ...(mode === 'pending' && { recallResponses: current.cancellation.recallResponses }),
    ...(!request && { resolvedAt: now, decisionNote: note })
  };
  const changes = { cancellation };
  if (!request && !decline) {
    const paid = current.payment?.status === 'succeeded' && current.status !== 'pending_payment';
    cancellation.refundUSD = paid ? fromCents(toCents(current.totalUSD)) : 0;
    if (paid) cancellation.refundedAt = now;
    changes.status = 'cancelled';
    changes.cancelledAt = now;
  }
  const update = { $set: changes };
  if (changes.cancelledAt) {
    update.$push = {
      timeline: {
        status: 'cancelled',
        location: buyer ? 'Customer Portal' : 'VietBridge Operations',
        note: skipRestockSellerIds.length ? 'Order cancelled (unrecalled workshop restock skipped)' : 'Order cancelled',
        timestamp: now
      }
    };
  }
  return Order.findOneAndUpdate(
    { _id: current._id, status: current.status, cancelledAt: null, updatedAt: current.updatedAt },
    update,
    { new: true, runValidators: true }
  );
}
