import { withOrderLifecycleLock, recoverCancellations } from './orderLifecycle.js';
import Order from '../models/Order.js';
import CustomsDocument from '../models/CustomsDocument.js';
import EmailCampaign from '../models/EmailCampaign.js';
import AffiliatePartner from '../models/AffiliatePartner.js';
import EventLog from '../models/EventLog.js';
import { createSignedCustomsDocument } from './documentService.js';
import { scheduleTimezoneEmail } from './emailService.js';
import { recordAudit } from './auditService.js';
import { createNotification } from './notificationService.js';
import { emitRealtime } from './realtimeService.js';


export { withOrderLifecycleLock };

export function isTestHookEnabled() {
  return process.env.ENABLE_CHECKOUT_TEST_HOOKS === 'true';
}

export function getTestFailStage(req) {
  if (!isTestHookEnabled() || !req) return '';
  return String(req.headers?.['x-test-fail-stage'] || '').trim();
}

export function getTestGateName(req) {
  if (!isTestHookEnabled() || !req) return '';
  return String(req.headers?.['x-test-gate'] || '').trim();
}

// Deterministic test-only synchronization barriers (inactive unless ENABLE_CHECKOUT_TEST_HOOKS=true)
const testGates = new Map();

function getOrCreateGate(name) {
  let g = testGates.get(name);
  if (!g) {
    let resolveEntered;
    let resolveRelease;
    const enteredPromise = new Promise((r) => { resolveEntered = r; });
    const releasePromise = new Promise((r) => { resolveRelease = r; });
    g = { entered: false, released: false, enteredPromise, releasePromise, resolveEntered, resolveRelease };
    testGates.set(name, g);
  }
  return g;
}

export async function waitOnTestGate(name) {
  if (!isTestHookEnabled() || !name) return;
  const g = getOrCreateGate(name);
  g.entered = true;
  g.resolveEntered(true);
  await Promise.race([
    g.releasePromise,
    new Promise((r) => setTimeout(r, 15_000))
  ]);
}

export async function awaitGateEntered(name, timeoutMs = 5000) {
  if (!isTestHookEnabled() || !name) return false;
  const g = getOrCreateGate(name);
  if (g.entered) return true;
  return Promise.race([
    g.enteredPromise,
    new Promise((r) => setTimeout(() => r(false), timeoutMs))
  ]);
}

export function releaseTestGate(name) {
  if (!isTestHookEnabled() || !name) return false;
  const g = getOrCreateGate(name);
  g.released = true;
  g.resolveRelease(true);
  testGates.delete(name);
  return true;
}

/**
 * Marks any still-scheduled order confirmation email for a cancelled order as `cancelled`.
 * Preserves already-sent/opened/clicked confirmation emails and all non-confirmation emails.
 */
export async function cancelScheduledOrderConfirmationEmails(orderNumber) {
  if (!orderNumber) return { modifiedCount: 0 };
  const res = await EmailCampaign.updateMany(
    {
      orderNumber: String(orderNumber),
      triggerType: 'order_confirmation',
      status: 'scheduled'
    },
    {
      $set: { status: 'cancelled', cancelledAt: new Date() }
    }
  );
  return { modifiedCount: res.modifiedCount || 0 };
}

export async function cancelOrphanedCancelledOrderEmails(limit = 50) {
  const scheduled = await EmailCampaign.find({
    triggerType: 'order_confirmation',
    status: 'scheduled',
    orderNumber: { $gt: '' }
  })
    .limit(limit)
    .select('_id orderNumber')
    .lean();
  if (!scheduled.length) return { cancelledCount: 0 };

  const orderNums = [...new Set(scheduled.map((e) => e.orderNumber))];
  const cancelledOrders = await Order.find({
    orderNumber: { $in: orderNums },
    status: 'cancelled'
  })
    .select('orderNumber')
    .lean();
  if (!cancelledOrders.length) return { cancelledCount: 0 };

  const cancelledNums = cancelledOrders.map((o) => o.orderNumber);
  const res = await EmailCampaign.updateMany(
    {
      orderNumber: { $in: cancelledNums },
      triggerType: 'order_confirmation',
      status: 'scheduled'
    },
    { $set: { status: 'cancelled', cancelledAt: new Date() } }
  );
  return { cancelledCount: res.modifiedCount || 0 };
}

