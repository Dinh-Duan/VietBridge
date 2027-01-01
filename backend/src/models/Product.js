import mongoose from 'mongoose';

const tierPricingSchema = new mongoose.Schema(
  {
    minQty: { type: Number, required: true, min: 2 },
    priceUSD: { type: Number, required: true, min: 0.01 }
  },
  { _id: false }
);

const variantSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, uppercase: true, trim: true },
    labelEn: { type: String, required: true, trim: true },
    labelVi: { type: String, required: true, trim: true },
    priceUSD: { type: Number, required: true, min: 1 },
    stock: { type: Number, required: true, default: 20, min: 0, validate: Number.isSafeInteger },
    weightKg: { type: Number, required: true, min: 0.01 }
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: {
      vi: { type: String, required: true },
      en: { type: String, required: true }
    },
    shortDesc: {
      vi: { type: String, required: true },
      en: { type: String, required: true }
    },
    description: {
      vi: { type: String, required: true },
      en: { type: String, required: true }
    },
    category: {
      type: String,
      enum: ['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles'],
      required: true,
      index: true
    },
    hsCode: { type: String, required: true },
    originProvince: { type: String, required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sellerName: { type: String, required: true },
    priceUSD: { type: Number, required: true, min: 1 },
    compareAtPriceUSD: { type: Number, default: null, min: 0 },
    tierPricing: { type: [tierPricingSchema], default: [] },
    variants: { type: [variantSchema], default: [] },
    weightKg: { type: Number, required: true, min: 0.01 },
    dimensionsCm: {
      length: { type: Number, required: true, min: 1 },
      width: { type: Number, required: true, min: 1 },
      height: { type: Number, required: true, min: 1 }
    },
    restoredOrders: { type: [mongoose.Schema.Types.ObjectId], select: false, default: undefined },
    stock: { type: Number, required: true, default: 50, min: 0, validate: Number.isSafeInteger },
    images: { type: [String], default: [] },
    tags: { type: [String], default: [] },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    featured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

productSchema.index({ 'name.en': 'text', 'name.vi': 'text', tags: 'text', hsCode: 'text' });

export default mongoose.model('Product', productSchema);
