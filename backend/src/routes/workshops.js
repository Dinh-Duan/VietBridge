import express from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Review from '../models/Review.js';
import WorkshopApplication from '../models/WorkshopApplication.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.js';
import { createNotification } from '../services/notificationService.js';
import { recordAudit } from '../services/auditService.js';

const router = express.Router();

async function getFollowerCountMap() {
  const agg = await User.aggregate([
    { $match: { 'followedWorkshops.0': { $exists: true } } },
    { $unwind: '$followedWorkshops' },
    { $group: { _id: '$followedWorkshops', count: { $sum: 1 } } }
  ]);
  return new Map(agg.map((row) => [String(row._id), row.count]));
}

// Public directory of verified Vietnamese workshops / sellers
router.get('/', optionalAuth, async (req, res) => {
  try {
    const [sellers, statsAgg, followerMap] = await Promise.all([
      User.find({ role: 'seller', isActive: true })
        .select('name shopName originProvince workshopBio workshopBanner workshopLogo moqPolicy createdAt')
        .lean(),
      Product.aggregate([
        { $match: { isActive: true } },
        {
          $group: {
            _id: '$sellerId',
            productCount: { $sum: 1 },
            weightedRatingSum: {
              $sum: {
                $cond: [
                  { $gt: ['$reviewCount', 0] },
                  { $multiply: ['$rating', '$reviewCount'] },
                  0
                ]
              }
            },
            reviewCount: { $sum: { $ifNull: ['$reviewCount', 0] } },
            minPriceUSD: { $min: '$priceUSD' },
            categories: { $addToSet: '$category' },
            coverImage: { $first: { $arrayElemAt: ['$images', 0] } }
          }
        }
      ]),
      getFollowerCountMap()
    ]);

    const viewerFollowing = new Set((req.user?.followedWorkshops || []).map((id) => String(id)));
    const statMap = new Map(statsAgg.map((s) => [String(s._id), s]));
    const workshops = sellers.map((s) => {
      const idStr = String(s._id);
      const st = statMap.get(idStr);
      return {
        _id: s._id,
        sellerName: s.shopName || s.name,
        ownerName: s.name,
        originProvince: s.originProvince || 'Vietnam',
        workshopBio: s.workshopBio || { vi: '', en: '' },
        workshopBanner: s.workshopBanner || '',
        workshopLogo: s.workshopLogo || '',
        moqPolicy: s.moqPolicy || { vi: '', en: '' },
        productCount: st?.productCount || 0,
        reviewCount: st?.reviewCount || 0,
        avgRating: st && st.reviewCount > 0 ? Number((st.weightedRatingSum / st.reviewCount).toFixed(1)) : null,
        minPriceUSD: st?.minPriceUSD || 0,
        categories: st?.categories || [],
        coverImage: s.workshopBanner || st?.coverImage || '',
        followerCount: followerMap.get(idStr) || 0,
        isFollowing: viewerFollowing.has(idStr)
      };
    });

    res.json({ workshops });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Workshop onboarding applications (must precede /:sellerId wildcard)
const ALLOWED_CATEGORIES = new Set(['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles']);

router.post('/apply', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const shopName = String(req.body.shopName || '').trim().slice(0, 140);
    const originProvince = String(req.body.originProvince || '').trim().slice(0, 100);
    const category = String(req.body.category || '').trim();
    const description = String(req.body.description || '').trim().slice(0, 1500);
    if (shopName.length < 2 || originProvince.length < 2) {
      return res.status(400).json({ message: 'Shop name and origin province are required.' });
    }
    if (!ALLOWED_CATEGORIES.has(category)) {
      return res.status(400).json({ message: 'Please select a valid craft category.' });
    }
    const existing = await WorkshopApplication.exists({ userId: req.user._id, status: 'pending' });
    if (existing) {
      return res.status(409).json({ message: 'You already have a pending workshop application.' });
    }
    const app = await WorkshopApplication.create({
      userId: req.user._id,
      applicantEmail: req.user.email,
      applicantName: req.user.name,
      shopName,
      originProvince,
      category,
      description
    });
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
    await Promise.allSettled(
      admins.map((a) =>
        createNotification({
          userId: a._id,
          type: 'system',
          title: `Đơn đăng ký mở xưởng mới: ${shopName}`,
          message: `${req.user.name} (${originProvince}) đăng ký bán hàng trên VietBridge.`,
          link: '/admin/operations'
        })
      )
    );
    res.status(201).json({ application: app });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/applications/mine', requireAuth, async (req, res) => {
  try {
    const applications = await WorkshopApplication.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ applications });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/applications', requireAuth, requireRoles('admin'), async (_req, res) => {
  try {
    const applications = await WorkshopApplication.find()
      .sort({ status: 1, createdAt: -1 })
      .limit(100)
      .lean();
    res.json({ applications });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/applications/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Application not found.' });
    }
    const status = String(req.body.status || '');
    const reviewNote = String(req.body.reviewNote || '').trim().slice(0, 600);
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'Status must be approved or rejected.' });
    }
    if (status === 'rejected' && reviewNote.length < 3) {
      return res.status(400).json({ message: 'Please enter a rejection reason (at least 3 characters).' });
    }
    const app = await WorkshopApplication.findById(req.params.id);
    if (!app) return res.status(404).json({ message: 'Application not found.' });
    if (app.status !== 'pending') {
      return res.status(400).json({ message: 'Application has already been reviewed.' });
    }
    app.status = status;
    app.reviewNote = reviewNote;
    app.reviewedByName = req.user.name;
    app.reviewedAt = new Date();
    await app.save();

    if (status === 'approved') {
      await User.updateOne(
        { _id: app.userId },
        {
          $set: {
            role: 'seller',
            shopName: app.shopName,
            originProvince: app.originProvince,
            country: 'VN',
            timezone: 'Asia/Ho_Chi_Minh'
          }
        }
      );
    }

    await recordAudit({
      action: 'WORKSHOP_APPLICATION_RESOLVED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      resource: app.shopName,
      details: { applicationId: String(app._id), status, applicantEmail: app.applicantEmail, reviewNote }
    });

    await createNotification({
      userId: app.userId,
      type: 'system',
      title: status === 'approved' ? `Hồ sơ xưởng "${app.shopName}" đã được duyệt!` : `Hồ sơ xưởng "${app.shopName}" chưa được duyệt`,
      message: status === 'approved'
        ? 'Đăng nhập lại tại Kênh Người Bán (/seller/login) để bắt đầu đăng sản phẩm.'
        : reviewNote,
      link: status === 'approved' ? '/seller/login' : '/vi/workshops'
    });

    res.json({ application: app });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer's followed workshops list (must precede /:sellerId)
