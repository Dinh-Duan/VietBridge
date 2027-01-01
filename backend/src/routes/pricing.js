import express from 'express';
import mongoose from 'mongoose';
import CountryConfig from '../models/CountryConfig.js';
import Order from '../models/Order.js';
import Voucher from '../models/Voucher.js';
import { getExchangeRates } from '../services/exchangeRateService.js';
import { calculateLandedCost } from '../services/landedCostService.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';

const router = express.Router();
const ALLOWED_DISCOUNT_TYPES = new Set(['percent', 'fixed_usd', 'free_shipping']);
const VOUCHER_CODE_RX = /^[A-Z0-9_-]{3,32}$/;

function parseBoundedNumber(raw, { min, max, label }) {
  if (raw === '' || raw === null || raw === undefined || typeof raw === 'boolean') {
    return { error: `${label} must be a valid number between ${min} and ${max}.` };
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) {
    return { error: `${label} must be a valid number between ${min} and ${max}.` };
  }
  return { value: n };
}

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
    const patch = {};

    if (req.body.deMinimisUSD !== undefined) {
      const r = parseBoundedNumber(req.body.deMinimisUSD, { min: 0, max: 100000, label: 'De Minimis (USD)' });
      if (r.error) return res.status(400).json({ message: r.error });
      patch.deMinimisUSD = Number(r.value.toFixed(2));
    }
    if (req.body.vatRate !== undefined) {
      const r = parseBoundedNumber(req.body.vatRate, { min: 0, max: 1, label: 'VAT/GST rate (0–1)' });
      if (r.error) return res.status(400).json({ message: r.error });
      patch.vatRate = Number(r.value.toFixed(4));
    }
    if (req.body.freeShippingThresholdUSD !== undefined) {
      const r = parseBoundedNumber(req.body.freeShippingThresholdUSD, { min: 0, max: 100000, label: 'Free shipping threshold (USD)' });
      if (r.error) return res.status(400).json({ message: r.error });
      patch.freeShippingThresholdUSD = Number(r.value.toFixed(2));
    }

    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ message: 'No valid configuration fields provided.' });
    }

    const updated = await CountryConfig.findOneAndUpdate(
      { code },
      { $set: patch },
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(404).json({ message: 'Country config not found' });

    await recordAudit({
      action: 'ADMIN_CONFIG_UPDATED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: code,
      resource: `PUT /api/pricing/countries/${code}`,
      details: patch
    });

    res.json({ country: updated });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.post('/estimate', async (req, res) => {
  try {
    const quote = await calculateLandedCost({ ...req.body, buyerId: null });
    res.json(quote);
  } catch (err) {
    if (err.code === 'INSUFFICIENT_STOCK') {
      return res.status(400).json({ error: 'INSUFFICIENT_STOCK', message: err.message, stockIssue: err.stockIssue });
    }
    res.status(400).json({ message: err.message });
  }
});

router.get('/vouchers', optionalAuth, async (req, res) => {
  try {
    const raw = await Voucher.find({
      isActive: true,
      expiresAt: { $gt: new Date() },
      $expr: { $lt: ['$usedCount', '$maxUses'] }
    }).lean();
    if (!req.user) {
      return res.json({ vouchers: raw });
    }
    const perUserCapped = raw.filter((v) => v.maxUsesPerUser > 0).map((v) => v.code);
    let usageMap = new Map();
    if (perUserCapped.length > 0) {
      const agg = await Order.aggregate([
        {
          $match: {
            userId: req.user._id,
            voucherCode: { $in: perUserCapped },
            status: { $ne: 'cancelled' }
          }
        },
        { $group: { _id: '$voucherCode', count: { $sum: 1 } } }
      ]);
      usageMap = new Map(agg.map((a) => [a._id, a.count]));
    }
    const vouchers = raw.filter((v) => !v.maxUsesPerUser || (usageMap.get(v.code) || 0) < v.maxUsesPerUser);
    res.json({ vouchers });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller Shop Vouchers (scoped exclusively to the owning workshop's items)
router.get('/vouchers/seller', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const vouchers = await Voucher.find({ sellerId: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json({ vouchers });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/vouchers/seller', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const code = String(req.body.code || '').toUpperCase().trim();
    if (!VOUCHER_CODE_RX.test(code)) {
      return res.status(400).json({ message: 'Voucher code must be 3–32 characters (A–Z, 0–9, _ or -).' });
    }
    const discountType = String(req.body.discountType || 'percent');
    if (!['percent', 'fixed_usd'].includes(discountType)) {
      return res.status(400).json({ message: 'Shop vouchers support percent or fixed_usd.' });
    }
    const maxVal = discountType === 'percent' ? 80 : 5000;
    const valRes = parseBoundedNumber(req.body.discountValue, { min: 0.01, max: maxVal, label: 'Discount value' });
    if (valRes.error) return res.status(400).json({ message: valRes.error });
    const minRes = parseBoundedNumber(req.body.minOrderUSD ?? 0, { min: 0, max: 50000, label: 'Min order (USD)' });
    if (minRes.error) return res.status(400).json({ message: minRes.error });
    const maxUsesRes = parseBoundedNumber(req.body.maxUses ?? 100, { min: 1, max: 100000, label: 'Max uses' });
    if (maxUsesRes.error || !Number.isInteger(maxUsesRes.value)) {
      return res.status(400).json({ message: 'Max uses must be a whole number >= 1.' });
    }
    const maxPerUserRes = parseBoundedNumber(req.body.maxUsesPerUser ?? 1, { min: 0, max: 100, label: 'Max uses per user' });
    if (maxPerUserRes.error || !Number.isInteger(maxPerUserRes.value)) {
      return res.status(400).json({ message: 'Max uses per user must be a whole number >= 0.' });
    }
    const expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : new Date(Date.now() + 30 * 86400000);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
      return res.status(400).json({ message: 'Expiry date must be in the future.' });
    }
    const shopName = req.user.shopName || req.user.name;
    const v = await Voucher.create({
      code,
      description: {
        vi: String(req.body.description?.vi || `Ưu đãi riêng từ ${shopName}`).trim(),
        en: String(req.body.description?.en || `Shop offer from ${shopName}`).trim()
      },
      discountType,
      discountValue: Number(valRes.value.toFixed(2)),
      minOrderUSD: Number(minRes.value.toFixed(2)),
      maxUses: maxUsesRes.value,
      maxUsesPerUser: maxPerUserRes.value,
      expiresAt,
      sellerId: req.user._id,
      sellerName: shopName
    });
    res.status(201).json({ voucher: v });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'DUPLICATE_VOUCHER',
        message: 'Mã ưu đãi này đã tồn tại / Voucher code already exists.'
      });
    }
    res.status(400).json({ message: err.message });
  }
});

router.patch('/vouchers/seller/:id', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Voucher not found' });
    }
    const patch = {};
    if (req.body.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);
    const updated = await Voucher.findOneAndUpdate(
      { _id: req.params.id, sellerId: req.user._id },
      { $set: patch },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Voucher not found' });
    res.json({ voucher: updated });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/vouchers/all', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const vouchers = await Voucher.find().sort({ createdAt: -1 }).lean();
    res.json({ vouchers });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

async function validateVoucherCountries(rawCountries) {
  if (!Array.isArray(rawCountries)) return { countries: [] };
  const normalized = [...new Set(rawCountries.map((c) => String(c || '').toUpperCase().trim()).filter(Boolean))];
  if (!normalized.length) return { countries: [] };
  const found = await CountryConfig.find({ code: { $in: normalized } }).select('code').lean();
  const validSet = new Set(found.map((c) => c.code));
  const invalid = normalized.filter((c) => !validSet.has(c));
  if (invalid.length > 0) {
    return { error: `Unsupported country code(s): ${invalid.join(', ')}` };
  }
  return { countries: normalized };
}

router.post('/vouchers', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const code = String(req.body.code || '').toUpperCase().trim();
    if (!VOUCHER_CODE_RX.test(code)) {
      return res.status(400).json({ message: 'Voucher code must be 3–32 characters (A–Z, 0–9, _ or -).' });
    }

    const discountType = String(req.body.discountType || 'percent');
    if (!ALLOWED_DISCOUNT_TYPES.has(discountType)) {
      return res.status(400).json({ message: 'Invalid discountType.' });
    }

    let discountValue = 0;
    if (discountType === 'percent') {
      const r = parseBoundedNumber(req.body.discountValue, { min: 0.01, max: 100, label: 'Percent discount value' });
      if (r.error) return res.status(400).json({ message: r.error });
      discountValue = Number(r.value.toFixed(2));
    } else if (discountType === 'fixed_usd') {
      const r = parseBoundedNumber(req.body.discountValue, { min: 0.01, max: 100000, label: 'Fixed USD discount value' });
      if (r.error) return res.status(400).json({ message: r.error });
      discountValue = Number(r.value.toFixed(2));
    }

    const minOrderRes = parseBoundedNumber(req.body.minOrderUSD ?? 0, { min: 0, max: 100000, label: 'Min order (USD)' });
    if (minOrderRes.error) return res.status(400).json({ message: minOrderRes.error });

    const maxUsesRes = parseBoundedNumber(req.body.maxUses ?? 1000, { min: 1, max: 1000000, label: 'Max uses' });
    if (maxUsesRes.error || !Number.isInteger(maxUsesRes.value)) {
      return res.status(400).json({ message: 'Max uses must be a whole number >= 1.' });
    }

    const maxPerUserRes = parseBoundedNumber(req.body.maxUsesPerUser ?? 0, { min: 0, max: 10000, label: 'Max uses per user' });
    if (maxPerUserRes.error || !Number.isInteger(maxPerUserRes.value)) {
      return res.status(400).json({ message: 'Max uses per user must be a whole number >= 0.' });
    }

    const expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : new Date(Date.now() + 90 * 86400000);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date()) {
      return res.status(400).json({ message: 'Expiry date must be a valid future date.' });
    }

    const countryCheck = await validateVoucherCountries(req.body.applicableCountries);
    if (countryCheck.error) return res.status(400).json({ message: countryCheck.error });

    const v = await Voucher.create({
      code,
      description: {
        vi: String(req.body.description?.vi || code).trim(),
        en: String(req.body.description?.en || req.body.description?.vi || code).trim()
      },
      discountType,
      discountValue,
      minOrderUSD: Number(minOrderRes.value.toFixed(2)),
      applicableCountries: countryCheck.countries,
      utmCampaign: String(req.body.utmCampaign || '').trim(),
      maxUses: maxUsesRes.value,
      maxUsesPerUser: maxPerUserRes.value,
      expiresAt
    });
    await recordAudit({
      action: 'VOUCHER_CREATED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: 'VN',
      resource: v.code,
      details: { discountType: v.discountType, discountValue: v.discountValue, minOrderUSD: v.minOrderUSD, maxUses: v.maxUses, maxUsesPerUser: v.maxUsesPerUser }
    });
    res.status(201).json({ voucher: v });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'DUPLICATE_VOUCHER',
        message: 'Mã ưu đãi này đã tồn tại / Voucher code already exists.'
      });
    }
    res.status(400).json({ message: err.message });
  }
});

