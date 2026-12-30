import EmailCampaign from '../models/EmailCampaign.js';
import { emitRealtime } from './realtimeService.js';
import { recoverPendingPostCheckoutOrders } from './checkoutRecoveryService.js';

let timer = null;

export async function dispatchDueEmails() {
  const now = new Date();
  const due = await EmailCampaign.find({
    status: 'scheduled',
    scheduledUtcAt: { $lte: now }
  })
    .limit(50)
    .lean();

  if (due.length === 0) return { dispatched: 0 };

  const ids = due.map((e) => e._id);
  await EmailCampaign.updateMany(
    { _id: { $in: ids }, status: 'scheduled' },
    { $set: { status: 'sent', sentAt: now } }
  );

  emitRealtime('email:dispatched', {
    count: due.length,
    ids: ids.map(String),
    dispatchedAt: now.toISOString()
  });

  return { dispatched: due.length };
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
