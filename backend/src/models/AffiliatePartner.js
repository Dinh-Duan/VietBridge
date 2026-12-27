import mongoose from 'mongoose';

const affiliatePartnerSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    channel: {
      type: String,
      enum: ['youtube', 'instagram', 'tiktok', 'blog', 'pinterest', 'social'],
      default: 'social'
    },
    country: { type: String, default: 'US', uppercase: true, trim: true },
    commissionRate: { type: Number, default: 0.08, min: 0.01, max: 0.5 },
    totalClicks: { type: Number, default: 0 },
    suspiciousClicks: { type: Number, default: 0 },
    conversions: { type: Number, default: 0 },
    revenueUSD: { type: Number, default: 0 },
    commissionUSD: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('AffiliatePartner', affiliatePartnerSchema);
