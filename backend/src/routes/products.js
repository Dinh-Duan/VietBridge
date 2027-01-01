import express from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import ProductQuestion from '../models/ProductQuestion.js';
import Review from '../models/Review.js';
import Order from '../models/Order.js';
import ReturnRequest from '../models/ReturnRequest.js';
import User from '../models/User.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.js';
import { createNotification } from '../services/notificationService.js';
import { recordAudit } from '../services/auditService.js';
import { toCents } from '../services/settlementService.js';

const hsCodesByCategory = {
  handicrafts: [{ code: '4602.12' }],
  ceramics: [{ code: '6912.00' }],
  coffee_tea: [
    { code: '0901.21', label: { vi: 'Cà phê', en: 'Coffee' } },
    { code: '0902.10', label: { vi: 'Trà', en: 'Tea' } }
  ],
  silk_textiles: [{ code: '6214.10' }]
};

const invalidHsCode = {
  error: 'INVALID_PRODUCT_HS_CODE',
  message: 'Vui lòng chọn mã HS phù hợp với danh mục sản phẩm.'
};

function getHsCodeOptions(category) {
  return typeof category === 'string' && Object.hasOwn(hsCodesByCategory, category)
    ? hsCodesByCategory[category]
    : [];
}

const defaultCategoryImages = {
  handicrafts: '/images/products/handicrafts-lamp.jpg',
  ceramics: '/images/products/ceramics-teapot.jpg',
  coffee_tea: '/images/products/coffee-beans.jpg',
  silk_textiles: '/images/products/silk-scarf.jpg'
};

function sanitizeImageUrls(input, maxCount = 4, allowLocalImages = false) {
  if (!Array.isArray(input)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of input) {
    const u = String(raw || '').trim();
    const ok =
      u.startsWith('/uploads/') ||
      (allowLocalImages && u.startsWith('/images/')) ||
      u.startsWith('https://') ||
      u.startsWith('http://');
    if (!u || !ok || u.includes('..') || u.length > 500 || seen.has(u)) continue;
    seen.add(u);
    out.push(u);
    if (out.length >= maxCount) break;
  }
  return out;
}

function validateTierPricing(priceUSD, tiers) {
  if (!Array.isArray(tiers)) return { tiers: [], error: null };
  const normalized = [];
  const seenQty = new Set();
  for (const raw of tiers) {
    const minQty = Number(raw?.minQty);
    const tierPrice = Number(raw?.priceUSD);
    if (!Number.isInteger(minQty) || minQty < 2 || minQty > 200) {
      return { tiers: [], error: 'Wholesale tier quantity must be an integer between 2 and 200.' };
    }
    if (seenQty.has(minQty)) {
      return { tiers: [], error: `Duplicate wholesale tier quantity: ${minQty}.` };
    }
    seenQty.add(minQty);
    if (!Number.isFinite(tierPrice) || tierPrice <= 0) {
      return { tiers: [], error: 'Wholesale tier price must be greater than $0.' };
    }
    if (tierPrice > priceUSD) {
      return { tiers: [], error: `Wholesale tier price ($${tierPrice}) cannot exceed retail price ($${priceUSD}).` };
    }
    normalized.push({ minQty, priceUSD: Number(tierPrice.toFixed(2)) });
  }
  normalized.sort((a, b) => a.minQty - b.minQty);
  for (let i = 1; i < normalized.length; i += 1) {
    if (normalized[i].priceUSD > normalized[i - 1].priceUSD) {
      return {
        tiers: [],
        error: `Tier ${normalized[i].minQty}+ ($${normalized[i].priceUSD}) cannot be higher than tier ${normalized[i - 1].minQty}+ ($${normalized[i - 1].priceUSD}).`
      };
    }
  }
  return { tiers: normalized, error: null };
}

async function getActiveSellerIds() {
  const sellers = await User.find({
    role: 'seller',
    isActive: true,
    approvalStatus: { $nin: ['pending', 'rejected'] }
  }).select('_id').lean();
  return sellers.map((s) => s._id);
}

