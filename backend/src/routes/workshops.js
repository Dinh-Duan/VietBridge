import express from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Review from '../models/Review.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { createNotification } from '../services/notificationService.js';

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
