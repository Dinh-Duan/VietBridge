import express from 'express';
import CountryConfig from '../models/CountryConfig.js';
import Voucher from '../models/Voucher.js';
import { getExchangeRates } from '../services/exchangeRateService.js';
import { calculateLandedCost } from '../services/landedCostService.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';

const router = express.Router();

router.get('/exchange-rates', async (req, res) => {
  try {
    const force = req.query.force === 'true';
    const fx = await getExchangeRates(force);
    res.json(fx);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/countries', async (_req, res) => {
  try {
    const countries = await CountryConfig.find().sort({ code: 1 }).lean();
    res.json({ countries });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.put('/countries/:code', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const code = String(req.params.code).toUpperCase();
    const updated = await CountryConfig.findOneAndUpdate(
      { code },
      {
        ...(req.body.deMinimisUSD !== undefined ? { deMinimisUSD: Number(req.body.deMinimisUSD) } : {}),
        ...(req.body.vatRate !== undefined ? { vatRate: Number(req.body.vatRate) } : {}),
        ...(req.body.freeShippingThresholdUSD !== undefined
          ? { freeShippingThresholdUSD: Number(req.body.freeShippingThresholdUSD) }
          : {})
      },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Country config not found' });

    await recordAudit({
      action: 'ADMIN_CONFIG_UPDATED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: code,
      resource: `PUT /api/pricing/countries/${code}`,
      details: req.body
    });

    res.json({ country: updated });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.post('/estimate', async (req, res) => {
  try {
    const quote = await calculateLandedCost({...req.body, buyerId:null});
    res.json(quote);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/vouchers', async (_req, res) => {
  const vouchers = await Voucher.find({ isActive: true, expiresAt: { $gt: new Date() } }).lean();
  res.json({ vouchers });
});

router.get('/vouchers/all', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const vouchers = await Voucher.find().sort({ createdAt: -1 }).lean();
    res.json({ vouchers });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/vouchers', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const v = await Voucher.create({
      code: String(req.body.code).toUpperCase().trim(),
      description: req.body.description || { vi: req.body.code, en: req.body.code },
      discountType: req.body.discountType || 'percent',
      discountValue: Number(req.body.discountValue ?? 10),
      minOrderUSD: Number(req.body.minOrderUSD || 0),
      applicableCountries: Array.isArray(req.body.applicableCountries)
        ? req.body.applicableCountries.map((c) => String(c).toUpperCase().trim()).filter(Boolean)
        : [],
      utmCampaign: req.body.utmCampaign || '',
      maxUses: Number(req.body.maxUses || 1000),
      expiresAt: req.body.expiresAt ? new Date(req.body.expiresAt) : new Date(Date.now() + 90 * 86400000)
    });
    await recordAudit({
      action: 'VOUCHER_CREATED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: 'VN',
      resource: v.code,
      details: { discountType: v.discountType, discountValue: v.discountValue, minOrderUSD: v.minOrderUSD }
    });
    res.status(201).json({ voucher: v });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.patch('/vouchers/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const patch = {};
    if (req.body.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);
    if (req.body.discountValue !== undefined) patch.discountValue = Number(req.body.discountValue);
    if (req.body.minOrderUSD !== undefined) patch.minOrderUSD = Number(req.body.minOrderUSD);
    if (req.body.maxUses !== undefined) patch.maxUses = Number(req.body.maxUses);
    if (req.body.expiresAt) patch.expiresAt = new Date(req.body.expiresAt);
    if (req.body.applicableCountries !== undefined && Array.isArray(req.body.applicableCountries)) {
      patch.applicableCountries = req.body.applicableCountries
        .map((c) => String(c).toUpperCase().trim())
        .filter(Boolean);
    }

    const updated = await Voucher.findByIdAndUpdate(req.params.id, patch, { new: true });
    if (!updated) return res.status(404).json({ message: 'Voucher not found' });

    await recordAudit({
      action: 'VOUCHER_UPDATED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: 'VN',
      resource: updated.code,
      details: patch
    });

    res.json({ voucher: updated });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
