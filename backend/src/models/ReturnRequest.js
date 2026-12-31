import mongoose from 'mongoose';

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
returnRequestSchema.index(
  { orderId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['pending', 'approved'] } },
    name: 'uniq_active_return_per_order'
  }
);

export default mongoose.model('ReturnRequest', returnRequestSchema);
