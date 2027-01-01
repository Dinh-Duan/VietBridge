import express from 'express';
import mongoose from 'mongoose';
import EventLog from '../models/EventLog.js';
import EmailCampaign from '../models/EmailCampaign.js';
import CountryConfig from '../models/CountryConfig.js';
import User from '../models/User.js';
import Order from '../models/Order.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.js';
import { scheduleTimezoneEmail, computeTimezoneSchedule } from '../services/emailService.js';
import { withOrderLifecycleLock } from '../services/checkoutRecoveryService.js';
import { hasValidShippingQuote, parseShippingRatio } from '../services/analyticsService.js';
import { recordAudit } from '../services/auditService.js';
import { emitRealtime } from '../services/realtimeService.js';

const router = express.Router();

// First-party Event Tracking (measures UTM sources & shipping abandonment)
router.post('/events', optionalAuth, async (req, res) => {
  try {
    const {
      sessionId = 'anon',
      eventType = 'page_view',
      path = '/',
      productId = null,
      category = '',
      country = 'US',
      currency = 'USD',
      cartValueUSD = 0,
      shippingFeeUSD = 0,
      shippingRatio,
      hasShippingQuote,
      utmSource = 'direct',
      utmMedium = 'none',
      utmCampaign = 'organic',
      deviceType = 'desktop'
    } = req.body;

    // Simple bot/click-fraud burst heuristic: > 25 events from same session in 15 seconds
    const recentCount = await EventLog.countDocuments({
      sessionId,
      createdAt: { $gte: new Date(Date.now() - 15000) }
    });
    const isSuspiciousBot = recentCount > 25;

    const numericCart = Number(cartValueUSD) || 0;
    const numericShipFee = Number(shippingFeeUSD) || 0;
    const parsedRatio = parseShippingRatio(shippingRatio);
    const resolvedHasShippingQuote = hasValidShippingQuote({
      eventType, cartValueUSD: numericCart, shippingRatio: parsedRatio, hasShippingQuote
    });

    const ev = await EventLog.create({
      sessionId,
      userId: req.user?._id || null,
      eventType,
      path,
      productId: productId || null,
      category,
      country: String(country).toUpperCase(),
      currency: String(currency).toUpperCase(),
      cartValueUSD: numericCart,
      shippingFeeUSD: numericShipFee,
      shippingRatio: parsedRatio ?? 0,
      hasShippingQuote: resolvedHasShippingQuote,
      utmSource: utmSource || 'direct',
      utmMedium: utmMedium || 'none',
      utmCampaign: utmCampaign || 'organic',
      deviceType,
      ip: req.ip,
      isSuspiciousBot
    });

    if (isSuspiciousBot) {
      await recordAudit({
        action: 'BOT_CLICK_BURST',
        severity: 'critical',
        ip: req.ip,
        country: ev.country,
        resource: ev.path,
        details: { sessionId, recentCount, utmSource: ev.utmSource }
      });
    }

    if (['add_to_cart', 'cart_abandoned', 'begin_checkout'].includes(eventType)) {
      emitRealtime('funnel:event', {
        eventType,
        country: ev.country,
        utmSource: ev.utmSource,
        cartValueUSD: ev.cartValueUSD,
        shippingRatio: ev.shippingRatio
      });
    }

    res.status(201).json({ ok: true, id: ev._id });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// International UTM Landing Pages catalog
router.get('/campaigns', (_req, res) => {
  res.json({
    campaigns: [
      {
        slug: 'us-handicrafts',
        country: 'US',
        currency: 'USD',
        lang: 'en',
        category: 'handicrafts',
        voucherCode: 'WELCOMEUS10',
        utmSource: 'google_ads',
        utmMedium: 'cpc',
        utmCampaign: 'us_craft_q4',
        headline: {
          en: 'Vietnamese handwoven rattan for the US market',
          vi: 'Mây tre đan Việt Nam giao sang Mỹ'
        },
        subheadline: {
          en: 'Discover pieces from Phu Vinh and Quang Nam workshops. Check estimated delivery costs at checkout.',
          vi: 'Khám phá sản phẩm từ xưởng Phú Vinh và Quảng Nam. Xem phí giao hàng ước tính khi thanh toán.'
        }
      },
      {
        slug: 'eu-specialty-coffee',
        country: 'DE',
        currency: 'EUR',
        lang: 'en',
        category: 'coffee_tea',
        voucherCode: 'EUCRAFT15',
        utmSource: 'meta_intl',
        utmMedium: 'paid_social',
        utmCampaign: 'eu_coffee_export',
        headline: {
          en: 'Vietnamese specialty coffee and tea for Germany',
          vi: 'Cà phê và trà đặc sản Việt Nam giao sang Đức'
        },
        subheadline: {
          en: 'Explore Cau Dat coffee and Shan Tuyet tea. Save the offer code for eligible orders.',
          vi: 'Khám phá cà phê Cầu Đất và trà Shan Tuyết. Lưu mã ưu đãi để dùng cho đơn đủ điều kiện.'
        }
      },
      {
        slug: 'jp-artisan-ceramics',
        country: 'JP',
        currency: 'JPY',
        lang: 'en',
        category: 'ceramics',
        voucherCode: 'JPTEA10',
        utmSource: 'pinterest',
        utmMedium: 'social',
        utmCampaign: 'apac_specialty',
        headline: {
          en: 'Ceramics from Bat Trang and Chu Dau for Japan',
          vi: 'Gốm Bát Tràng và Chu Đậu giao sang Nhật'
        },
        subheadline: {
          en: 'Shock-proof export packaging with automated Narita customs documentation & JPY pricing.',
          vi: 'Đóng gói chống sốc chuẩn xuất khẩu, thông quan nhanh tại Narita và niêm yết giá theo Yên Nhật.'
        }
      }
    ]
  });
});

// Admin: List Timezone-aware Email Marketing campaigns + TZ vs Generic stats
router.get('/emails', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const emails = await EmailCampaign.find().sort({ createdAt: -1 }).limit(120).lean();
    const countries = await CountryConfig.find().select('code name timezone').lean();

    // Live timezone clock snapshot for each target market
    const timezoneClocks = countries.map((c) => {
      const s = computeTimezoneSchedule(c.timezone, 9, 30);
      return {
        code: c.code,
        name: c.name,
        timezone: c.timezone,
        currentLocalTime: s.currentLocalTime,
        nextOptimalSendLocal: s.scheduledLocalDisplay,
        nextOptimalSendUtc: s.scheduledUtcAt
      };
    });

    res.json({ emails, timezoneClocks });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin: Create & Schedule a Timezone-Aware Email Campaign across chosen target countries
router.post('/emails/schedule', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const {
      campaignName,
      triggerType = 'seasonal_promo',
      countries,
      targetLocalHour = 9,
      targetLocalMinute = 30,
      voucherCode = 'FREESHIP120',
      language = 'en',
      includeDemoFallback = false
    } = req.body;

    const cleanName = String(campaignName || '').trim();
    if (cleanName.length < 2) {
      return res.status(400).json({ message: 'Campaign name must be at least 2 characters.' });
    }
    if (!['cart_recovery', 'seasonal_promo'].includes(triggerType)) {
      return res.status(400).json({ message: 'Trigger type must be cart_recovery or seasonal_promo.' });
    }
    const targetCountries = Array.isArray(countries)
      ? [...new Set(countries.map((c) => String(c || '').toUpperCase().trim()).filter(Boolean))]
      : [];
    if (targetCountries.length === 0) {
      return res.status(400).json({ message: 'Please select at least one target market.' });
    }
    const hourNum = Number(targetLocalHour);
    const minNum = Number(targetLocalMinute);
    if (!Number.isInteger(hourNum) || hourNum < 0 || hourNum > 23) {
      return res.status(400).json({ message: 'Target local hour must be an integer between 0 and 23.' });
    }
    if (!Number.isInteger(minNum) || minNum < 0 || minNum > 59) {
      return res.status(400).json({ message: 'Target local minute must be an integer between 0 and 59.' });
    }

    const configs = await CountryConfig.find({ code: { $in: targetCountries } }).lean();
    const cfgMap = new Map(configs.map((c) => [c.code, c]));

    const buyers = await User.find({
      role: 'customer',
      isActive: true,
      country: { $in: targetCountries },
      emailMarketingOptIn: true
    }).lean();

    const created = [];
    for (const countryCode of targetCountries) {
      const cfg = cfgMap.get(countryCode);
      if (!cfg) continue;
      const countryBuyers = buyers.filter((b) => b.country === countryCode);
      const targets =
        countryBuyers.length > 0
          ? countryBuyers
          : includeDemoFallback
            ? [{ email: `buyer.${countryCode.toLowerCase()}@vietbridge.test`, name: `${cfg.name.en} Buyer` }]
            : [];

      for (const recipient of targets.slice(0, 2)) {
        const rec = await scheduleTimezoneEmail({
          campaignName: `${cleanName} (${countryCode})`,
          triggerType,
          recipientEmail: recipient.email,
          recipientName: recipient.name,
          country: countryCode,
          timezone: cfg.timezone,
          language,
          targetLocalHour: hourNum,
          targetLocalMinute: minNum,
          voucherCode,
          utmCampaign: 'tz_morning_recovery',
          isTimezoneOptimized: true
        });
        created.push(rec);
      }
    }

    if (created.length === 0) {
      return res.status(400).json({
        error: 'NO_RECIPIENTS',
        message: 'Không có khách hàng đang hoạt động nào bật nhận email ở các thị trường đã chọn.'
      });
    }

    res.status(201).json({ createdCount: created.length, campaigns: created });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: Simulate sending / opening / clicking a scheduled email for live demo (strict forward-only)
router.post('/emails/:id/simulate-send', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Email campaign not found' });
    }
    const email = await EmailCampaign.findById(req.params.id);
    if (!email) return res.status(404).json({ message: 'Email campaign not found' });

    if (email.status === 'cancelled') {
      return res.status(400).json({
        error: 'EMAIL_CANCELLED',
        message: 'Email này đã bị hủy do đơn hàng đã hủy, không thể chuyển trạng thái gửi.'
      });
    }

    const advanceEmail = async () => {
      const fresh = await EmailCampaign.findById(req.params.id);
      if (!fresh) return { status: 404, body: { message: 'Email campaign not found' } };
      if (fresh.status === 'cancelled') {
        return {
          status: 400,
          body: {
            error: 'EMAIL_CANCELLED',
            message: 'Email này đã bị hủy do đơn hàng đã hủy, không thể chuyển trạng thái gửi.'
          }
        };
      }
      if (fresh.status === 'clicked') {
        return {
          status: 409,
          body: {
            error: 'EMAIL_ALREADY_COMPLETED',
            message: 'Email đã đạt bước cuối (clicked), không thể chuyển tiếp.'
          }
        };
      }
      if (fresh.triggerType === 'order_confirmation' && fresh.orderNumber && fresh.status === 'scheduled') {
        const ord = await Order.findOne({ orderNumber: fresh.orderNumber }).select('status').lean();
        if (ord?.status === 'cancelled') {
          fresh.status = 'cancelled';
          fresh.cancelledAt = new Date();
          await fresh.save();
          return {
            status: 400,
            body: {
              error: 'ORDER_CANCELLED',
              message: 'Đơn hàng đã bị hủy — email xác nhận đang chờ đã được hủy tự động.',
              email: fresh
            }
          };
        }
      }

      const nextMap = {
        scheduled: 'sent',
        sent: 'opened',
        opened: 'clicked'
      };
      const expectedNext = nextMap[fresh.status];
      const requested = req.body?.status;
      if (requested !== undefined && requested !== expectedNext) {
        return {
          status: 400,
          body: {
            error: 'INVALID_EMAIL_STATUS',
            message: `Chỉ hỗ trợ chuyển một chiều từ "${fresh.status}" sang "${expectedNext}".`
          }
        };
      }
      fresh.status = expectedNext;
      if (!fresh.sentAt) fresh.sentAt = new Date();
      await fresh.save();
      return { status: 200, body: { email: fresh } };
    };

    if (email.triggerType === 'order_confirmation' && email.orderNumber) {
      const ord = await Order.findOne({ orderNumber: email.orderNumber }).select('_id').lean();
      if (ord) {
        const out = await withOrderLifecycleLock(ord._id, advanceEmail);
        return res.status(out.status).json(out.body);
      }
    }

    const out = await advanceEmail();
    return res.status(out.status).json(out.body);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Public Newsletter opt-in (schedules timezone-aware welcome email)
router.post('/newsletter', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const country = String(req.body.country || 'US').toUpperCase();
    const language = req.body.language === 'vi' ? 'vi' : 'en';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: language === 'vi' ? 'Email không hợp lệ.' : 'Please enter a valid email address.' });
    }

    const countryCfg = await CountryConfig.findOne({ code: country }).lean();
    const timezone = countryCfg?.timezone || 'America/New_York';
    await scheduleTimezoneEmail({
      campaignName: 'Newsletter Welcome',
      triggerType: 'seasonal_promo',
      recipientEmail: email,
      recipientName: email.split('@')[0],
      country,
      timezone,
      language,
      targetLocalHour: 9,
      targetLocalMinute: 30,
      voucherCode: 'WELCOMEUS10',
      utmCampaign: 'newsletter_welcome',
      isTimezoneOptimized: true
    });

    res.status(201).json({
      ok: true,
      message: language === 'vi'
        ? 'Đăng ký thành công! Bạn sẽ nhận ưu đãi theo múi giờ địa phương.'
        : 'Subscribed! You will receive offers timed to your local timezone.'
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