export function formatCustomsDocSummary(doc) {
  if (!doc) return null;
  return {
    docNumber: doc.docNumber,
    sha256Hash: doc.sha256Hash,
    publicKeyFingerprint: doc.publicKeyFingerprint,
    verifyPath: doc.verifyPath
  };
}

/**
 * Evaluates full post-checkout completeness across ALL required business steps:
 * document, confirmation email, affiliate attribution (when applicable),
 * purchase EventLog, and buyer notification.
 */
export function evaluatePostCheckoutStatus(order) {
  const post = order?.postCheckout || {};
  const isTrackedFlow = Boolean(post.lastAttemptAt);
  const documentStatus = post.documentStatus || (order?.documentNumber ? 'ready' : 'pending');
  const emailStatus = post.emailStatus || 'ready';
  const affiliateRequired = Boolean(order?.affiliateCode);
  const affiliateRecorded = !affiliateRequired || !isTrackedFlow || post.affiliateRecorded === true;
  const purchaseEventRecorded = !isTrackedFlow || post.purchaseEventRecorded === true;
  const notificationSent = !isTrackedFlow || post.notificationSent === true;
  const cancelled = order?.status === 'cancelled' || Boolean(order?.cancelledAt);

  const complete =
    !cancelled &&
    documentStatus === 'ready' &&
    emailStatus === 'ready' &&
    affiliateRecorded &&
    purchaseEventRecorded &&
    notificationSent;

  return {
    complete,
    cancelled,
    documentStatus,
    emailStatus,
    affiliateRecorded,
    purchaseEventRecorded,
    notificationSent,
    needsRetry: !cancelled && !complete,
    lastError: post.lastError || ''
  };
}

/**
 * Idempotently completes (or recovers) all post-order side effects after an Order is persisted:
 * 1. Guards against cancelled orders (never records affiliate/events/emails for cancelled orders)
 * 2. Affiliate partner conversion & commission (at most once)
 * 3. RSA-2048 CustomsDocument creation & linking onto Order (at most once)
 * 4. Order confirmation timezone EmailCampaign (atomic upsert + unique index, at most once per order)
 * 5. Purchase EventLog (at most once, explicitly tagged hasShippingQuote=true)
 * 6. Buyer Notification + Realtime broadcast (at most once)
 */
