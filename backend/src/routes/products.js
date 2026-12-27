import express from 'express';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import Review from '../models/Review.js';
import ProductQuestion from '../models/ProductQuestion.js';
import Order from '../models/Order.js';
import { optionalAuth, requireAuth, requireRoles } from '../middleware/auth.js';

function sanitizeImageUrls(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((u) => String(u || '').trim())
    .filter((u) => u.startsWith('/uploads/') || u.startsWith('https://') || u.startsWith('http://'))
    .slice(0, 4);
}
import { createNotification } from '../services/notificationService.js';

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

    const filter = { isActive: true };
    if (category && category !== 'all') filter.category = category;
    if (sellerId && mongoose.isValidObjectId(sellerId)) filter.sellerId = sellerId;
    if (originProvince && originProvince !== 'all') {
      filter.originProvince = new RegExp(`^${String(originProvince).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    if (minRating !== undefined && minRating !== '' && Number(minRating) > 0) {
      filter.rating = { $gte: Number(minRating) };
    }
    if (featured === 'true') filter.featured = true;
    if (inStock === 'true') filter.stock = { $gt: 0 };

    if (minPrice || maxPrice) {
      filter.priceUSD = {};
      if (minPrice) filter.priceUSD.$gte = Number(minPrice);
      if (maxPrice) filter.priceUSD.$lte = Number(maxPrice);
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

    const [products, total, provinces] = await Promise.all([
      Product.find(filter)
        .sort({ ...(Object.hasOwn(sortMap, sort) ? sortMap[sort] : sortMap.featured), _id: 1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Product.countDocuments(filter),
      Product.distinct('originProvince', { isActive: true })
    ]);

    res.json({
      products,
      facets: { provinces: provinces.filter(Boolean).sort() },
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum)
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
    const suggestions = await Product.find({
      isActive: true,
      $or: [{ 'name.en': rx }, { 'name.vi': rx }, { hsCode: rx }, { sellerName: rx }, { originProvince: rx }]
    })
      .select('slug name priceUSD category images originProvince rating')
      .limit(6)
      .lean();
    res.json({ suggestions });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller answers a product Q&A question (must precede /:slugOrId)
router.patch('/questions/:questionId/answer', requireAuth, requireRoles('seller', 'admin'), async (req, res) => {
  try {
    const { questionId } = req.params;
    if (!mongoose.isValidObjectId(questionId)) {
      return res.status(404).json({ message: 'Question not found.' });
    }
    const qDoc = await ProductQuestion.findById(questionId);
    if (!qDoc) return res.status(404).json({ message: 'Question not found.' });

    const product = await Product.findById(qDoc.productId).select('sellerId slug name').lean();
    if (req.user.role === 'seller' && String(product?.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the owning workshop or admin can answer this question.' });
    }

    const answer = String(req.body.answer || '').trim();
    if (answer.length < 2) return res.status(400).json({ message: 'Answer cannot be empty.' });

    qDoc.answer = answer.slice(0, 1200);
    qDoc.answeredByName = req.user.shopName || req.user.name;
    qDoc.answeredByRole = req.user.role;
    qDoc.answeredAt = new Date();
    await qDoc.save();

    await createNotification({
      userId: qDoc.askerId,
      type: 'qa',
      title: `Câu hỏi về "${product?.name?.vi || 'sản phẩm'}" đã được trả lời`,
      message: `${qDoc.answeredByName}: ${qDoc.answer.slice(0, 120)}`,
      link: product?.slug ? `/vi/products/${product.slug}` : '/vi/catalog'
    });

    res.json({ question: qDoc });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Seller's Product Q&A inbox (must precede /:slugOrId)
router.get('/seller/questions', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const myProducts = await Product.find({ sellerId: req.user._id }).select('_id name slug').lean();
    const productMap = new Map(myProducts.map((p) => [String(p._id), p]));
    const productIds = myProducts.map((p) => p._id);

    const questions = await ProductQuestion.find({ productId: { $in: productIds } })
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      questions: questions.map((q) => {
        const prod = productMap.get(String(q.productId));
        return {
          ...q,
          productName: prod?.name || { en: 'Product', vi: 'Sản phẩm' },
          productSlug: prod?.slug || ''
        };
      })
    });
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

    const reviews = await Review.find({ productId: { $in: productIds } })
      .sort({ createdAt: -1 })
      .limit(120)
      .lean();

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

    const total = formatted.length;
    const unrepliedCount = formatted.filter((r) => !r.sellerReply?.text).length;
    const avg = total
      ? Number((formatted.reduce((sum, r) => sum + (r.rating || 0), 0) / total).toFixed(1))
      : 0;

    res.json({
      reviews: formatted,
      summary: { total, avg, unrepliedCount, repliedCount: total - unrepliedCount }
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

    await createNotification({
      userId: review.userId,
      type: 'system',
      title: `Phản hồi đánh giá từ ${review.sellerReply.repliedByName}`,
      message: review.sellerReply.text.slice(0, 120),
      link: product.slug ? `/vi/products/${product.slug}#product-reviews` : '/vi/catalog'
    });

    res.json({ review });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Toggle helpful vote on a product review (must precede /:slugOrId)