function validateVariants(rawVariants) {
  if (!Array.isArray(rawVariants)) return { variants: [], error: null };
  const out = [];
  const seen = new Set();
  for (const v of rawVariants) {
    const sku = String(v?.sku || '').trim().toUpperCase();
    const labelEn = String(v?.labelEn || '').trim();
    const labelVi = String(v?.labelVi || labelEn).trim();
    const priceUSD = Number(v?.priceUSD);
    const stock = Number(v?.stock ?? 0);
    const weightKg = Number(v?.weightKg ?? 0.5);
    if (!sku || !labelEn) return { variants: [], error: 'Each variant requires a SKU and label.' };
    if (seen.has(sku)) return { variants: [], error: `Duplicate variant SKU: ${sku}` };
    seen.add(sku);
    if (!Number.isFinite(priceUSD) || priceUSD < 1) return { variants: [], error: `Invalid price for variant ${sku}.` };
    if (!Number.isSafeInteger(stock) || stock < 0) return { variants: [], error: `Invalid stock for variant ${sku}.` };
    if (!Number.isFinite(weightKg) || weightKg < 0.01) return { variants: [], error: `Invalid weight for variant ${sku}.` };
    out.push({ sku, labelEn, labelVi, priceUSD: Number(priceUSD.toFixed(2)), stock, weightKg });
  }
  return { variants: out, error: null };
}

function validateDimensions(dim) {
  if (!dim || typeof dim !== 'object') return null;
  const length = Number(dim.length);
  const width = Number(dim.width);
  const height = Number(dim.height);
  if (![length, width, height].every((v) => Number.isFinite(v) && v >= 1 && v <= 500)) {
    return null;
  }
  return { length, width, height };
}

const router = express.Router();

