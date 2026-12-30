import { DateTime } from 'luxon';
import EmailCampaign from '../models/EmailCampaign.js';

/**
 * Calculates the next optimal local sending time (e.g., 09:30 AM in the customer's IANA timezone)
 * and converts it accurately to UTC for scheduling.
 */
export function computeTimezoneSchedule(timezone = 'America/New_York', targetHour = 9, targetMinute = 30) {
  let zone = timezone;
  let nowLocal = DateTime.now().setZone(zone);
  if (!nowLocal.isValid) {
    zone = 'UTC';
    nowLocal = DateTime.now().setZone('UTC');
  }

  let scheduledLocal = nowLocal.set({ hour: targetHour, minute: targetMinute, second: 0, millisecond: 0 });
  if (scheduledLocal <= nowLocal.plus({ minutes: 5 })) {
    scheduledLocal = scheduledLocal.plus({ days: 1 });
  }

  return {
    timezone: zone,
    scheduledLocalDisplay: `${scheduledLocal.toFormat('yyyy-MM-dd HH:mm')} (${scheduledLocal.zoneName}, UTC${scheduledLocal.toFormat('ZZ')})`,
    scheduledUtcAt: scheduledLocal.toUTC().toJSDate(),
    currentLocalTime: nowLocal.toFormat('yyyy-MM-dd HH:mm')
  };
}

