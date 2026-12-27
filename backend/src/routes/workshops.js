import express from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Review from '../models/Review.js';

const router = express.Router();

// Public directory of verified Vietnamese workshops / sellers
router.get('/', async (_req, res) => {
  try {
    const [sellers, statsAgg] = await Promise.all([
      User.find({ role: 'seller', isActive: true })
        .select('name shopName originProvince workshopBio createdAt')
        .lean(),
      Product.aggregate([
        { $match: { isActive: true } },
        {
          $group: {
            _id: '$sellerId',
            productCount: { $sum: 1 },
            avgRating: { $avg: '$rating' },
            minPriceUSD: { $min: '$priceUSD' },
            categories: { $addToSet: '$category' },
            coverImage: { $first: { $arrayElemAt: ['$images', 0] } }
          }
        }
      ])
    ]);

    const statMap = new Map(statsAgg.map((s) => [String(s._id), s]));
    const workshops = sellers.map((s) => {
      const st = statMap.get(String(s._id));
      return {
        _id: s._id,
        sellerName: s.shopName || s.name,
        ownerName: s.name,
        originProvince: s.originProvince || 'Vietnam',
        workshopBio: s.workshopBio || { vi: '', en: '' },
        productCount: st?.productCount || 0,
        avgRating: st ? Number(st.avgRating.toFixed(1)) : 4.8,
        minPriceUSD: st?.minPriceUSD || 0,
        categories: st?.categories || [],
        coverImage: st?.coverImage || ''
      };
    });

    res.json({ workshops });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Branded workshop storefront profile + catalog + recent buyer reviews
router.get('/:sellerId', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.sellerId)) {
      return res.status(404).json({ message: 'Workshop not found' });
    }
    const seller = await User.findOne({ _id: req.params.sellerId, role: 'seller', isActive: true })
      .select('name shopName originProvince workshopBio createdAt')
      .lean();
    if (!seller) return res.status(404).json({ message: 'Workshop not found' });

    const products = await Product.find({ sellerId: seller._id, isActive: true })
      .sort({ featured: -1, rating: -1 })
      .lean();

    const productIds = products.map((p) => p._id);
    const recentReviews = await Review.find({ productId: { $in: productIds } })
      .sort({ createdAt: -1 })
      .limit(12)
      .lean();

    const avgRating = products.length
      ? Number((products.reduce((sum, p) => sum + (p.rating || 4.8), 0) / products.length).toFixed(1))
      : 4.8;

    res.json({
      workshop: {
        _id: seller._id,
        sellerName: seller.shopName || seller.name,
        ownerName: seller.name,
        originProvince: seller.originProvince || 'Vietnam',
        workshopBio: seller.workshopBio || { vi: '', en: '' },
        productCount: products.length,
        avgRating,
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
