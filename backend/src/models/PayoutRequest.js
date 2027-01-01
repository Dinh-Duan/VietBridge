import mongoose from 'mongoose';

const payoutRequestSchema = new mongoose.Schema(
  {
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sellerName: { type: String, required: true, trim: true },
    amountUSD: { type: Number, required: true, min: 10 },
    bankName: { type: String, required: true, trim: true, maxlength: 120 },
    accountNo: { type: String, required: true, trim: true, maxlength: 60 },
    accountHolder: { type: String, required: true, trim: true, maxlength: 120 },
    note: { type: String, default: '', trim: true, maxlength: 500 },
    idempotencyKey: { type: String, default: undefined },
    status: {
      type: String,
      enum: ['pending', 'approved', 'paid', 'rejected', 'cancelled'],
      default: 'pending',
      index: true
    },
    resolutionNote: { type: String, default: '', trim: true, maxlength: 600 },
    resolvedByName: { type: String, default: '' },
    resolvedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

payoutRequestSchema.index({ createdAt: -1 });
payoutRequestSchema.index(
  { sellerId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
    name: 'uniq_payout_idempotency_per_seller'
  }
);

export default mongoose.model('PayoutRequest', payoutRequestSchema);
