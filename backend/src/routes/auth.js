import express from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Product from '../models/Product.js';
import WholesaleInquiry from '../models/WholesaleInquiry.js';
import WorkshopApplication from '../models/WorkshopApplication.js';
import { createNotification } from '../services/notificationService.js';
import {
  signAuthToken,
  setAuthCookie,
  clearAuthCookie,
  issueRefreshToken,
  rotateRefreshToken,
  revokeRefreshTokenFromRequest,
  revokeAllUserRefreshTokens,
  optionalAuth,
  requireAuth,
  requireRoles
} from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/security.js';
import { recordAudit } from '../services/auditService.js';
import { disconnectUserSockets } from '../services/realtimeService.js';

const router = express.Router();
const portalRoles = new Map([
  ['customer', 'customer'],
  ['admin', 'admin'],
  ['seller', 'seller'],
  ['operator', 'operator']
]);

function sanitizeUser(u) {
  return {
    id: u._id,
    _id: u._id,
    name: u.name,
    email: u.email,
    role: u.role,
    shopName: u.shopName,
    originProvince: u.originProvince,
    workshopBio: u.workshopBio || { en: '', vi: '' },
    workshopBanner: u.workshopBanner || '',
    workshopLogo: u.workshopLogo || '',
    moqPolicy: u.moqPolicy || { en: '', vi: '' },
    preferredLang: u.preferredLang,
    preferredCurrency: u.preferredCurrency,
    country: u.country,
    timezone: u.timezone,
    shippingAddress: u.shippingAddress,
    savedAddresses: u.savedAddresses || [],
    wishlist: (u.wishlist || []).map((id) => String(id._id || id)),
    followedWorkshops: (u.followedWorkshops || []).map((id) => String(id._id || id)),
    emailMarketingOptIn: u.emailMarketingOptIn,
    approvalStatus: u.approvalStatus || 'approved',
    approvalNote: u.approvalNote || '',
    approvedByName: u.approvedByName || '',
    approvedAt: u.approvedAt || null,
    requestedRole: u.requestedRole || '',
    isActive: u.isActive,
    createdAt: u.createdAt
  };
}

router.post('/register', authRateLimiter, async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role = 'customer',
      country = 'US',
      timezone = 'America/New_York',
      preferredCurrency = 'USD',
      preferredLang = 'en'
    } = req.body;

    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim() ||
        typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({ message: 'Name, valid email, and password (min 6 chars) are required.' });
    }

    if (role !== 'customer') {
      return res.status(403).json({ error: 'FORBIDDEN_ROLE', message: 'Public registration is for buyer accounts. Use /api/auth/register/seller or /api/auth/register/operator to submit an application.' });
    }

    const existing = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (existing) {
      return res.status(409).json({ message: 'Email is already registered.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name: String(name).trim(),
      email: String(email).toLowerCase().trim(),
      passwordHash,
      role: 'customer',
      country,
      timezone,
      preferredCurrency,
      preferredLang
    });

    const token = signAuthToken(user);
    setAuthCookie(res, token);
    await issueRefreshToken(user, req, res);

    await recordAudit({
      action: 'USER_REGISTERED',
      severity: 'info',
      actor: user,
      ip: req.ip,
      country: user.country,
      resource: 'POST /api/auth/register',
      details: { role: user.role }
    });

    return res.status(201).json({ user: sanitizeUser(user) });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Email is already registered.' });
    return res.status(500).json({ message: err.message });
  }
});