export function buildEmailHtml({ triggerType, recipientName, language = 'en', order, country, voucherCode }) {
  const isVi = language === 'vi';

  if (triggerType === 'order_confirmation' && order) {
    const hasDoc = Boolean(order.documentNumber);
    const subject = isVi
      ? (hasDoc
        ? `[VietBridge Export] Xác nhận đơn xuất khẩu ${order.orderNumber} & Chứng từ Hải quan ký số`
        : `[VietBridge Export] Xác nhận đơn xuất khẩu ${order.orderNumber} (Đang hoàn tất chứng từ)`)
      : (hasDoc
        ? `[VietBridge Export] Export Order ${order.orderNumber} Confirmed + Signed Customs Invoice`
        : `[VietBridge Export] Export Order ${order.orderNumber} Confirmed (Finalizing Customs Documents)`);
    const introParagraph = isVi
      ? (hasDoc
        ? `Đơn hàng <strong>${order.orderNumber}</strong> giao tới <strong>${order.destinationCountry}</strong> đã được thanh toán và ký số bộ chứng từ hải quan (Commercial Invoice & Packing List).`
        : `Đơn hàng <strong>${order.orderNumber}</strong> giao tới <strong>${order.destinationCountry}</strong> đã được ghi nhận thanh toán. Bộ chứng từ hải quan ký số RSA-2048 đang được hệ thống tự động hoàn tất và sẽ hiển thị trong trang Đơn hàng của bạn.`)
      : (hasDoc
        ? `Your order <strong>${order.orderNumber}</strong> shipping to <strong>${order.destinationCountry}</strong> is confirmed and your RSA-2048 signed Commercial Invoice & Packing List are ready.`
        : `Your order <strong>${order.orderNumber}</strong> shipping to <strong>${order.destinationCountry}</strong> is confirmed. Your RSA-2048 signed Commercial Invoice & Packing List are being finalized automatically and will appear shortly in your Orders page.`);
    const certLine = hasDoc
      ? `<strong>${isVi ? 'Chứng từ Hải quan:' : 'Customs Certificate:'}</strong> ${order.documentNumber}`
      : `<strong>${isVi ? 'Chứng từ Hải quan:' : 'Customs Certificate:'}</strong> ${isVi ? 'Đang tạo tự động…' : 'Generating automatically…'}`;
    const htmlBody = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
        <div style="background:#0f3f31;color:#fff;padding:24px">
          <h2 style="margin:0;font-size:20px">VietBridge Export Hub</h2>
          <p style="margin:6px 0 0;color:#aee2cb;font-size:13px">${isVi ? 'Xác nhận đơn hàng xuất khẩu xuyên biên giới' : 'Cross-Border Micro-Export Order Confirmation'}</p>
        </div>
        <div style="padding:24px;color:#1e293b">
          <p>${isVi ? `Xin chào ${recipientName},` : `Hello ${recipientName},`}</p>
          <p>${introParagraph}</p>
          <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px">
            <tr><td style="padding:6px 0;color:#64748b">Subtotal</td><td style="text-align:right">$${order.subtotalUSD.toFixed(2)}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b">International Freight (${order.carrierName})</td><td style="text-align:right">$${order.shippingFeeUSD.toFixed(2)}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b">Estimated Duty & VAT (${order.incoterms})</td><td style="text-align:right">$${(order.importDutyUSD + order.vatUSD).toFixed(2)}</td></tr>
            <tr style="border-top:2px solid #0f3f31;font-weight:bold"><td style="padding:10px 0">Total Landed Cost</td><td style="text-align:right">$${order.totalUSD.toFixed(2)} (${order.totalLocal.toLocaleString()} ${order.currency})</td></tr>
          </table>
          <p style="font-size:13px;color:#167758">${certLine}</p>
        </div>
      </div>`;
    return { subject, htmlBody };
  }

  if (triggerType === 'cart_recovery') {
    const code = voucherCode || 'FREESHIP120';
    const subject = isVi
      ? `[VietBridge] Giỏ hàng xuất khẩu tới ${country} đang chờ bạn — Tặng mã giảm phí ship ${code}`
      : `[VietBridge] Your Vietnamese Craft Cart to ${country} is Waiting — Save on Shipping with ${code}`;
    const htmlBody = `
      <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
        <div style="background:#0f3f31;color:#fff;padding:24px">
          <h2 style="margin:0;font-size:20px">VietBridge Export</h2>
          <p style="margin:6px 0 0;color:#aee2cb;font-size:13px">Sent at your local morning peak window</p>
        </div>
        <div style="padding:24px;color:#1e293b">
          <p>Hi ${recipientName},</p>
          <p>We noticed international shipping fees to <strong>${country}</strong> held you back. Use voucher <strong style="color:#167758;font-size:16px">${code}</strong> or add a lightweight silk/coffee item to maximize your air-freight bracket with zero extra shipping cost!</p>
        </div>
      </div>`;
    return { subject, htmlBody };
  }

  const subject = isVi
    ? `[VietBridge Export] Bộ sưu tập Thủ công & Đặc sản Việt Nam xuất khẩu tới ${country}`
    : `[VietBridge Export] Authentic Vietnamese Artisans — Direct DDP Delivery to ${country}`;
  const htmlBody = `
    <div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
      <div style="background:#0f3f31;color:#fff;padding:24px">
        <h2 style="margin:0;font-size:20px">VietBridge Seasonal Export Showcase</h2>
      </div>
      <div style="padding:24px;color:#1e293b">
        <p>Hi ${recipientName},</p>
        <p>Explore handwoven Phu Vinh rattan, Bat Trang ceramics, and Cau Dat specialty coffee shipped directly from Vietnam to <strong>${country}</strong> with transparent duties and RSA-signed customs invoices.</p>
      </div>
    </div>`;
  return { subject, htmlBody };
}

export async function scheduleTimezoneEmail({
  campaignName,
  triggerType,
  recipientEmail,
  recipientName,
  country = 'US',
  timezone = 'America/New_York',
  language = 'en',
  targetLocalHour = 9,
  targetLocalMinute = 30,
  order = null,
  voucherCode = '',
  utmCampaign = 'timezone_email',
  isTimezoneOptimized = true
}) {
  const schedule = computeTimezoneSchedule(timezone, targetLocalHour, targetLocalMinute);
  const { subject, htmlBody } = buildEmailHtml({
    triggerType,
    recipientName,
    language,
    order,
    country,
    voucherCode
  });

  const docData = {
    campaignName,
    triggerType,
    recipientEmail,
    recipientName,
    country: String(country).toUpperCase(),
    timezone: schedule.timezone,
    language,
    targetLocalHour,
    targetLocalMinute,
    scheduledLocalDisplay: schedule.scheduledLocalDisplay,
    scheduledUtcAt: schedule.scheduledUtcAt,
    status: 'scheduled',
    isTimezoneOptimized,
    subject,
    htmlBody,
    orderNumber: order?.orderNumber || '',
    utmCampaign
  };

  if (triggerType === 'order_confirmation' && docData.orderNumber) {
    try {
      const record = await EmailCampaign.findOneAndUpdate(
        { orderNumber: docData.orderNumber, triggerType: 'order_confirmation' },
        { $setOnInsert: docData },
        { upsert: true, new: true }
      );
      if (
        record &&
        record.status === 'scheduled' &&
        order?.documentNumber &&
        !String(record.htmlBody || '').includes(order.documentNumber)
      ) {
        record.subject = subject;
        record.htmlBody = htmlBody;
        await record.save();
      }
      return record;
    } catch (err) {
      if (err?.code === 11000) {
        return EmailCampaign.findOne({ orderNumber: docData.orderNumber, triggerType: 'order_confirmation' });
      }
      throw err;
    }
  }

  const record = await EmailCampaign.create(docData);
  return record;
}
