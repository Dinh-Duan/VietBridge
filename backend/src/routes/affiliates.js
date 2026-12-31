import crypto from 'node:crypto';
import Order from '../models/Order.js';
import {getRefundedCentsByOrderIds, toCents, fromCents} from '../services/settlementService.js';
import express from 'express';
import AffiliatePartner from '../models/AffiliatePartner.js';
import AffiliateClick from '../models/AffiliateClick.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';
import { emitRealtime } from '../services/realtimeService.js';

const router = express.Router();
const FRAUD_WINDOW_MS = 10 * 60 * 1000;
const FRAUD_CLICK_THRESHOLD = 5;

function hashIp(ip) {
  return crypto.createHash('sha256').update(String(ip || 'unknown')).digest('hex').slice(0, 24);
}

// Public referral click tracking with anti-click-fraud detection
router.post('/track', async (req, res) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    if (!code) return res.status(400).json({ message: 'Affiliate code is required.' });

    const partner = await AffiliatePartner.findOne({ code, isActive: true });
    if (!partner) {
      return res.status(404).json({ message: 'Affiliate partner not found or inactive.' });
    }

    const ipHash = hashIp(req.ip);
    const windowStart = new Date(Date.now() - FRAUD_WINDOW_MS);
    const recentClicks = await AffiliateClick.countDocuments({
      partnerCode: code,
      ipHash,
      createdAt: { $gte: windowStart }
    });

    const isSuspicious = recentClicks >= FRAUD_CLICK_THRESHOLD;
    const click = await AffiliateClick.create({
      partnerCode: code,
      ipHash,
      sessionId: String(req.body.sessionId || 'anon').slice(0, 80),
      landingPath: String(req.body.landingPath || '/').slice(0, 200),
      isSuspicious
    });

    if (isSuspicious) {
      await AffiliatePartner.updateOne({ _id: partner._id }, { $inc: { suspiciousClicks: 1 } });
      await recordAudit({
        action: 'AFFILIATE_CLICK_FRAUD',
        severity: 'warn',
        ip: req.ip,
        country: partner.country,
        resource: `REF:${code}`,
        details: { partnerCode: code, ipHash, recentClicks10m: recentClicks + 1 }
      });
      emitRealtime('security:alert', {
        type: 'AFFILIATE_CLICK_FRAUD',
        partnerCode: code,
        recentClicks: recentClicks + 1
      });
    } else {
      await AffiliatePartner.updateOne({ _id: partner._id }, { $inc: { totalClicks: 1 } });
    }

    res.status(201).json({
      ok: true,
      clickId: click._id,
      partnerCode: code,
      isSuspicious,
      recentClicks10m: recentClicks + 1
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: list partners, recent clicks & fraud summary
router.get('/', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const [partners, recentClicks] = await Promise.all([
      AffiliatePartner.find().sort({ revenueUSD: -1, createdAt: -1 }).lean(),
      AffiliateClick.find().sort({ createdAt: -1 }).limit(30).lean()
    ]);

    // Keep historical gross counters, derive eligible credits from the refund ledger.
    const credited = await Order.find({affiliateCode:{$gt:''}, 'postCheckout.affiliateRecorded':true})
      .select('status subtotalUSD totalUSD affiliateCode affiliateCommissionUSD').lean();
    const refunds = await getRefundedCentsByOrderIds(credited.map(o => o._id));
    const byCode = new Map(partners.map(p => {
      p.gross = { conversions:p.conversions, revenueUSD:p.revenueUSD, commissionUSD:p.commissionUSD };
      return [p.code,p];
    }));
    for (const o of credited) {
      const p = byCode.get(o.affiliateCode);
      if (!p) continue;
      const ratio = o.status === 'cancelled' ? 1 :
        Math.min(1, (refunds.get(String(o._id)) || 0) / Math.max(1,toCents(o.totalUSD)));
      if (ratio === 1) p.conversions = Math.max(0, p.conversions - 1);
      p.revenueUSD = fromCents(Math.max(0,toCents(p.revenueUSD) - Math.round(toCents(o.subtotalUSD)*ratio)));
      p.commissionUSD = fromCents(Math.max(0,toCents(p.commissionUSD) - Math.round(toCents(o.affiliateCommissionUSD)*ratio)));
    }
    partners.sort((x,y)=>y.revenueUSD-x.revenueUSD);

    const summary = partners.reduce(
      (acc, p) => ({
        totalPartners: acc.totalPartners + 1,
        totalClicks: acc.totalClicks + (p.totalClicks || 0),
        suspiciousClicks: acc.suspiciousClicks + (p.suspiciousClicks || 0),
        conversions: acc.conversions + (p.conversions || 0),
        revenueUSD: Number((acc.revenueUSD + (p.revenueUSD || 0)).toFixed(2)),
        commissionUSD: Number((acc.commissionUSD + (p.commissionUSD || 0)).toFixed(2))
      }),
      { totalPartners: 0, totalClicks: 0, suspiciousClicks: 0, conversions: 0, revenueUSD: 0, commissionUSD: 0 }
    );

    res.json({ partners, recentClicks, summary });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin: create affiliate partner
router.post('/', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const name = String(req.body.name || '').trim();
    if (!code || !name) {
      return res.status(400).json({ message: 'Partner code and name are required.' });
    }
    const partner = await AffiliatePartner.create({
      code,
      name,
      channel: req.body.channel || 'social',
      country: String(req.body.country || 'US').toUpperCase(),
      commissionRate: Math.min(0.5, Math.max(0.01, Number(req.body.commissionRate ?? 0.08)))
    });
    await recordAudit({
      action: 'AFFILIATE_PARTNER_CREATED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: partner.country,
      resource: partner.code,
      details: { name: partner.name, commissionRate: partner.commissionRate }
    });
    res.status(201).json({ partner });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin: update partner status / commission
router.patch('/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const patch = {};
    if (req.body.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);
    if (req.body.commissionRate !== undefined) {
      patch.commissionRate = Math.min(0.5, Math.max(0.01, Number(req.body.commissionRate)));
    }
    if (req.body.name) patch.name = String(req.body.name).trim();
    if (req.body.channel) patch.channel = String(req.body.channel).trim();

    const partner = await AffiliatePartner.findByIdAndUpdate(req.params.id, patch, { new: true });
    if (!partner) return res.status(404).json({ message: 'Affiliate partner not found.' });

    res.json({ partner });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