router.post('/register/:portal', authRateLimiter, async (req, res) => {
  try {
    const portal = String(req.params.portal || '').toLowerCase();
    if (!['seller', 'operator'].includes(portal)) {
      return res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: 'Only seller and operator applications can be submitted here.'
      });
    }

    const name = String(req.body.name || '').trim().slice(0, 120);
    const email = String(req.body.email || '').toLowerCase().trim();
    const password = String(req.body.password || '');
    const phone = String(req.body.phone || '').trim().slice(0, 40);
    const taxOrLicenseCode = String(req.body.taxOrLicenseCode || '').trim().slice(0, 80);
    const description = String(req.body.description || '').trim().slice(0, 1500);
    const portfolioOrDocsNote = String(req.body.portfolioOrDocsNote || '').trim().slice(0, 1000);

    if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Vui lòng nhập họ tên và email hợp lệ.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'Mật khẩu tài khoản người bán / vận hành cần tối thiểu 8 ký tự.' });
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      return res.status(400).json({ message: 'Vui lòng nhập số điện thoại liên hệ hợp lệ (8–15 chữ số).' });
    }
    if (taxOrLicenseCode.length < 5) {
      return res.status(400).json({
        message: portal === 'seller'
          ? 'Vui lòng nhập Mã số thuế / Số GPKD / đăng ký hộ kinh doanh (tối thiểu 5 ký tự).'
          : 'Vui lòng nhập số CCCD / Mã nhân sự / Chứng chỉ XNK (tối thiểu 5 ký tự).'
      });
    }
    if (description.length < 20) {
      return res.status(400).json({
        message: 'Vui lòng mô tả chi tiết xưởng sản xuất hoặc kinh nghiệm vận hành (tối thiểu 20 ký tự).'
      });
    }

    const ALLOWED_CATEGORIES = new Set(['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles']);
    const ALLOWED_DEPARTMENTS = new Set(['customs', 'warehouse', 'logistics', 'disputes']);
    let roleFields = {};
    if (portal === 'seller') {
      const shopName = String(req.body.shopName || '').trim().slice(0, 140);
      const originProvince = String(req.body.originProvince || '').trim().slice(0, 100);
      const category = String(req.body.category || '').trim();
      if (shopName.length < 2 || originProvince.length < 2) {
        return res.status(400).json({ message: 'Vui lòng nhập tên xưởng và tỉnh/thành phố sản xuất.' });
      }
      if (!ALLOWED_CATEGORIES.has(category)) {
        return res.status(400).json({ message: 'Vui lòng chọn danh mục ngành hàng hợp lệ.' });
      }
      roleFields = { shopName, originProvince, category };
    } else {
      const department = String(req.body.department || '').trim();
      const experienceYears = Number(req.body.experienceYears ?? 0);
      if (!ALLOWED_DEPARTMENTS.has(department)) {
        return res.status(400).json({ message: 'Vui lòng chọn bộ phận vận hành ứng tuyển hợp lệ.' });
      }
      if (!Number.isInteger(experienceYears) || experienceYears < 0 || experienceYears > 60) {
        return res.status(400).json({ message: 'Số năm kinh nghiệm phải là số nguyên từ 0 đến 60.' });
      }
      roleFields = { department, experienceYears, category: '' };
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({ message: 'Email này đã được đăng ký trong hệ thống.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({
      name,
      email,
      passwordHash,
      role: portal,
      requestedRole: portal,
      approvalStatus: 'pending',
      shopName: portal === 'seller' ? roleFields.shopName : '',
      originProvince: portal === 'seller' ? roleFields.originProvince : '',
      country: 'VN',
      timezone: 'Asia/Ho_Chi_Minh',
      preferredLang: req.body.preferredLang === 'en' ? 'en' : 'vi',
      preferredCurrency: 'VND',
      isActive: true
    });

    const application = await WorkshopApplication.create({
      userId: user._id,
      applicationType: portal,
      source: 'direct_register',
      applicantEmail: email,
      applicantName: name,
      phone,
      taxOrLicenseCode,
      ...roleFields,
      portfolioOrDocsNote,
      description,
      status: 'pending'
    });

    await recordAudit({
      action: 'STAFF_APPLICATION_SUBMITTED',
      severity: 'info',
      actor: user,
      ip: req.ip,
      country: 'VN',
      resource: `POST /api/auth/register/${portal}`,
      details: { applicationId: String(application._id), applicationType: portal, taxOrLicenseCode }
    });

    const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
    await Promise.allSettled(
      admins.map((a) =>
        createNotification({
          userId: a._id,
          type: 'system',
          title: portal === 'seller'
            ? `Hồ sơ đăng ký người bán mới: ${roleFields.shopName}`
            : `Hồ sơ đăng ký vận hành mới: ${name}`,
          message: `${name} (${email} · ${phone}) đang chờ Admin xác minh & xét duyệt.`,
          link: '/admin/operations'
        })
      )
    );

    return res.status(201).json({
      ok: true,
      pendingApproval: true,
      applicationId: String(application._id),
      role: portal,
      message: 'Đã gửi hồ sơ đăng ký. Admin sẽ xác minh thông tin và xét duyệt trước khi kích hoạt đăng nhập.'
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: 'Email này đã được đăng ký trong hệ thống.' });
    return res.status(500).json({ message: err.message });
  }
});