export async function completeOrderPostActions(orderId, { actor = null, ip = '127.0.0.1', failStage = '', testGate = '' } = {}) {
  return withOrderLifecycleLock(orderId, async () => {
    const order = await Order.findById(orderId);
    if (!order) return null;

    // BUG-01 guard: NEVER run post-checkout side effects on a cancelled order!
    if (order.status === 'cancelled' || order.cancelledAt) {
      await cancelScheduledOrderConfirmationEmails(order.orderNumber).catch(() => {});
      const leanCancelled = order.toObject();
      return {
        order: leanCancelled,
        customsDocument: null,
        scheduledEmail: null,
        cancelled: true,
        postCheckoutStatus: {
          ...evaluatePostCheckoutStatus(leanCancelled),
          lastError: 'Order is cancelled; post-checkout actions skipped.'
        }
      };
    }

    const activeFailStage = isTestHookEnabled() ? failStage : '';
    const post = order.postCheckout || {};
    const language = post.language || 'en';
    const sessionId = post.sessionId || 'live-session';
    const errors = [];

    // Controlled test failure immediately after Order.create (before any post-order step runs)
    if (activeFailStage === 'after_order_create') {
      await Order.updateOne(
        { _id: order._id },
        {
          $set: {
            'postCheckout.documentStatus': order.documentId ? 'ready' : 'failed',
            'postCheckout.emailStatus': 'failed',
            'postCheckout.lastError': 'Simulated failure immediately after order creation',
            'postCheckout.lastAttemptAt': new Date()
          },
          $inc: { 'postCheckout.retryCount': 1 }
        }
      );
      console.warn(`[CheckoutRecovery] [${order.orderNumber}] Simulated after_order_create failure`);
      const fresh = await Order.findById(order._id).lean();
      return {
        order: fresh,
        customsDocument: null,
        scheduledEmail: null,
        postCheckoutStatus: evaluatePostCheckoutStatus(fresh)
      };
    }

    // 1. Affiliate Partner attribution (atomic at-most-once claim, skips if order was cancelled concurrently)
    if (order.affiliateCode && !post.affiliateRecorded) {
      try {
        if (activeFailStage === 'affiliate_record') {
          throw new Error('Simulated failure while recording affiliate commission');
        }
        const claimed = await Order.findOneAndUpdate(
          {
            _id: order._id,
            status: { $ne: 'cancelled' },
            'postCheckout.affiliateRecorded': { $ne: true }
          },
          { $set: { 'postCheckout.affiliateRecorded': true } }
        );
        if (claimed) {
          await AffiliatePartner.updateOne(
            { code: order.affiliateCode },
            {
              $inc: {
                conversions: 1,
                revenueUSD: order.subtotalUSD,
                commissionUSD: order.affiliateCommissionUSD || 0
              }
            }
          );
        }
      } catch (err) {
        await Order.updateOne({ _id: order._id }, { $set: { 'postCheckout.affiliateRecorded': false } }).catch(() => {});
        errors.push(`affiliate:${err.message}`);
        console.error(`[CheckoutRecovery] [${order.orderNumber}] Affiliate step failed:`, err.message);
      }
    }

    // 2. RSA-2048 Signed Customs Document (creation + linking recovery)
    let customsDoc = null;
    try {
      customsDoc = await CustomsDocument.findOne({ orderId: order._id });
      const hadLinkedDoc = Boolean(order.documentId && order.documentNumber);

      if (!customsDoc) {
        if (activeFailStage === 'document_sign') {
          throw new Error('Simulated failure while signing customs document');
        }
        customsDoc = await createSignedCustomsDocument(order);
      }

      if (activeFailStage === 'document_link') {
        throw new Error('Simulated failure while linking customs document to order');
      }

      if (!hadLinkedDoc || order.postCheckout?.documentStatus !== 'ready') {
        await Order.updateOne(
          { _id: order._id, status: { $ne: 'cancelled' } },
          {
            $set: {
              documentId: customsDoc._id,
              documentNumber: customsDoc.docNumber,
              'postCheckout.documentStatus': 'ready'
            }
          }
        );
        order.documentId = customsDoc._id;
        order.documentNumber = customsDoc.docNumber;

        if (!hadLinkedDoc) {
          await recordAudit({
            action: 'DOCUMENT_SIGNED',
            severity: 'info',
            actor,
            ip,
            country: order.destinationCountry,
            resource: customsDoc.docNumber,
            details: {
              orderNumber: order.orderNumber,
              totalUSD: order.totalUSD,
              sha256Prefix: customsDoc.sha256Hash.slice(0, 16)
            }
          });
        }
      }
    } catch (err) {
      customsDoc = null;
      errors.push(`document:${err.message}`);
      await Order.updateOne(
        { _id: order._id },
        { $set: { 'postCheckout.documentStatus': 'failed' } }
      ).catch(() => {});
      console.error(`[CheckoutRecovery] [${order.orderNumber}] Document step failed:`, err.message);
    }

    // 3. Timezone-Aware Order Confirmation Email (atomic upsert + unique index -> at most 1 per order)
    let scheduledEmail = null;
    try {
      if (activeFailStage === 'email_schedule') {
        throw new Error('Simulated failure while scheduling order confirmation email');
      }
      if (activeFailStage === 'email_delay') {
        await new Promise((r) => setTimeout(r, 100));
      }
      if (testGate) {
        await waitOnTestGate(testGate);
      }
      // Re-verify order has not been cancelled before writing confirmation email
      const latestStatusDoc = await Order.findById(order._id).select('status').lean();
      if (latestStatusDoc?.status === 'cancelled') {
        await cancelScheduledOrderConfirmationEmails(order.orderNumber).catch(() => {});
        const leanCancelled = await Order.findById(order._id).lean();
        return {
          order: leanCancelled,
          customsDocument: null,
          scheduledEmail: null,
          cancelled: true,
          postCheckoutStatus: {
            ...evaluatePostCheckoutStatus(leanCancelled),
            lastError: 'Order is cancelled; post-checkout actions skipped.'
          }
        };
      }
      scheduledEmail = await scheduleTimezoneEmail({
        campaignName: `Order Confirmation (${order.destinationCountry})`,
        triggerType: 'order_confirmation',
        recipientEmail: order.buyerEmail,
        recipientName: order.buyerName,
        country: order.destinationCountry,
        timezone: order.buyerTimezone || 'America/New_York',
        language,
        targetLocalHour: 9,
        targetLocalMinute: 30,
        order,
        utmCampaign: order.utm?.campaign || 'organic'
      });

      await Order.updateOne(
        { _id: order._id },
        { $set: { 'postCheckout.emailStatus': 'ready' } }
      );
    } catch (err) {
      scheduledEmail = null;
      errors.push(`email:${err.message}`);
      await Order.updateOne(
        { _id: order._id },
        { $set: { 'postCheckout.emailStatus': 'failed' } }
      ).catch(() => {});
      console.error(`[CheckoutRecovery] [${order.orderNumber}] Email step failed:`, err.message);
    }

    // 4. Purchase EventLog (at most once; records hasShippingQuote=true so 0% free-shipping quotes count accurately)
    if (!post.purchaseEventRecorded) {
      try {
        if (activeFailStage === 'purchase_event') {
          throw new Error('Simulated failure while recording purchase event');
        }
        const claimed = await Order.findOneAndUpdate(
          {
            _id: order._id,
            status: { $ne: 'cancelled' },
            'postCheckout.purchaseEventRecorded': { $ne: true }
          },
          { $set: { 'postCheckout.purchaseEventRecorded': true } }
        );
        if (claimed) {
          await EventLog.create({
            sessionId,
            userId: order.userId,
            eventType: 'purchase',
            path: `/${language}/checkout`,
            category: order.items?.[0]?.category || 'handicrafts',
            country: order.destinationCountry,
            currency: order.currency,
            cartValueUSD: order.subtotalUSD,
            shippingFeeUSD: order.shippingFeeUSD,
            shippingRatio: order.shippingToOrderRatio,
            hasShippingQuote: true,
            utmSource: order.utm?.source || 'direct',
            utmMedium: order.utm?.medium || 'none',
            utmCampaign: order.utm?.campaign || 'organic',
            deviceType: 'desktop',
            ip
          });
        }
      } catch (err) {
        await Order.updateOne({ _id: order._id }, { $set: { 'postCheckout.purchaseEventRecorded': false } }).catch(() => {});
        errors.push(`event:${err.message}`);
        console.error(`[CheckoutRecovery] [${order.orderNumber}] EventLog step failed:`, err.message);
      }
    }

    // 5. Buyer Notification (dedupeKey-protected, flag set ONLY after DB write succeeds) + non-fatal Realtime Push
    if (!post.notificationSent) {
      try {
        if (activeFailStage === 'notification_send') {
          throw new Error('Simulated failure while sending buyer notification');
        }
        const statusNow = await Order.findById(order._id).select('status').lean();
        if (statusNow?.status === 'cancelled') {
          throw new Error('Order cancelled before notification write');
        }

        const docText = customsDoc
          ? `Hóa đơn ${customsDoc.docNumber} đã được ký số RSA-2048.`
          : 'Chứng từ hải quan đang được hệ thống hoàn tất tự động.';
        const buyerLang = order.postCheckout?.language === 'vi' ? 'vi' : 'en';
        const notifDoc = await createNotification({
          userId: order.userId,
          type: 'order',
          title: `Đặt hàng thành công: ${order.orderNumber}`,
          message: `${docText} Dự kiến giao tới ${order.destinationCountry}.`,
          link: `/${buyerLang}/orders?order=${order.orderNumber}`,
          dedupeKey: `order-placed:${order.orderNumber}`,
          simulateWriteError: activeFailStage === 'notification_db_null'
        });

        if (!notifDoc || !notifDoc._id) {
          throw new Error('Notification persistence returned null');
        }

        if (activeFailStage === 'notification_flag_fail') {
          throw new Error('Simulated failure before persisting notificationSent flag');
        }

        await Order.updateOne(
          { _id: order._id, status: { $ne: 'cancelled' } },
          { $set: { 'postCheckout.notificationSent': true } }
        );

        // Best-effort new-order notification to each involved workshop
        const sellerIds = [...new Set((order.items || []).map((it) => String(it.sellerId)).filter(Boolean))];
        await Promise.allSettled(
          sellerIds.map((sid) => createNotification({
            userId: sid,
            type: 'order',
            title: `Đơn hàng mới · ${order.orderNumber}`,
            message: `Có đơn xuất khẩu mới đi ${order.destinationCountry}. Vui lòng kiểm tra và đóng gói.`,
            link: '/seller/orders',
            dedupeKey: `order-placed-seller:${order.orderNumber}:${sid}`
          }))
        );

        // Separate Socket.IO broadcast so realtime errors never un-mark persisted notification
        try {
          emitRealtime('order:created', {
            orderNumber: order.orderNumber,
            buyerName: order.buyerName,
            destinationCountry: order.destinationCountry,
            totalUSD: order.totalUSD,
            totalLocal: order.totalLocal,
            currency: order.currency,
            carrier: order.carrier,
            documentNumber: customsDoc?.docNumber || '',
            utmSource: order.utm?.source || 'direct'
          });
        } catch (rtErr) {
          console.warn(`[CheckoutRecovery] [${order.orderNumber}] Realtime emit skipped:`, rtErr.message);
        }
      } catch (err) {
        errors.push(`notification:${err.message}`);
        console.error(`[CheckoutRecovery] [${order.orderNumber}] Notification step failed:`, err.message);
      }
    }

    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          'postCheckout.lastError': errors.join('; ').slice(0, 600),
          'postCheckout.lastAttemptAt': new Date()
        },
        $inc: { 'postCheckout.retryCount': 1 }
      }
    ).catch(() => {});

    const freshOrder = await Order.findById(order._id).lean();
    const postCheckoutStatus = evaluatePostCheckoutStatus(freshOrder);

    return {
      order: freshOrder,
      customsDocument: postCheckoutStatus.documentStatus === 'ready' && customsDoc ? formatCustomsDocSummary(customsDoc) : null,
      scheduledEmail: scheduledEmail
        ? {
            id: scheduledEmail._id,
            timezone: scheduledEmail.timezone,
            scheduledLocalDisplay: scheduledEmail.scheduledLocalDisplay
          }
        : null,
      postCheckoutStatus
    };
  });
}

