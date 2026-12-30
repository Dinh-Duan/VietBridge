import EmailCampaign from '../models/EmailCampaign.js';
import Order from '../models/Order.js';
import { emitRealtime } from './realtimeService.js';
import {
  recoverPendingPostCheckoutOrders,
  withOrderLifecycleLock,
  cancelOrphanedCancelledOrderEmails,
  waitOnTestGate
} from './checkoutRecoveryService.js';

let timer = null;

export async function dispatchDueEmails({ testGate = '' } = {}) {
  const now = new Date();
  const due = await EmailCampaign.find({
    status: 'scheduled',
    scheduledUtcAt: { $lte: now }
  })
    .limit(50)
    .lean();

  if (testGate) {
    await waitOnTestGate(testGate);
  }

  const dispatchedIds = [];
  let cancelledCount = 0;

  for (const em of due) {
    if (em.triggerType === 'order_confirmation' && em.orderNumber) {
      const order = await Order.findOne({ orderNumber: em.orderNumber }).select('_id status').lean();
      if (order) {
        await withOrderLifecycleLock(order._id, async () => {
          const freshOrder = await Order.findById(order._id).select('status').lean();
          if (freshOrder?.status === 'cancelled') {
            const cRes = await EmailCampaign.findOneAndUpdate(
              { _id: em._id, status: 'scheduled' },
              { $set: { status: 'cancelled', cancelledAt: now } }
            );
            if (cRes) cancelledCount += 1;
            return;
          }
          const updated = await EmailCampaign.findOneAndUpdate(
            { _id: em._id, status: 'scheduled' },
            { $set: { status: 'sent', sentAt: now } }
          );
          if (updated) dispatchedIds.push(String(em._id));
        });
        continue;
      }
    }

    const updated = await EmailCampaign.findOneAndUpdate(
      { _id: em._id, status: 'scheduled' },
      { $set: { status: 'sent', sentAt: now } }
    );
    if (updated) dispatchedIds.push(String(em._id));
  }

  const orphanCleanup = await cancelOrphanedCancelledOrderEmails(50).catch(() => ({ cancelledCount: 0 }));
  cancelledCount += orphanCleanup.cancelledCount || 0;

  if (dispatchedIds.length > 0) {
    emitRealtime('email:dispatched', {
      count: dispatchedIds.length,
      ids: dispatchedIds,
      dispatchedAt: now.toISOString()
    });
  }

  return { dispatched: dispatchedIds.length, cancelled: cancelledCount, ids: dispatchedIds };
}

export function startEmailScheduler(intervalMs = 60_000) {
  if (timer) return;
  timer = setInterval(() => {
    dispatchDueEmails().catch((err) => {
      console.error('[EmailScheduler] Dispatch error:', err.message);
    });
    recoverPendingPostCheckoutOrders().catch((err) => {
      console.error('[CheckoutRecovery] Periodic recovery error:', err.message);
    });
  }, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  console.log(`[EmailScheduler] Active (checking due emails & pending checkout recovery every ${Math.round(intervalMs / 1000)}s)`);
}

export function stopEmailScheduler() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
