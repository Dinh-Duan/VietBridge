import mongoose from 'mongoose';

const voucherSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    description: {
      vi: { type: String, required: true },
      en: { type: String, required: true }
    },
    discountType: {
      type: String,
      enum: ['percent', 'fixed_usd', 'free_shipping'],
      required: true
    },
    discountValue: { type: Number, required: true, min: 0 },
    minOrderUSD: { type: Number, default: 0, min: 0 },
    applicableCountries: { type: [String], default: [] }, // empty = global
    utmCampaign: { type: String, default: '' },
    maxUses: { type: Number, default: 1000, min: 1 },
    maxUsesPerUser: { type: Number, default: 0, min: 0 }, // 0 = unlimited
    restoredOrders: { type: [mongoose.Schema.Types.ObjectId], select: false, default: undefined },
    usedCount: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    sellerName: { type: String, default: '' },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('Voucher', voucherSchema);
