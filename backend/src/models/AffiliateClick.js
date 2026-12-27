import mongoose from 'mongoose';

const affiliateClickSchema = new mongoose.Schema(
  {
    partnerCode: { type: String, required: true, uppercase: true, trim: true, index: true },
    ipHash: { type: String, required: true, index: true },
    sessionId: { type: String, default: 'anon' },
    landingPath: { type: String, default: '/' },
    isSuspicious: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

affiliateClickSchema.index({ partnerCode: 1, ipHash: 1, createdAt: -1 });
affiliateClickSchema.index({ createdAt: -1 });

export default mongoose.model('AffiliateClick', affiliateClickSchema);