router.post('/reviews/:reviewId/helpful', requireAuth, async (req, res) => {
  try {
    const { reviewId } = req.params;
    if (!mongoose.isValidObjectId(reviewId)) {
      return res.status(400).json({ message: 'Invalid review ID.' });
    }
    const review = await Review.findById(reviewId);
    if (!review) return res.status(404).json({ message: 'Review not found.' });

    const uid = String(req.user._id);
    const alreadyVoted = (review.helpfulBy || []).some((id) => String(id) === uid);
    if (alreadyVoted) {
      review.helpfulBy = review.helpfulBy.filter((id) => String(id) !== uid);
    } else {
      review.helpfulBy.push(req.user._id);
    }
    review.helpfulCount = review.helpfulBy.length;
    await review.save();

    res.json({
      reviewId: review._id,
      helpful: !alreadyVoted,
      helpfulCount: review.helpfulCount
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Seller's own catalog (RBAC enforced)
router.get('/seller/mine', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const products = await Product.find({ sellerId: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json({ products });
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

router.post('/:slugOrId/reviews', requireAuth, async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne({ ...query, isActive: true });
    if (!product) return res.status(404).json({ message: 'Product not found' });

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

    const purchased = await Order.exists({
      userId: req.user._id,
      'items.productId': product._id,
      status: { $ne: 'cancelled' }
    });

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

router.get('/:slugOrId/questions', async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne(query).select('_id').lean();
    if (!product) return res.status(404).json({ message: 'Product not found.' });

    const questions = await ProductQuestion.find({ productId: product._id })
      .sort({ createdAt: -1 })
      .limit(40)
      .lean();
    res.json({ questions });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

router.post('/:slugOrId/questions', requireAuth, async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne({ ...query, isActive: true }).select('_id sellerId slug name').lean();
    if (!product) return res.status(404).json({ message: 'Product not found.' });

    const questionText = String(req.body.question || '').trim();
    if (questionText.length < 4) {
      return res.status(400).json({ message: 'Question must be at least 4 characters.' });
    }

    const created = await ProductQuestion.create({
      productId: product._id,
      askerId: req.user._id,
      askerName: req.user.name,
      question: questionText.slice(0, 800)
    });

    await createNotification({
      userId: product.sellerId,
      type: 'qa',
      title: `Câu hỏi mới về ${product.name.vi || product.name.en}`,
      message: `${req.user.name}: ${created.question.slice(0, 120)}`,
      link: `/vi/products/${product.slug}`
    });

    res.status(201).json({ question: created });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.get('/:slugOrId', async (req, res) => {
  try {
    const key = req.params.slugOrId;
    const query = mongoose.isValidObjectId(key) ? { _id: key } : { slug: key };
    const product = await Product.findOne({ ...query, isActive: true }).lean();
    if (!product) return res.status(404).json({ message: 'Product not found' });

    const related = await Product.find({
      category: product.category,
      _id: { $ne: product._id },
      isActive: true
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
    const slug = `${slugify(body.name?.en || body.sku)}-${Date.now().toString().slice(-4)}`;
    const product = await Product.create({
      sku: body.sku || `VB-${Date.now().toString().slice(-6)}`,
      slug,
      name: body.name,
      shortDesc: body.shortDesc || body.name,
      description: body.description || body.name,
      category: body.category || 'handicrafts',
      hsCode: body.hsCode || '4602.12',
      originProvince: body.originProvince || req.user.originProvince || 'Ha Noi',
      sellerId: req.user._id,
      sellerName: req.user.shopName || req.user.name,
      priceUSD: Number(body.priceUSD),
      tierPricing: body.tierPricing || [
        { minQty: 5, priceUSD: Number((Number(body.priceUSD) * 0.92).toFixed(2)) },
        { minQty: 15, priceUSD: Number((Number(body.priceUSD) * 0.85).toFixed(2)) }
      ],
      weightKg: Number(body.weightKg || 0.5),
      dimensionsCm: body.dimensionsCm || { length: 25, width: 20, height: 12 },
      stock: Number(body.stock ?? 50),
      images: body.images?.length
        ? body.images
        : ['https://images.unsplash.com/photo-1610701596007-11502861dcfa?auto=format&fit=crop&w=700&q=80'],
      tags: body.tags || ['vietnam-export', body.category || 'handicrafts']
    });
    res.status(201).json({ product });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.put('/:id', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ message: 'Product not found' });

    if (String(product.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Sellers can only edit their own workshop products.' });
    }

    const editable = [
      'name',
      'shortDesc',
      'description',
      'category',
      'hsCode',
      'originProvince',
      'priceUSD',
      'tierPricing',
      'weightKg',
      'dimensionsCm',
      'stock',
      'images',
      'featured',
      'isActive'
    ];
    const previousPriceUSD = product.priceUSD;
    for (const k of editable) {
      if (req.body[k] !== undefined) product[k] = req.body[k];
    }
    if (
      req.body.priceUSD !== undefined &&
      req.body.tierPricing === undefined &&
      Number(req.body.priceUSD) !== previousPriceUSD
    ) {
      const nextPrice = Number(product.priceUSD);
      product.tierPricing = [
        { minQty: 5, priceUSD: Number((nextPrice * 0.92).toFixed(2)) },
        { minQty: 15, priceUSD: Number((nextPrice * 0.85).toFixed(2)) }
      ];
    }
    await product.save();
    res.json({ product });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

router.delete('/:id', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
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