router.post('/login/:portal?', authRateLimiter, async (req, res) => {
  try {
    const portalRole = portalRoles.get(req.params.portal || 'customer');
    if (!portalRole) return res.status(404).json({ message: 'Sign-in portal not found.' });
    const { email, password } = req.body;
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user) {
      await recordAudit({
        action: 'LOGIN_FAILED',
        severity: 'warn',
        ip: req.ip,
        resource: 'POST /api/auth/login',
        details: { email, reason: 'User not found' }
      });
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    if (user.lockUntil && user.lockUntil > new Date()) {
      const waitMin = Math.ceil((user.lockUntil - new Date()) / 60000);
      return res.status(423).json({
        error: 'ACCOUNT_LOCKED',
        message: `Account temporarily locked due to repeated failed attempts. Try again in ${waitMin} min.`
      });
    }

    if (!user.isActive) {
      return res.status(403).json({ message: 'Account has been suspended by administrator.' });
    }
    if (user.approvalStatus === 'pending') {
      return res.status(403).json({
        error: 'PENDING_APPROVAL',
        message: 'Hồ sơ đăng ký của bạn đang chờ Admin xét duyệt. Vui lòng chờ thông báo kích hoạt trước khi đăng nhập.'
      });
    }
    if (user.approvalStatus === 'rejected') {
      const reason = user.approvalNote ? `: ${user.approvalNote}` : '.';
      return res.status(403).json({
        error: 'APPLICATION_REJECTED',
        message: `Hồ sơ đăng ký đã bị từ chối${reason}`
      });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      user.failedLoginAttempts += 1;
      if (user.failedLoginAttempts >= 5) {
        user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
        await user.save();
        await recordAudit({
          action: 'BRUTE_FORCE_LOCK',
          severity: 'critical',
          actor: user,
          ip: req.ip,
          country: user.country,
          resource: 'POST /api/auth/login',
          details: { failedAttempts: user.failedLoginAttempts, lockedMinutes: 15 }
        });
        return res.status(423).json({
          error: 'BRUTE_FORCE_LOCK',
          message: 'Account locked for 15 minutes after 5 failed login attempts.'
        });
      }
      await user.save();
      await recordAudit({
        action: 'LOGIN_FAILED',
        severity: 'warn',
        actor: user,
        ip: req.ip,
        country: user.country,
        resource: 'POST /api/auth/login',
        details: { attempt: user.failedLoginAttempts }
      });
      return res.status(401).json({
        message: `Invalid email or password (${user.failedLoginAttempts}/5 attempts).`
      });
    }

    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    if (user.role !== portalRole) {
      return res.status(403).json({
        error: 'FORBIDDEN_ROLE',
        message: 'This account does not have access to this sign-in portal.'
      });
    }

    const token = signAuthToken(user);
    setAuthCookie(res, token);
    await issueRefreshToken(user, req, res);

    return res.json({ user: sanitizeUser(user) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post('/refresh', async (req, res) => {
  try {
    const user = await rotateRefreshToken(req, res);
    if (!user) {
      clearAuthCookie(res);
      return res.status(401).json({ error: 'REFRESH_INVALID', message: 'Refresh session expired or revoked.' });
    }
    return res.json({ user: sanitizeUser(user) });
  } catch (err) {
    return res.status(500).json({ message: err.message });
  }
});

router.post('/logout', optionalAuth, async (req, res) => {
  try {
    await revokeRefreshTokenFromRequest(req);
  } catch {
    // ignore revocation errors during logout
  }
  if (req.user) disconnectUserSockets(req.user._id);
  clearAuthCookie(res);
  res.json({ ok: true });
});

router.get('/session', optionalAuth, async (req, res) => {
  if (req.user) {
    const out = sanitizeUser(req.user);
    if (Array.isArray(out.wishlist) && out.wishlist.length > 0) {
      const validIds = out.wishlist.filter((id) => mongoose.isValidObjectId(id));
      const activeProds = await Product.find({ _id: { $in: validIds }, isActive: true }).select('_id sellerId').lean();
      const sIds = [...new Set(activeProds.map((p) => String(p.sellerId)).filter(Boolean))];
      const activeSellers = sIds.length
        ? await User.find({ _id: { $in: sIds }, role: 'seller', isActive: true }).select('_id').lean()
        : [];
      const activeSellerSet = new Set(activeSellers.map((s) => String(s._id)));
      out.wishlist = activeProds.filter((p) => activeSellerSet.has(String(p.sellerId))).map((p) => String(p._id));
    }
    return res.json({ authenticated: true, user: out, canRefresh: false });
  }
  return res.json({
    authenticated: false,
    user: null,
    canRefresh: Boolean(req.cookies?.vb_refresh)
  });
});

router.post('/forgot-password', authRateLimiter, async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }
    const user = await User.findOne({ email });
    if (!user || user.isActive === false) {
      return res.json({ ok: true, message: 'If an active account exists, a reset code has been generated.' });
    }
    const otp = String(crypto.randomInt(100000, 1000000));
    const hash = crypto.createHash('sha256').update(otp).digest('hex');
    user.resetCodeHash = hash;
    user.resetCodeExpiresAt = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();
    res.json({
      ok: true,
      message: 'Reset code generated (valid for 15 minutes).',
      ...(process.env.NODE_ENV !== 'production' ? { demoResetCode: otp } : {})
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/reset-password', authRateLimiter, async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const code = String(req.body.code || '').trim();
    const newPassword = String(req.body.newPassword || '');
    if (!email || !/^\d{6}$/.test(code) || newPassword.length < 6) {
      return res.status(400).json({ message: 'Valid email, 6-digit code, and new password (min 6 chars) are required.' });
    }
    const user = await User.findOne({ email }).select('+resetCodeHash +resetCodeExpiresAt');
    if (!user || !user.resetCodeHash || !user.resetCodeExpiresAt || user.resetCodeExpiresAt < new Date()) {
      return res.status(400).json({ message: 'Invalid or expired reset code.' });
    }
    const hash = crypto.createHash('sha256').update(code).digest('hex');
    if (hash !== user.resetCodeHash) {
      return res.status(400).json({ message: 'Invalid or expired reset code.' });
    }
    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.resetCodeHash = null;
    user.resetCodeExpiresAt = null;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();
    await revokeAllUserRefreshTokens(user._id);
    await recordAudit({
      action: 'PASSWORD_RESET',
      severity: 'info',
      actor: user,
      ip: req.ip,
      country: user.country,
      resource: 'POST /api/auth/reset-password',
      details: { role: user.role }
    });
    res.json({ ok: true, message: 'Password has been reset successfully. You can now sign in.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    let verifiedApplication = null;
    if (req.user.role === 'seller' || req.user.role === 'operator') {
      const app = await WorkshopApplication.findOne({
        userId: req.user._id,
        status: 'approved'
      })
        .sort({ reviewedAt: -1, createdAt: -1 })
        .select('applicationType phone taxOrLicenseCode category department experienceYears reviewedAt reviewedByName')
        .lean();
      if (app) verifiedApplication = app;
    }
    res.json({ user: sanitizeUser(req.user), verifiedApplication });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/change-password', requireAuth, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (typeof currentPassword !== 'string' || !currentPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ message: 'Current password and new password (min 6 chars) are required.' });
    }
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found.' });

    const matches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!matches) {
      return res.status(400).json({ message: 'Current password is incorrect.' });
    }
    if (currentPassword === newPassword) {
      return res.status(400).json({ message: 'New password must be different from your current password.' });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    await user.save();

    await revokeAllUserRefreshTokens(user._id);
    const token = signAuthToken(user);
    setAuthCookie(res, token);
    await issueRefreshToken(user, req, res);

    await recordAudit({
      action: 'PASSWORD_CHANGED',
      severity: 'info',
      actor: user,
      ip: req.ip,
      country: user.country,
      resource: 'POST /api/auth/change-password',
      details: { role: user.role }
    });

    res.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/profile', requireAuth, async (req, res) => {
  try {
    const allowed = [
      'name',
      'shopName',
      'originProvince',
      'preferredLang',
      'preferredCurrency',
      'country',
      'timezone',
      'shippingAddress',
      'savedAddresses',
      'workshopBio',
      'workshopBanner',
      'workshopLogo',
      'moqPolicy',
      'emailMarketingOptIn'
    ];
    const prevShopName = req.user.shopName;
    const prevOrigin = req.user.originProvince;
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === 'savedAddresses' && Array.isArray(req.body.savedAddresses)) {
          const cleaned = req.body.savedAddresses
            .map((a) => ({
              label: String(a?.label || 'Home').trim().slice(0, 60) || 'Home',
              fullName: String(a?.fullName || '').trim().slice(0, 120),
              street: String(a?.street || '').trim().slice(0, 200),
              city: String(a?.city || '').trim().slice(0, 100),
              postalCode: String(a?.postalCode || '').trim().slice(0, 30),
              country: String(a?.country || req.user.country || 'US').toUpperCase().trim().slice(0, 4),
              phone: String(a?.phone || '').trim().slice(0, 40),
              isDefault: Boolean(a?.isDefault)
            }))
            .filter((a) => a.street && a.city)
            .slice(0, 10);
          let defaultSeen = false;
          for (const a of cleaned) {
            if (a.isDefault && !defaultSeen) defaultSeen = true;
            else a.isDefault = false;
          }
          if (cleaned.length > 0 && !defaultSeen) cleaned[0].isDefault = true;
          req.user.savedAddresses = cleaned;
        } else if (key === 'workshopBanner' || key === 'workshopLogo') {
          const rawUrl = String(req.body[key] ?? '').trim().slice(0, 600);
          if (rawUrl && !/^(\/(uploads|images)\/|https?:\/\/)/i.test(rawUrl)) {
            return res.status(400).json({ message: `Invalid image URL for ${key}.` });
          }
          req.user[key] = rawUrl;
        } else {
          req.user[key] = req.body[key];
        }
      }
    }
    await req.user.save();
    if (
      req.user.role === 'seller' &&
      (req.user.shopName !== prevShopName || req.user.originProvince !== prevOrigin)
    ) {
      await Product.updateMany(
        { sellerId: req.user._id },
        {
          $set: {
            sellerName: req.user.shopName || req.user.name,
            originProvince: req.user.originProvince || 'Vietnam'
          }
        }
      );
    }
    res.json({ user: sanitizeUser(req.user) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Wishlist endpoints (filters out inactive products & suspended workshops)
router.get('/wishlist', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id).populate({
      path: 'wishlist',
      match: { isActive: true }
    }).lean();
    const rawProds = (user?.wishlist || []).filter(Boolean);
    const sIds = [...new Set(rawProds.map((p) => String(p.sellerId)).filter(Boolean))];
    const activeSellers = sIds.length
      ? await User.find({ _id: { $in: sIds }, role: 'seller', isActive: true }).select('_id').lean()
      : [];
    const activeSet = new Set(activeSellers.map((s) => String(s._id)));
    res.json({ products: rawProds.filter((p) => activeSet.has(String(p.sellerId))) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/wishlist/:productId', requireAuth, async (req, res) => {
  try {
    const { productId } = req.params;
    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({ message: 'Invalid productId.' });
    }
    const exists = await Product.exists({ _id: productId, isActive: true });
    if (!exists) return res.status(404).json({ message: 'Product not found.' });

    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $addToSet: { wishlist: productId } },
      { new: true }
    ).select('wishlist').lean();
    res.status(201).json({ wishlist: (updated?.wishlist || []).map(String) });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/wishlist/:productId', requireAuth, async (req, res) => {
  try {
    const { productId } = req.params;
    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({ message: 'Invalid productId.' });
    }
    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $pull: { wishlist: productId } },
      { new: true }
    ).select('wishlist').lean();
    res.json({ wishlist: (updated?.wishlist || []).map(String) });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin RBAC user management
router.get('/users', requireAuth, requireRoles('admin'), async (_req, res) => {
  const users = await User.find().select('-passwordHash').sort({ createdAt: -1 }).lean();
  res.json({ users });
});

router.patch('/users/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'User not found' });
    }
    const { role, isActive, unlock, shopName, originProvince } = req.body;
    if (role !== undefined && !portalRoles.has(role)) {
      return res.status(400).json({ message: `Invalid role: ${role}` });
    }

    const target = await User.findById(req.params.id);
    if (!target) return res.status(404).json({ message: 'User not found' });

    const isSelf = String(target._id) === String(req.user._id);
    if (isSelf && ((role && role !== target.role) || isActive === false)) {
      return res.status(400).json({
        error: 'SELF_LOCKOUT_FORBIDDEN',
        message: 'Bạn không thể tự hạ quyền hoặc tự khóa tài khoản của chính mình.'
      });
    }

    const demotingAdmin = target.role === 'admin' && role && role !== 'admin';
    const disablingAdmin = target.role === 'admin' && isActive === false;
    if (demotingAdmin || disablingAdmin) {
      const otherActiveAdmins = await User.countDocuments({
        role: 'admin',
        isActive: true,
        _id: { $ne: target._id }
      });
      if (otherActiveAdmins < 1) {
        return res.status(409).json({
          error: 'LAST_ADMIN_PROTECTED',
          message: 'Không thể hạ quyền hoặc khóa quản trị viên hoạt động cuối cùng của hệ thống.'
        });
      }
    }

    const previousRole = target.role;
    const wasActive = target.isActive !== false;

    if (role === 'seller' && previousRole !== 'seller') {
      const nextShopName = String(shopName ?? target.shopName ?? '').trim();
      if (!nextShopName) {
        return res.status(400).json({
          error: 'SHOP_NAME_REQUIRED',
          message: 'Cần nhập tên xưởng (shopName) khi nâng cấp tài khoản lên vai trò Seller.'
        });
      }
      target.shopName = nextShopName;
      target.originProvince = String(originProvince ?? target.originProvince ?? 'Vietnam').trim() || 'Vietnam';
    } else if (target.role === 'seller' || role === 'seller') {
      if (shopName !== undefined && String(shopName).trim()) target.shopName = String(shopName).trim();
      if (originProvince !== undefined && String(originProvince).trim()) target.originProvince = String(originProvince).trim();
    }

    if (portalRoles.has(role)) target.role = role;
    if (typeof isActive === 'boolean') target.isActive = isActive;
    if (unlock) {
      target.failedLoginAttempts = 0;
      target.lockUntil = null;
    }
    await target.save();

    let cascade = { deactivatedProducts: 0, declinedInquiries: 0 };
    const sellerLostAccess =
      (previousRole === 'seller' && target.role !== 'seller') ||
      (previousRole === 'seller' && wasActive && target.isActive === false);
    if (sellerLostAccess) {
      const [prodRes, rfqRes] = await Promise.all([
        Product.updateMany({ sellerId: target._id, isActive: true }, { $set: { isActive: false } }),
        WholesaleInquiry.updateMany(
          { sellerId: target._id, status: { $in: ['open', 'quoted'] } },
          { $set: { status: 'declined', sellerNote: 'Workshop account deactivated by platform administration.' } }
        )
      ]);
      cascade = {
        deactivatedProducts: prodRes.modifiedCount || 0,
        declinedInquiries: rfqRes.modifiedCount || 0
      };
    }

    if (previousRole !== target.role || !target.isActive) {
      disconnectUserSockets(target._id);
      await revokeAllUserRefreshTokens(target._id);
    }

    await recordAudit({
      action: 'ADMIN_USER_UPDATED',
      severity: sellerLostAccess ? 'warn' : 'info',
      actor: req.user,
      ip: req.ip,
      resource: `PATCH /api/auth/users/${target._id}`,
      details: { targetEmail: target.email, role: target.role, isActive: target.isActive, cascade }
    });

    res.json({ user: sanitizeUser(target), cascade });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
