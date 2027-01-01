import mongoose from 'mongoose';

const claimedItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, default: '' },
    nameEn: { type: String, default: '' },
    nameVi: { type: String, default: '' },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sellerName: { type: String, default: '' },
    qty: { type: Number, required: true, min: 1 },
    unitPriceUSD: { type: Number, required: true, min: 0 },
    requestedAmountUSD: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const sellerResponseSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sellerName: { type: String, default: '' },
    decision: { type: String, enum: ['agree', 'dispute'], required: true },
    comment: { type: String, required: true, trim: true, maxlength: 1200 },
    evidenceImages: { type: [String], default: [] },
    respondedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const returnRequestSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reason: {
      type: String,
      enum: ['shipment_issue', 'damaged_in_transit', 'wrong_item', 'not_as_described', 'missing_parts', 'customs_issue'],
      required: true
    },
    description: { type: String, required: true, trim: true, maxlength: 1500 },
    evidenceImages: { type: [String], default: [] },
    claimedItems: { type: [claimedItemSchema], default: [] },
    resolutionType: {
      type: String,
      enum: ['refund', 'exchange'],
      default: 'refund'
    },
    returnTrackingNumber: { type: String, default: '', trim: true, maxlength: 120 },
    faultParty: {
      type: String,
      enum: ['unassigned', 'seller', 'carrier', 'platform', 'customs'],
      default: 'unassigned'
    },
    inventoryDisposition: {
      type: String,
      enum: ['none', 'restock', 'damaged_writeoff'],
      default: 'none'
    },
    restockApplied: { type: Boolean, default: false },
    sellerResponses: { type: [sellerResponseSchema], default: [] },
    requestedRefundUSD: { type: Number, required: true, min: 0 },
    refundedAmountUSD: { type: Number, default: null, min: 0 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'refunded'],
      default: 'pending',
      index: true
    },
    resolutionNote: { type: String, default: '', maxlength: 1200 },
    resolvedByName: { type: String, default: '' },
    resolvedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

returnRequestSchema.index({ createdAt: -1 });
returnRequestSchema.index({ 'claimedItems.sellerId': 1, createdAt: -1 });
returnRequestSchema.index(
  { orderId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'approved'] } },
    name: 'uniq_active_return_per_order'
  }
);

export default mongoose.model('ReturnRequest', returnRequestSchema);