function slugify(str) {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

router.get('/', async (req, res) => {
  try {
    const {
      category,
      search,
      sellerId,
      originProvince,
      minRating,
      minPrice,
      maxPrice,
      featured,
      inStock,
      sort = 'featured',
      page = 1,
      limit = 24
    } = req.query;

    const activeSellerIds = await getActiveSellerIds();
    const activeCatalog = { isActive: true, sellerId: { $in: activeSellerIds } };
    const filter = { ...activeCatalog };
    if (category && category !== 'all') filter.category = category;
    if (sellerId && mongoose.isValidObjectId(sellerId)) {
      const allowed = activeSellerIds.some((id) => String(id) === String(sellerId));
      filter.sellerId = allowed ? sellerId : null;
    }
    if (originProvince && originProvince !== 'all') {
      filter.originProvince = new RegExp(`^${String(originProvince).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (minRating !== undefined && minRating !== '') {
      const mr = Number(minRating);
      if (Number.isFinite(mr) && mr > 0) filter.rating = { $gte: mr };
    }
    if (featured === 'true') filter.featured = true;
    if (inStock === 'true') filter.stock = { $gt: 0 };

    if (minPrice !== undefined && minPrice !== '' || maxPrice !== undefined && maxPrice !== '') {
      const priceCond = {};
      if (minPrice !== undefined && minPrice !== '') {
        const minP = Number(minPrice);
        if (!Number.isFinite(minP) || minP < 0) return res.status(400).json({ message: 'Invalid minPrice filter.' });
        priceCond.$gte = minP;
      }
      if (maxPrice !== undefined && maxPrice !== '') {
        const maxP = Number(maxPrice);
        if (!Number.isFinite(maxP) || maxP < 0) return res.status(400).json({ message: 'Invalid maxPrice filter.' });
        priceCond.$lte = maxP;
      }
      if (Object.keys(priceCond).length) filter.priceUSD = priceCond;
    }

    if (search && String(search).trim()) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [
        { 'name.en': rx },
        { 'name.vi': rx },
        { hsCode: rx },
        { sku: rx },
        { sellerName: rx },
        { originProvince: rx }
      ];
    }

    const sortMap = {
      featured: { featured: -1, rating: -1 },
      rating_desc: { rating: -1, reviewCount: -1 },
      price_asc: { priceUSD: 1 },
      price_desc: { priceUSD: -1 },
      weight_asc: { weightKg: 1 },
      newest: { createdAt: -1 }
    };

    const pageNum = Math.max(1, Math.min(10000, parseInt(page, 10) || 1));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 24));

    const [total, provinces, categoryAgg] = await Promise.all([
      Product.countDocuments(filter),
      Product.distinct('originProvince', activeCatalog),
      Product.aggregate([
        { $match: activeCatalog },
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ])
    ]);
    const totalPages = Math.ceil(total / limitNum);
    const effectivePage = totalPages > 0 ? Math.min(pageNum, totalPages) : 1;

    const products = await Product.find(filter)
      .sort({ ...(Object.hasOwn(sortMap, sort) ? sortMap[sort] : sortMap.featured), _id: 1 })
      .skip((effectivePage - 1) * limitNum)
      .limit(limitNum)
      .lean();

    const categoryCounts = Object.fromEntries(categoryAgg.map((row) => [row._id, row.count]));

    res.json({
      products,
      facets: { provinces: provinces.filter(Boolean).sort(), categoryCounts },
      pagination: {
        page: effectivePage,
        limit: limitNum,
        total,
        totalPages
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Fast live search autocomplete suggestions (must precede /:slugOrId)
router.get('/suggest', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 1) return res.json({ suggestions: [] });
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const activeSellerIds = await getActiveSellerIds();
    const suggestions = await Product.find({
      isActive: true,
      sellerId: { $in: activeSellerIds },
      $or: [{ 'name.en': rx }, { 'name.vi': rx }, { sku: rx }, { hsCode: rx }, { sellerName: rx }, { originProvince: rx }]
    })
      .select('slug name priceUSD category images originProvince rating')
      .limit(6)
      .lean();
    res.json({ suggestions });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller's own reviews inbox (must precede /:slugOrId)
router.get('/seller/reviews', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const myProducts = await Product.find({ sellerId: req.user._id }).select('_id name slug images').lean();
    const productMap = new Map(myProducts.map((p) => [String(p._id), p]));
    const productIds = myProducts.map((p) => p._id);

    const [reviews, aggStats] = await Promise.all([
      Review.find({ productId: { $in: productIds } })
        .sort({ createdAt: -1 })
        .limit(120)
        .lean(),
      Review.aggregate([
        { $match: { productId: { $in: productIds } } },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            avg: { $avg: '$rating' },
            repliedCount: {
              $sum: {
                $cond: [{ $gt: [{ $strLenCP: { $ifNull: ['$sellerReply.text', ''] } }, 0] }, 1, 0]
              }
            }
          }
        }
      ])
    ]);

    const formatted = reviews.map((r) => {
      const prod = productMap.get(String(r.productId));
      return {
        ...r,
        images: r.images || [],
        helpfulCount: r.helpfulCount || 0,
        helpfulBy: undefined,
        productName: prod?.name || { en: 'Product', vi: 'Sản phẩm' },
        productSlug: prod?.slug || '',
        productImage: prod?.images?.[0] || ''
      };
    });

    const stats = aggStats[0] || { total: 0, avg: 0, repliedCount: 0 };
    const total = stats.total || 0;
    const repliedCount = stats.repliedCount || 0;
    const avg = total ? Number(stats.avg.toFixed(1)) : 0;

    res.json({
      reviews: formatted,
      summary: { total, avg, unrepliedCount: total - repliedCount, repliedCount }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller replies to a buyer review on their own product (must precede /:slugOrId)
router.patch('/reviews/:reviewId/reply', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const { reviewId } = req.params;
    if (!mongoose.isValidObjectId(reviewId)) {
      return res.status(400).json({ message: 'Invalid review ID.' });
    }
    const text = String(req.body.text || '').trim();
    if (text.length < 2) {
      return res.status(400).json({ message: 'Reply must be at least 2 characters.' });
    }

    const review = await Review.findById(reviewId);
    if (!review) return res.status(404).json({ message: 'Review not found.' });

    const product = await Product.findById(review.productId).select('sellerId slug name').lean();
    if (!product || String(product.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'You can only reply to reviews on your own workshop products.' });
    }

    review.sellerReply = {
      text: text.slice(0, 1000),
      repliedByName: req.user.shopName || req.user.name,
      repliedAt: new Date()
    };
    await review.save();

    const buyer = await User.findById(review.userId).select('preferredLang').lean();
    const buyerLang = buyer?.preferredLang === 'en' ? 'en' : 'vi';
    await createNotification({
      userId: review.userId,
      type: 'system',
      title: `Phản hồi đánh giá từ ${review.sellerReply.repliedByName}`,
      message: review.sellerReply.text.slice(0, 120),
      link: product.slug ? `/${buyerLang}/products/${product.slug}#product-reviews` : `/${buyerLang}/catalog`
    });

    res.json({ review });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Seller or Admin deletes a workshop reply on a review
router.delete('/reviews/:reviewId/reply', requireAuth, requireRoles('seller', 'admin'), async (req, res) => {
  try {
    const { reviewId } = req.params;
    if (!mongoose.isValidObjectId(reviewId)) {
      return res.status(400).json({ message: 'Invalid review ID.' });
    }
    const review = await Review.findById(reviewId);
    if (!review) return res.status(404).json({ message: 'Review not found.' });

    if (req.user.role === 'seller') {
      const product = await Product.findById(review.productId).select('sellerId').lean();
      if (!product || String(product.sellerId) !== String(req.user._id)) {
        return res.status(403).json({ message: 'You can only remove replies on your own workshop products.' });
      }
    }

    review.sellerReply = { text: '', repliedByName: '', repliedAt: null };
    await review.save();
    res.json({ ok: true, review });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Toggle helpful vote on a product review (atomic, blocks self-vote by workshop owner)
router.post('/reviews/:reviewId/helpful', requireAuth, async (req, res) => {
  try {
    const { reviewId } = req.params;
    if (!mongoose.isValidObjectId(reviewId)) {
      return res.status(400).json({ message: 'Invalid review ID.' });
    }
    const review = await Review.findById(reviewId).select('_id productId').lean();
    if (!review) return res.status(404).json({ message: 'Review not found.' });

    if (req.user.role === 'seller') {
      const product = await Product.findById(review.productId).select('sellerId').lean();
      if (product && String(product.sellerId) === String(req.user._id)) {
        return res.status(403).json({ message: 'Workshops cannot vote helpful on reviews of their own products.' });
      }
    }

    const added = await Review.findOneAndUpdate(
      { _id: reviewId, helpfulBy: { $ne: req.user._id } },
      { $addToSet: { helpfulBy: req.user._id }, $inc: { helpfulCount: 1 } },
      { new: true }
    ).select('_id helpfulCount').lean();

    if (added) {
      return res.json({ reviewId: added._id, helpful: true, helpfulCount: added.helpfulCount });
    }

    const removed = await Review.findOneAndUpdate(
      { _id: reviewId, helpfulBy: req.user._id },
      { $pull: { helpfulBy: req.user._id }, $inc: { helpfulCount: -1 } },
      { new: true }
    ).select('_id helpfulCount').lean();

    return res.json({
      reviewId: removed?._id || reviewId,
      helpful: false,
      helpfulCount: Math.max(0, removed?.helpfulCount || 0)
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Seller's own catalog (RBAC enforced)
router.get('/seller/mine', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const products = await Product.find({ sellerId: req.user._id }).sort({ createdAt: -1, _id: -1 }).lean();
    res.json({ products, hsCodesByCategory });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:slugOrId/reviews', optionalAuth, async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne(query).select('_id rating reviewCount').lean();
    if (!product) return res.status(404).json({ message: 'Product not found' });

    const filter = { productId: product._id };
    const starFilter = Number(req.query.rating);
    if (Number.isInteger(starFilter) && starFilter >= 1 && starFilter <= 5) {
      filter.rating = starFilter;
    }
    if (req.query.verifiedOnly === 'true') {
      filter.verifiedPurchase = true;
    }
    if (req.query.withImages === 'true') {
      filter['images.0'] = { $exists: true };
    }

    const sortMap = {
      newest: { createdAt: -1 },
      helpful: { helpfulCount: -1, createdAt: -1 },
      rating_desc: { rating: -1, createdAt: -1 },
      rating_asc: { rating: 1, createdAt: -1 }
    };
    const sortBy = sortMap[req.query.sort] || sortMap.newest;

    const [reviews, allStats] = await Promise.all([
      Review.find(filter).sort(sortBy).limit(50).lean(),
      Review.find({ productId: product._id }).select('rating verifiedPurchase images').lean()
    ]);

    const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let verifiedCount = 0;
    let withImagesCount = 0;
    for (const r of allStats) {
      if (breakdown[r.rating] !== undefined) breakdown[r.rating] += 1;
      if (r.verifiedPurchase) verifiedCount += 1;
      if (Array.isArray(r.images) && r.images.length > 0) withImagesCount += 1;
    }

    const viewerId = req.user ? String(req.user._id) : null;
    const formatted = reviews.map((r) => ({
      ...r,
      images: r.images || [],
      helpfulCount: r.helpfulCount || 0,
      viewerHelpful: viewerId ? (r.helpfulBy || []).some((id) => String(id) === viewerId) : false,
      helpfulBy: undefined
    }));

    res.json({
      reviews: formatted,
      summary: {
        avg: product.rating || 0,
        count: allStats.length || product.reviewCount || 0,
        breakdown,
        verifiedCount,
        withImagesCount
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:slugOrId/reviews', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne({ ...query, isActive: true });
    if (!product) return res.status(404).json({ message: 'Product not found' });
    if (String(product.sellerId) === String(req.user._id)) {
      return res.status(403).json({ message: 'You cannot review your own workshop product.' });
    }

    const rating = Math.round(Number(req.body.rating));
    const comment = String(req.body.comment || '').trim();
    const title = String(req.body.title || '').trim().slice(0, 120);
    const images = sanitizeImageUrls(req.body.images);

    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ message: 'Rating must be between 1 and 5.' });
    }
    if (comment.length < 3) {
      return res.status(400).json({ message: 'Please write a short review (at least 3 characters).' });
    }

    const deliveredOrders = await Order.find({
      userId: req.user._id,
      'items.productId': product._id,
      status: 'delivered'
    }).select('_id totalUSD').lean();

    let purchased = false;
    if (deliveredOrders.length > 0) {
      const refundedClaims = await ReturnRequest.find({
        orderId: { $in: deliveredOrders.map((o) => o._id) },
        status: 'refunded'
      }).select('orderId requestedRefundUSD refundedAmountUSD claimedItems').lean();

      const claimsByOrder = new Map();
      for (const c of refundedClaims) {
        const k = String(c.orderId);
        if (!claimsByOrder.has(k)) claimsByOrder.set(k, []);
        claimsByOrder.get(k).push(c);
      }

      const pidStr = String(product._id);
      purchased = deliveredOrders.some((ord) => {
        const ordClaims = claimsByOrder.get(String(ord._id)) || [];
        if (ordClaims.length === 0) return true;
        const refundedSumCents = ordClaims.reduce((sum, c) => {
          const amt = c.refundedAmountUSD !== null && c.refundedAmountUSD !== undefined ? c.refundedAmountUSD : c.requestedRefundUSD;
          return sum + toCents(amt);
        }, 0);
        if (refundedSumCents >= toCents(ord.totalUSD)) return false;
        const itemWasRefunded = ordClaims.some((c) =>
          Array.isArray(c.claimedItems) && c.claimedItems.some((it) => String(it.productId) === pidStr)
        );
        return !itemWasRefunded;
      });
    }

    const review = await Review.findOneAndUpdate(
      { productId: product._id, userId: req.user._id },
      {
        $set: {
          authorName: req.user.name,
          country: req.user.country || 'US',
          rating,
          title,
          comment: comment.slice(0, 1500),
          images,
          verifiedPurchase: Boolean(purchased)
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );

    const agg = await Review.aggregate([
      { $match: { productId: product._id } },
      { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } }
    ]);
    if (agg[0]) {
      product.rating = Number(agg[0].avg.toFixed(1));
      product.reviewCount = agg[0].count;
      await product.save();
    }

    res.status(201).json({
      review,
      summary: { avg: product.rating, count: product.reviewCount }
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Public Product Q&A routes
router.get('/seller/questions', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const questions = await ProductQuestion.find({ sellerId: req.user._id })
      .sort({ answeredAt: 1, createdAt: -1 })
      .populate('productId', 'name slug sku')
      .limit(100)
      .lean();
    res.json({ questions });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.patch('/questions/:questionId/answer', requireAuth, requireRoles('seller', 'admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.questionId)) {
      return res.status(404).json({ message: 'Question not found.' });
    }
    const answer = String(req.body.answer || '').trim();
    if (answer.length < 3) {
      return res.status(400).json({ message: 'Answer must be at least 3 characters.' });
    }
    const qDoc = await ProductQuestion.findById(req.params.questionId);
    if (!qDoc) return res.status(404).json({ message: 'Question not found.' });
    if (req.user.role === 'seller' && String(qDoc.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the owning workshop can answer this question.' });
    }
    qDoc.answer = answer.slice(0, 1200);
    qDoc.answeredByName = req.user.shopName || req.user.name;
    qDoc.answeredAt = new Date();
    await qDoc.save();

    const prod = await Product.findById(qDoc.productId).select('slug name').lean();
    const asker = await User.findById(qDoc.askerId).select('preferredLang').lean();
    const lang = asker?.preferredLang === 'vi' ? 'vi' : 'en';
    await createNotification({
      userId: qDoc.askerId,
      type: 'qa',
      title: `Câu hỏi sản phẩm đã được trả lời`,
      message: `${qDoc.answeredByName}: ${qDoc.answer.slice(0, 120)}`,
      link: prod?.slug ? `/${lang}/products/${prod.slug}#product-qa` : `/${lang}/catalog`
    });

    res.json({ question: qDoc });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/questions/:questionId', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.questionId)) {
      return res.status(404).json({ message: 'Question not found.' });
    }
    await ProductQuestion.findByIdAndDelete(req.params.questionId);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.get('/:slugOrId/questions', async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne({ ...query, isActive: true }).select('_id').lean();
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    const questions = await ProductQuestion.find({ productId: product._id })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    res.json({ questions });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:slugOrId/questions', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne({ ...query, isActive: true }).select('_id sellerId name').lean();
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    const question = String(req.body.question || '').trim();
    if (question.length < 5) {
      return res.status(400).json({ message: 'Question must be at least 5 characters.' });
    }
    const qDoc = await ProductQuestion.create({
      productId: product._id,
      sellerId: product.sellerId,
      askerId: req.user._id,
      askerName: req.user.name,
      question: question.slice(0, 600)
    });
    await createNotification({
      userId: product.sellerId,
      type: 'qa',
      title: `Câu hỏi mới về ${product.name?.vi || product.name?.en}`,
      message: `${req.user.name}: ${qDoc.question.slice(0, 120)}`,
      link: '/seller/reviews'
    });
    res.status(201).json({ question: qDoc });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/:slugOrId', async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const activeSellerIds = await getActiveSellerIds();
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne({ ...query, isActive: true, sellerId: { $in: activeSellerIds } }).lean();
    if (!product) return res.status(404).json({ message: 'Product not found' });

    const related = await Product.find({
      category: product.category,
      _id: { $ne: product._id },
      isActive: true,
      sellerId: { $in: activeSellerIds }
    })
      .limit(4)
      .lean();

    res.json({ product, related });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const body = req.body;
    const { category = 'handicrafts' } = body;
    const options = getHsCodeOptions(category);
    const { hsCode = options.length === 1 ? options[0].code : '' } = body;
    if (!options.some(({ code }) => code === hsCode)) {
      return res.status(400).json(invalidHsCode);
    }

    const priceUSD = Number(body.priceUSD);
    if (!Number.isFinite(priceUSD) || priceUSD < 1) {
      return res.status(400).json({ field: 'priceUSD', message: 'Retail price must be at least $1.00 USD.' });
    }
    const weightKg = Number(body.weightKg);
    if (!Number.isFinite(weightKg) || weightKg < 0.01) {
      return res.status(400).json({ field: 'weightKg', message: 'Net weight must be at least 0.01 kg.' });
    }
    const dimensionsCm = validateDimensions(body.dimensionsCm);
    if (!dimensionsCm) {
      return res.status(400).json({ field: 'dimensionsCm', message: 'Package dimensions must be between 1 and 500 cm.' });
    }
    const stock = typeof body.stock === 'string' && body.stock.trim() ? Number(body.stock) : body.stock;
    if (!Number.isSafeInteger(stock) || stock < 0) {
      return res.status(400).json({ field: 'stock', message: 'Stock must be a non-negative integer.' });
    }

    const { tiers: tierPricing, error: tierError } = validateTierPricing(priceUSD, body.tierPricing);
    if (tierError) return res.status(400).json({ message: tierError });
    const { variants, error: variantError } = validateVariants(body.variants);
    if (variantError) return res.status(400).json({ message: variantError });

    const cleanImages = sanitizeImageUrls(body.images, 8, true);
    const suffix = crypto.randomBytes(3).toString('hex');
    const baseSlug = slugify(body.name?.en || body.sku) || 'export-item';
    const slug = `${baseSlug}-${suffix}`;
    const product = await Product.create({
      sku: body.sku ? String(body.sku).trim().toUpperCase() : `VB-${suffix.toUpperCase()}`,
      slug,
      name: body.name,
      shortDesc: body.shortDesc || body.name,
      description: body.description || body.name,
      category,
      hsCode,
      originProvince: body.originProvince || req.user.originProvince || 'Ha Noi',
      sellerId: req.user._id,
      sellerName: req.user.shopName || req.user.name,
      priceUSD: Number(priceUSD.toFixed(2)),
      ...(body.compareAtPriceUSD !== undefined && body.compareAtPriceUSD !== '' && Number(body.compareAtPriceUSD) > priceUSD
        ? { compareAtPriceUSD: Number(Number(body.compareAtPriceUSD).toFixed(2)) }
        : {}),
      tierPricing,
      variants,
      weightKg,
      dimensionsCm,
      stock,
      images: cleanImages.length
        ? cleanImages
        : [defaultCategoryImages[category] || '/images/products/ceramics-teapot.jpg'],
      tags: body.tags || ['vietnam-export', category]
    });
    res.status(201).json({ product });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ message: 'A product with that SKU or slug already exists.' });
    }
    res.status(400).json({ message: err.message });
  }
});

router.put('/:id', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Product not found' });
    }
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });

    if (String(product.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Sellers can only edit their own workshop products.' });
    }

    const updatesClassification = req.body.category !== undefined || req.body.hsCode !== undefined;
    const currentClassification = updatesClassification ? { category: product.category, hsCode: product.hsCode } : {};
    if (updatesClassification) {
      const { category = product.category, hsCode = product.hsCode } = req.body;
      if (!getHsCodeOptions(category).some(({ code }) => code === hsCode)) {
        return res.status(400).json(invalidHsCode);
      }
    }

    if (req.body.stockDelta !== undefined) {
      const delta = req.body.stockDelta;
      if (!Number.isSafeInteger(delta) || !delta || Math.abs(delta) > 1000000 || req.body.stock !== undefined) {
        return res.status(400).json({message:'Invalid stock adjustment.'});
      }
      const updated = await Product.findOneAndUpdate(
        {_id:product._id, sellerId:req.user._id, stock:{$gte:Math.max(0,-delta)}},
        {$inc:{stock:delta, __v:1}}, {new:true}
      );
      if (!updated) return res.status(409).json({message:'Không đủ tồn kho. Vui lòng tải lại.'});
      return res.json({product:updated});
    }
    const counting = req.body.stock !== undefined;
    if (counting && (!Number.isSafeInteger(req.body.stock) || req.body.stock < 0)) {
      return res.status(400).json({message:'Invalid stock quantity.'});
    }
    if (counting && !Number.isSafeInteger(req.body.stockVersion)) {
      return res.status(409).json({message:'Cần tải lại tồn kho trước khi kiểm kê.'});
    }
    // NOTE: 'featured' is intentionally excluded — platform curation is Admin-only
    const editable = [
      'name',
      'shortDesc',
      'description',
      'category',
      'hsCode',
      'originProvince',
      'priceUSD',
      'compareAtPriceUSD',
      'variants',
      'tierPricing',
      'weightKg',
      'dimensionsCm',
      'stock',
      'images',
      'isActive'
    ];
    for (const k of editable) {
      if (req.body[k] !== undefined) {
        if (k === 'images') {
          const clean = sanitizeImageUrls(req.body.images, 8, true);
          if (clean.length > 0) product.images = clean;
        } else if (k === 'dimensionsCm') {
          const validDim = validateDimensions(req.body.dimensionsCm);
          if (!validDim) return res.status(400).json({ message: 'Package dimensions must be between 1 and 500 cm.' });
          product.dimensionsCm = validDim;
        } else if (k === 'weightKg') {
          const w = Number(req.body.weightKg);
          if (!Number.isFinite(w) || w < 0.01) return res.status(400).json({ message: 'Net weight must be at least 0.01 kg.' });
          product.weightKg = w;
        } else if (k === 'priceUSD') {
          const p = Number(req.body.priceUSD);
          if (!Number.isFinite(p) || p < 1) return res.status(400).json({ message: 'Retail price must be at least $1.00 USD.' });
          product.priceUSD = Number(p.toFixed(2));
        } else if (k === 'compareAtPriceUSD') {
          const rawC = req.body.compareAtPriceUSD;
          if (rawC === null || rawC === '') {
            product.compareAtPriceUSD = null;
          } else {
            const c = Number(rawC);
            if (!Number.isFinite(c) || c < 0) return res.status(400).json({ message: 'Invalid compareAtPriceUSD.' });
            product.compareAtPriceUSD = c > 0 ? Number(c.toFixed(2)) : null;
          }
        } else if (k === 'variants') {
          const vr = validateVariants(req.body.variants);
          if (vr.error) return res.status(400).json({ message: vr.error });
          product.variants = vr.variants;
        } else {
          product[k] = req.body[k];
        }
      }
    }
    if (req.body.tierPricing !== undefined || req.body.priceUSD !== undefined) {
      const validated = validateTierPricing(Number(product.priceUSD), product.tierPricing);
      if (validated.error) return res.status(400).json({ message: validated.error });
      if (req.body.tierPricing !== undefined) product.tierPricing = validated.tiers;
    }
    const changes = Object.fromEntries(editable.filter(k => req.body[k] !== undefined || product.isModified(k))
      .map(k => [k, product[k]]));
    const updated = await Product.findOneAndUpdate(
      {_id:product._id, sellerId:req.user._id, ...currentClassification, ...(counting && {__v:req.body.stockVersion})},
      {$set:changes, ...(counting && {$inc:{__v:1}})}, {new:true, runValidators:true}
    );
    if (!updated) return res.status(409).json({ message: 'Sản phẩm đã thay đổi. Vui lòng tải lại trước khi cập nhật.' });
    res.json({ product: updated });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Public batch lookup for stored catalog items, including SKUs or slugs from an older seed.
router.post('/by-ids', async (req, res) => {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const validIds = [...new Set(rawIds.map(String).filter((id) => mongoose.isValidObjectId(id)))].slice(0, 100);
    const skuKeys = Array.isArray(req.body?.skus) ? req.body.skus : [];
    const slugKeys = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
    const skus = [...new Set(skuKeys.filter((key) => typeof key === 'string' && key && key.length <= 160)
      .map((key) => key.trim().toUpperCase()).filter(Boolean))].slice(0, 100);
    const slugs = [...new Set(slugKeys.filter((key) => typeof key === 'string' && key && key.length <= 160)
      .map((key) => key.trim().toLowerCase()).filter(Boolean))].slice(0, 100);
    const selectors = [
      ...(validIds.length ? [{ _id: { $in: validIds } }] : []),
      ...(skus.length ? [{ sku: { $in: skus } }] : []),
      ...(slugs.length ? [{ slug: { $in: slugs } }] : [])
    ];
    if (!selectors.length) return res.json({ products: [] });

    const products = await Product.find({ $or: selectors, isActive: true }).lean();
    const sellerIds = [...new Set(products.map((p) => String(p.sellerId)).filter(Boolean))];
    const activeSellers = sellerIds.length
      ? await User.find({
          _id: { $in: sellerIds },
          role: 'seller',
          isActive: true,
          approvalStatus: { $nin: ['pending', 'rejected'] }
        }).select('_id').lean()
      : [];
    const activeSet = new Set(activeSellers.map((s) => String(s._id)));
    res.json({ products: products.filter((p) => activeSet.has(String(p.sellerId))) });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin moderation queue for products & reviews
router.get('/admin/moderation', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const q = String(req.query.search || '').trim();
    const rx = q ? new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
    const prodFilter = rx ? { $or: [{ 'name.en': rx }, { 'name.vi': rx }, { sku: rx }, { sellerName: rx }] } : {};
    const revFilter = rx ? { $or: [{ comment: rx }, { title: rx }, { userName: rx }] } : {};

    const [products, reviews] = await Promise.all([
      Product.find(prodFilter)
        .sort({ updatedAt: -1 })
        .limit(50)
        .select('sku slug name sellerName category priceUSD stock isActive featured rating reviewCount images')
        .lean(),
      Review.find(revFilter)
        .sort({ createdAt: -1 })
        .limit(50)
        .populate('productId', 'name slug sku')
        .lean()
    ]);

    res.json({ products, reviews });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin moderate product visibility & featured curation
router.patch('/:id/moderate', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Product not found' });
    }
    const patch = {};
    if (typeof req.body.isActive === 'boolean') patch.isActive = req.body.isActive;
    if (typeof req.body.featured === 'boolean') patch.featured = req.body.featured;
    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ message: 'No moderation changes provided.' });
    }
    if (patch.isActive === true) {
      const existingProd = await Product.findById(req.params.id).select('sellerId').lean();
      if (!existingProd) return res.status(404).json({ message: 'Product not found' });
      const sellerActive = await User.exists({ _id: existingProd.sellerId, role: 'seller', isActive: true });
      if (!sellerActive) {
        return res.status(409).json({
          error: 'SELLER_SUSPENDED',
          message: 'Không thể bật lại sản phẩm khi tài khoản xưởng đang bị khóa.'
        });
      }
    }
    const updated = await Product.findByIdAndUpdate(req.params.id, { $set: patch }, { new: true });
    if (!updated) return res.status(404).json({ message: 'Product not found' });

    await recordAudit({
      action: 'ADMIN_PRODUCT_MODERATED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      resource: updated.sku,
      details: { productId: String(updated._id), ...patch, note: String(req.body.note || '').trim().slice(0, 300) }
    });

    res.json({ product: updated });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin deletes spam/abusive review and recalculates product rating atomically
router.delete('/reviews/:reviewId', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.reviewId)) {
      return res.status(404).json({ message: 'Review not found' });
    }
    const removed = await Review.findByIdAndDelete(req.params.reviewId).lean();
    if (!removed) return res.status(404).json({ message: 'Review not found' });

    const remaining = await Review.find({ productId: removed.productId }).select('rating').lean();
    const reviewCount = remaining.length;
    const rating = reviewCount
      ? Number((remaining.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviewCount).toFixed(2))
      : 0;
    await Product.updateOne({ _id: removed.productId }, { $set: { rating, reviewCount } });

    await recordAudit({
      action: 'ADMIN_REVIEW_DELETED',
      severity: 'warn',
      actor: req.user,
      ip: req.ip,
      resource: String(removed._id),
      details: { productId: String(removed.productId), userName: removed.userName, rating: removed.rating }
    });

    res.json({ ok: true, productRating: rating, reviewCount });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.delete('/:id', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Product not found' });
    }
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });
    if (String(product.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Forbidden: cannot delete another workshop product.' });
    }
    product.isActive = false;
    await product.save();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

export default router;