export async function recoverPendingPostCheckoutOrders(limit = 20) {
  await recoverCancellations(limit);
  await cancelOrphanedCancelledOrderEmails(50).catch((err) => {
    console.error('[CheckoutRecovery] Orphaned cancelled email cleanup error:', err.message);
  });

  const pendingOrders = await Order.find({
    status: { $ne: 'cancelled' },
    cancelledAt: null,
    'postCheckout.lastAttemptAt': { $ne: null },
    'postCheckout.retryCount': { $lt: 10 },
    $or: [
      { 'postCheckout.documentStatus': { $in: ['pending', 'failed'] } },
      { 'postCheckout.emailStatus': { $in: ['pending', 'failed'] } },
      { 'postCheckout.purchaseEventRecorded': { $ne: true } },
      { 'postCheckout.notificationSent': { $ne: true } },
      { affiliateCode: { $gt: '' }, 'postCheckout.affiliateRecorded': { $ne: true } }
    ]
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .select('_id orderNumber')
    .lean();

  let recovered = 0;
  for (const item of pendingOrders) {
    const result = await completeOrderPostActions(item._id);
    if (result?.postCheckoutStatus?.complete) {
      recovered += 1;
      console.log(`[CheckoutRecovery] Recovered post-checkout actions for ${item.orderNumber}`);
    }
  }
  return { checked: pendingOrders.length, recovered };
}