router.patch('/vouchers/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Voucher not found' });
    }
    const existing = await Voucher.findById(req.params.id).lean();
    if (!existing) return res.status(404).json({ message: 'Voucher not found' });

    const patch = {};
    if (req.body.isActive !== undefined) patch.isActive = Boolean(req.body.isActive);

    const effectiveType = req.body.discountType !== undefined ? String(req.body.discountType) : existing.discountType;
    if (!ALLOWED_DISCOUNT_TYPES.has(effectiveType)) {
      return res.status(400).json({ message: 'Invalid discountType.' });
    }
    if (req.body.discountType !== undefined) patch.discountType = effectiveType;

    if (req.body.discountValue !== undefined || req.body.discountType !== undefined) {
      const rawVal = req.body.discountValue !== undefined ? req.body.discountValue : existing.discountValue;
      if (effectiveType === 'free_shipping') {
        patch.discountValue = 0;
      } else if (effectiveType === 'percent') {
        const r = parseBoundedNumber(rawVal, { min: 0.01, max: 100, label: 'Percent discount value' });
        if (r.error) return res.status(400).json({ message: r.error });
        patch.discountValue = Number(r.value.toFixed(2));
      } else {
        const r = parseBoundedNumber(rawVal, { min: 0.01, max: 100000, label: 'Fixed USD discount value' });
        if (r.error) return res.status(400).json({ message: r.error });
        patch.discountValue = Number(r.value.toFixed(2));
      }
    }

    if (req.body.minOrderUSD !== undefined) {
      const r = parseBoundedNumber(req.body.minOrderUSD, { min: 0, max: 100000, label: 'Min order (USD)' });
      if (r.error) return res.status(400).json({ message: r.error });
      patch.minOrderUSD = Number(r.value.toFixed(2));
    }
    if (req.body.maxUses !== undefined) {
      const minUses = Math.max(1, existing.usedCount || 0);
      const r = parseBoundedNumber(req.body.maxUses, { min: minUses, max: 1000000, label: 'Max uses' });
      if (r.error || !Number.isInteger(r.value)) {
        return res.status(400).json({ message: `Max uses must be a whole number >= ${minUses}.` });
      }
      patch.maxUses = r.value;
    }
    if (req.body.maxUsesPerUser !== undefined) {
      const r = parseBoundedNumber(req.body.maxUsesPerUser, { min: 0, max: 10000, label: 'Max uses per user' });
      if (r.error || !Number.isInteger(r.value)) {
        return res.status(400).json({ message: 'Max uses per user must be a whole number >= 0.' });
      }
      patch.maxUsesPerUser = r.value;
    }
    if (req.body.expiresAt !== undefined && req.body.expiresAt !== '') {
      const d = new Date(req.body.expiresAt);
      if (Number.isNaN(d.getTime())) {
        return res.status(400).json({ message: 'Invalid expiry date.' });
      }
      patch.expiresAt = d;
    }
    if (req.body.applicableCountries !== undefined) {
      const countryCheck = await validateVoucherCountries(req.body.applicableCountries);
      if (countryCheck.error) return res.status(400).json({ message: countryCheck.error });
      patch.applicableCountries = countryCheck.countries;
    }

    const updated = await Voucher.findByIdAndUpdate(
      req.params.id,
      { $set: patch },
      { new: true, runValidators: true }
    );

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
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'DUPLICATE_VOUCHER',
        message: 'Mã ưu đãi này đã tồn tại / Voucher code already exists.'
      });
    }
    res.status(400).json({ message: err.message });
  }
});

export default router;
