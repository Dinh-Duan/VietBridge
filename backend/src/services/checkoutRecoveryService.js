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

export function isTestHookEnabled() {
  return process.env.ENABLE_CHECKOUT_TEST_HOOKS === 'true';
}

export function getTestFailStage(req) {
  if (!isTestHookEnabled() || !req) return '';
  return String(req.headers?.['x-test-fail-stage'] || '').trim();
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
 * Idempotently completes (or recovers) all post-order side effects after an Order is persisted:
 * 1. Affiliate partner conversion & commission (at most once)
 * 2. RSA-2048 CustomsDocument creation & linking onto Order (at most once)
 * 3. Order confirmation timezone EmailCampaign (at most once per order)
 * 4. Purchase EventLog (at most once)
 * 5. Buyer Notification + Realtime broadcast (at most once)
 *
 * Never throws for post-order failures so a persisted order is never lost; instead records
 * durable pending/failed state on Order.postCheckout for safe retry/replay/restart recovery.
 */
export async function completeOrderPostActions(orderId, { actor = null, ip = '127.0.0.1', failStage = '' } = {}) {
  let order = await Order.findById(orderId);
  if (!order) return null;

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
      postCheckoutStatus: {
        complete: false,
        documentStatus: fresh.postCheckout?.documentStatus || 'failed',
        emailStatus: fresh.postCheckout?.emailStatus || 'failed',
        needsRetry: true,
        lastError: fresh.postCheckout?.lastError || ''
      }
    };
  }

  // 1. Affiliate Partner attribution (atomic at-most-once claim)
  if (order.affiliateCode && !post.affiliateRecorded) {
    try {
      const claimed = await Order.findOneAndUpdate(
        { _id: order._id, 'postCheckout.affiliateRecorded': { $ne: true } },
        { $set: { 'postCheckout.affiliateRecorded': true } }
      );
      if (claimed) {
        await AffiliatePartner.updateOne(
          { code: order.affiliateCode, isActive: true },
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
        { _id: order._id },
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

  // 3. Timezone-Aware Order Confirmation Email (at most 1 per order)
  let scheduledEmail = null;
  try {
    scheduledEmail = await EmailCampaign.findOne({
      orderNumber: order.orderNumber,
      triggerType: 'order_confirmation'
    });

    if (!scheduledEmail) {
      if (activeFailStage === 'email_schedule') {
        throw new Error('Simulated failure while scheduling order confirmation email');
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
    }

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

  // 4. Purchase EventLog (at most once)
  if (!post.purchaseEventRecorded) {
    try {
      const claimed = await Order.findOneAndUpdate(
        { _id: order._id, 'postCheckout.purchaseEventRecorded': { $ne: true } },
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

  // 5. Buyer Notification + Realtime Push (at most once)
  if (!post.notificationSent) {
    try {
      const claimed = await Order.findOneAndUpdate(
        { _id: order._id, 'postCheckout.notificationSent': { $ne: true } },
        { $set: { 'postCheckout.notificationSent': true } }
      );
      if (claimed) {
        const docText = customsDoc
          ? `Hóa đơn ${customsDoc.docNumber} đã được ký số RSA-2048.`
          : 'Chứng từ hải quan đang được hệ thống hoàn tất tự động.';
        await createNotification({
          userId: order.userId,
          type: 'order',
          title: `Đặt hàng thành công: ${order.orderNumber}`,
          message: `${docText} Dự kiến giao tới ${order.destinationCountry}.`,
          link: `/vi/orders?order=${order.orderNumber}`
        });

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
      }
    } catch (err) {
      await Order.updateOne({ _id: order._id }, { $set: { 'postCheckout.notificationSent': false } }).catch(() => {});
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
  const docStatus = freshOrder.postCheckout?.documentStatus || (freshOrder.documentNumber ? 'ready' : 'pending');
  const emailStatus = freshOrder.postCheckout?.emailStatus || 'ready';
  const complete = docStatus === 'ready' && emailStatus === 'ready';

  return {
    order: freshOrder,
    customsDocument: docStatus === 'ready' && customsDoc ? formatCustomsDocSummary(customsDoc) : null,
    scheduledEmail: scheduledEmail
      ? {
          id: scheduledEmail._id,
          timezone: scheduledEmail.timezone,
          scheduledLocalDisplay: scheduledEmail.scheduledLocalDisplay
        }
      : null,
    postCheckoutStatus: {
      complete,
      documentStatus: docStatus,
      emailStatus,
      needsRetry: !complete,
      lastError: freshOrder.postCheckout?.lastError || ''
    }
  };
}

export async function recoverPendingPostCheckoutOrders(limit = 20) {
  const pendingOrders = await Order.find({
    status: { $ne: 'cancelled' },
    $or: [
      { 'postCheckout.documentStatus': { $in: ['pending', 'failed'] } },
      { 'postCheckout.emailStatus': { $in: ['pending', 'failed'] } }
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
