import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Voucher from '../models/Voucher.js';
import ReturnRequest from '../models/ReturnRequest.js';
import EmailCampaign from '../models/EmailCampaign.js';
import { createNotification } from './notificationService.js';
import { toCents, fromCents, withKeyLock } from './settlementService.js';

// Serializes all lifecycle writes for one order in this server process.
export function withOrderLifecycleLock(id, fn) {
  return withKeyLock('order-lifecycle:' + String(id).toLowerCase(), fn);
}

export function cancellationMode(order) {
  if (!['pending_payment', 'paid', 'processing', 'packed'].includes(order.status) || order.cancelledAt) return null;
  if (order.cancellation?.state === 'requested') return 'pending';
  return order.status === 'packed' || order.readySellerIds?.length ? 'request' : 'direct';
}

export function nextShipmentStatuses(order, allReady, refunded = 0) {
  if (order.cancellation?.state === 'requested' || order.cancelledAt) return [];
  const next = {
    paid: ['processing'],
    packed: allReady && order.documentNumber && order.postCheckout?.documentStatus === 'ready' ? ['customs_clearance'] : [],
    customs_clearance: ['cleared'],
    cleared: ['in_transit'],
    in_transit: ['delivered']
  }[order.status] || [];
  if (['customs_clearance', 'cleared', 'in_transit'].includes(order.status) && refunded >= toCents(order.totalUSD)) {
    next.push('lost');
  }
  return next;
}

export async function refundedCents(orderId) {
  const claims = await ReturnRequest.find({orderId, status:'refunded'}).select('refundedAmountUSD requestedRefundUSD').lean();
  return claims.reduce((n, r) => n + toCents(r.refundedAmountUSD ?? r.requestedRefundUSD), 0);
}

export async function notifyCancellation(order, failStage = '') {
  const state = order.cancellation.state;
  const title = {
    requested: 'Đang chờ duyệt hủy',
    declined: 'Yêu cầu hủy bị từ chối',
    recovering: 'Đã hủy'
  }[state];
  const message = state === 'recovering'
    ? 'Đã dừng xử lý đơn. Hoàn tiền mô phỏng: $' + order.cancellation.refundUSD.toFixed(2)
    : state === 'requested' ? 'Tạm dừng đóng gói và chờ vận hành xác nhận.' : 'Tiếp tục xử lý đơn hàng.';
  const sellers = new Set(order.items.map(i => String(i.sellerId)));
  const users = [String(order.userId), ...sellers];
  const results = await Promise.all(users.map(userId => createNotification({
    userId, type:'order', title: title + ' · ' + order.orderNumber, message,
    link: sellers.has(userId) ? '/seller/orders' : '/vi/orders?order=' + order.orderNumber,
    dedupeKey: ['cancel', order._id, state, order.cancellation.requestedAt?.getTime(), userId].join(':'),
    simulateWriteError: failStage === 'cancel_notify' || (failStage === 'cancel_notify_seller' && sellers.has(userId))
  })));
  if (results.some(r => !r)) throw new Error('Cancellation notification pending');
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
  const quantities = new Map();
  for (const item of order.items) {
    const id = String(item.productId);
    quantities.set(id, (quantities.get(id) || 0) + item.qty);
  }
  for (const [_id, stock] of quantities) {
    const result = await Product.updateOne(
      { _id, restoredOrders: { $ne: order._id } },
      { $inc: { stock: stock, __v: 1 }, $addToSet: { restoredOrders: order._id } }
    );
    if (!result.matchedCount && !await Product.exists({ _id, restoredOrders: order._id })) {
      throw new Error('Missing product for inventory recovery');
    }
    if (failStage === 'cancel_stock') throw new Error('Simulated inventory interruption');
  }
  if (order.voucherCode) {
    await Voucher.updateOne(
      {code:order.voucherCode, usedCount:{$gt:0}, restoredOrders:{$ne:order._id}},
      {$inc:{usedCount:-1}, $addToSet:{restoredOrders:order._id}}
    );
  }
  if (failStage === 'cancel_voucher') throw new Error('Simulated voucher interruption');
  await EmailCampaign.updateMany(
    {orderNumber:order.orderNumber, triggerType:'order_confirmation', status:'scheduled'},
    {$set:{status:'cancelled', cancelledAt:order.cancelledAt}}
  );
  await notifyCancellation(order, failStage);
  return Order.findOneAndUpdate(
    { _id: order._id, 'cancellation.state':'recovering' },
    { $set: { 'cancellation.state':'completed', 'cancellation.notificationPending': false } }, {new:true}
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
    }).catch(e => console.error('[Cancellation]', item.orderNumber, e.message));
  }
}

export async function cancellationTransition(current, actor, body) {
  const mode = cancellationMode(current);
  const buyer = actor.role === 'customer';
  const decision = body.decision;
  if (!mode || (buyer && mode === 'pending') ||
      (decision && (buyer || mode !== 'pending' || !['approve','decline'].includes(decision))) ||
      (!buyer && mode === 'pending' && !decision)) {
    throw new Error('Không thể hủy ở trạng thái hiện tại. Hãy tải lại đơn.');
  }
  if (decision && body.requestedAt && +new Date(body.requestedAt) !== +current.cancellation.requestedAt) {
    throw new Error('Yêu cầu hủy đã thay đổi. Vui lòng tải lại đơn.');
  }
  const decline = decision === 'decline';
  const request = buyer && mode === 'request';
  if (!buyer && !decline && mode !== 'direct' && body.inventoryConfirmed !== true) {
    throw new Error('Cần xác nhận đã thu hồi và kiểm tra kiện hàng.');
  }
  if (await ReturnRequest.exists({orderId:current._id, status:{$in:['pending','approved','refunded']}})) {
    throw new Error('Đơn đang có yêu cầu đổi trả hoặc đã được hoàn tiền.');
  }
  const now = new Date();
  const note = String(body.reason || body.note || '').trim().slice(0,500);
  if (decline && !note) throw new Error('Cần nêu lý do từ chối.');
  const cancellation = {
    reason: mode === 'pending' ? current.cancellation.reason : note,
    requestedAt: mode === 'pending' ? current.cancellation.requestedAt : now,
    state: request ? 'requested' : decline ? 'declined' : 'recovering',
    notificationPending: true,
    ...(mode === 'pending' && { recallResponses: current.cancellation.recallResponses }),
    ...(!request && { resolvedAt: now, decisionNote: note })
  };
  const changes = {cancellation};
  if (!request && !decline) {
    const paid = current.payment?.status === 'succeeded' && current.status !== 'pending_payment';
    cancellation.refundUSD = paid ? fromCents(toCents(current.totalUSD)) : 0;
    if (paid) cancellation.refundedAt = now;
    changes.status = 'cancelled';
    changes.cancelledAt = now;
  }
  const update = {$set:changes};
  if (changes.cancelledAt) update.$push = {timeline:{
    status:'cancelled', location:buyer ? 'Customer Portal' : 'VietBridge Operations',
    note:'Order cancelled', timestamp:now
  }};
  return Order.findOneAndUpdate(
    {_id:current._id, status:current.status, cancelledAt:null, updatedAt:current.updatedAt},
    update, {new:true, runValidators:true}
  );
}
