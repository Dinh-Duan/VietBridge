import mongoose from 'mongoose';

const wholesaleInquirySchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    buyerName: { type: String, required: true },
    buyerEmail: { type: String, required: true },
    destinationCountry: { type: String, default: 'US', uppercase: true },
    requestedQty: { type: Number, required: true, min: 5 },
    targetUnitPriceUSD: { type: Number, default: 0, min: 0 },
    incoterms: { type: String, enum: ['DDP', 'DAP', 'FOB'], default: 'DDP' },
    notes: { type: String, default: '', maxlength: 1200 },
    status: {
      type: String,
      enum: ['open', 'quoted', 'accepted', 'declined', 'cancelled'],
      default: 'open',
      index: true
    },
    quotedUnitPriceUSD: { type: Number, default: null },
    leadTimeDays: { type: Number, default: null },
    sellerNote: { type: String, default: '', maxlength: 1200 },
    quotedAt: { type: Date, default: null }
  },
  { timestamps: true, optimisticConcurrency:true }
);

wholesaleInquirySchema.index({ createdAt: -1 });

export function quoteExpiresAt(inquiry) {
  const start = inquiry.quotedAt ?? inquiry.updatedAt;
  return new Date(new Date(start).getTime() + 30 * 86400_000);
}

export default mongoose.model('WholesaleInquiry', wholesaleInquirySchema);
