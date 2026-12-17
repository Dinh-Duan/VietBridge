import express from 'express';
import mongoose from 'mongoose';
import Product from '../models/Product.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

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
      price_asc: { priceUSD: 1 },
      price_desc: { priceUSD: -1 },
      weight_asc: { weightKg: 1 },
      newest: { createdAt: -1 }
    };

    const pageNum = Math.max(1, Math.min(10000, parseInt(page, 10) || 1));
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 24));

    const [products, total] = await Promise.all([
      Product.find(filter)
        .sort({ ...(Object.hasOwn(sortMap, sort) ? sortMap[sort] : sortMap.featured), _id: 1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Product.countDocuments(filter)
    ]);

    res.json({
      products,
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

// Seller's own catalog (RBAC enforced)
router.get('/seller/mine', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const products = await Product.find({ sellerId: req.user._id }).sort({ createdAt: -1 }).lean();
    res.json({ products });
  } catch (err) {
    res.status(500).json({ message: err.message });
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
    for (const k of editable) {
      if (req.body[k] !== undefined) product[k] = req.body[k];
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