router.get('/following/mine', requireAuth, async (req, res) => {
  try {
    const followedIds = (req.user.followedWorkshops || []).filter((id) => mongoose.isValidObjectId(id));
    if (followedIds.length === 0) {
      return res.json({ workshops: [] });
    }

    const [sellers, statsAgg, followerMap] = await Promise.all([
      User.find({ _id: { $in: followedIds }, role: 'seller', isActive: true })
        .select('name shopName originProvince workshopBio workshopBanner workshopLogo createdAt')
        .lean(),
      Product.aggregate([
        { $match: { sellerId: { $in: followedIds }, isActive: true } },
        {
          $group: {
            _id: '$sellerId',
            productCount: { $sum: 1 },
            weightedRatingSum: {
              $sum: {
                $cond: [
                  { $gt: ['$reviewCount', 0] },
                  { $multiply: ['$rating', '$reviewCount'] },
                  0
                ]
              }
            },
            reviewCount: { $sum: { $ifNull: ['$reviewCount', 0] } },
            coverImage: { $first: { $arrayElemAt: ['$images', 0] } }
          }
        }
      ]),
      getFollowerCountMap()
    ]);

    const statMap = new Map(statsAgg.map((s) => [String(s._id), s]));
    const workshops = sellers.map((s) => {
      const idStr = String(s._id);
      const st = statMap.get(idStr);
      return {
        _id: s._id,
        sellerName: s.shopName || s.name,
        ownerName: s.name,
        originProvince: s.originProvince || 'Vietnam',
        workshopBio: s.workshopBio || { vi: '', en: '' },
        workshopBanner: s.workshopBanner || '',
        workshopLogo: s.workshopLogo || '',
        productCount: st?.productCount || 0,
        reviewCount: st?.reviewCount || 0,
        avgRating: st && st.reviewCount > 0 ? Number((st.weightedRatingSum / st.reviewCount).toFixed(1)) : null,
        coverImage: s.workshopBanner || st?.coverImage || '',
        followerCount: followerMap.get(idStr) || 0,
        isFollowing: true
      };
    });

    res.json({ workshops });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Follow a workshop
router.post('/:sellerId/follow', requireAuth, async (req, res) => {
  try {
    const { sellerId } = req.params;
    if (!mongoose.isValidObjectId(sellerId)) {
      return res.status(400).json({ message: 'Invalid workshop ID.' });
    }
    const seller = await User.findOne({ _id: sellerId, role: 'seller', isActive: true }).select('_id name shopName').lean();
    if (!seller) return res.status(404).json({ message: 'Workshop not found.' });

    const alreadyFollowing = (req.user.followedWorkshops || []).some((id) => String(id) === String(seller._id));
    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $addToSet: { followedWorkshops: seller._id } },
      { new: true }
    )
      .select('followedWorkshops')
      .lean();

    const followerCount = await User.countDocuments({ followedWorkshops: seller._id });

    if (!alreadyFollowing && String(req.user._id) !== String(seller._id)) {
      await createNotification({
        userId: seller._id,
        type: 'system',
        title: `Khách hàng mới theo dõi ${seller.shopName || seller.name}`,
        message: `${req.user.name} vừa bắt đầu theo dõi xưởng của bạn.`,
        link: '/seller'
      });
    }

    res.status(201).json({
      following: true,
      followerCount,
      followedWorkshops: (updated?.followedWorkshops || []).map(String)
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Unfollow a workshop
router.delete('/:sellerId/follow', requireAuth, async (req, res) => {
  try {
    const { sellerId } = req.params;
    if (!mongoose.isValidObjectId(sellerId)) {
      return res.status(400).json({ message: 'Invalid workshop ID.' });
    }
    const updated = await User.findByIdAndUpdate(
      req.user._id,
      { $pull: { followedWorkshops: sellerId } },
      { new: true }
    )
      .select('followedWorkshops')
      .lean();

    const followerCount = await User.countDocuments({ followedWorkshops: sellerId });

    res.json({
      following: false,
      followerCount,
      followedWorkshops: (updated?.followedWorkshops || []).map(String)
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Branded workshop storefront profile + catalog + recent buyer reviews
router.get('/:sellerId', optionalAuth, async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.sellerId)) {
      return res.status(404).json({ message: 'Workshop not found' });
    }
    const seller = await User.findOne({ _id: req.params.sellerId, role: 'seller', isActive: true })
      .select('name shopName originProvince workshopBio workshopBanner workshopLogo moqPolicy createdAt')
      .lean();
    if (!seller) return res.status(404).json({ message: 'Workshop not found' });

    const [products, followerCount] = await Promise.all([
      Product.find({ sellerId: seller._id, isActive: true })
        .sort({ featured: -1, rating: -1 })
        .lean(),
      User.countDocuments({ followedWorkshops: seller._id })
    ]);

    const productIds = products.map((p) => p._id);
    const [recentReviews, reviewStats] = await Promise.all([
      Review.find({ productId: { $in: productIds } })
        .sort({ createdAt: -1 })
        .limit(12)
        .lean(),
      Review.aggregate([
        { $match: { productId: { $in: productIds } } },
        { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } }
      ])
    ]);

    const reviewCount = reviewStats[0]?.count || 0;
    const avgRating = reviewCount > 0 ? Number(reviewStats[0].avg.toFixed(1)) : null;

    const isFollowing = Boolean(
      req.user && (req.user.followedWorkshops || []).some((id) => String(id) === String(seller._id))
    );

    res.json({
      workshop: {
        _id: seller._id,
        sellerName: seller.shopName || seller.name,
        ownerName: seller.name,
        originProvince: seller.originProvince || 'Vietnam',
        workshopBio: seller.workshopBio || { vi: '', en: '' },
        workshopBanner: seller.workshopBanner || '',
        workshopLogo: seller.workshopLogo || '',
        moqPolicy: seller.moqPolicy || { vi: '', en: '' },
        productCount: products.length,
        reviewCount,
        avgRating,
        followerCount,
        isFollowing,
        categories: [...new Set(products.map((p) => p.category))],
        joinedAt: seller.createdAt
      },
      products,
      recentReviews
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
