import mongoose from 'mongoose';

const productQuestionSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    askerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    askerName: { type: String, required: true, trim: true },
    question: { type: String, required: true, trim: true, maxlength: 600 },
    answer: { type: String, default: '', trim: true, maxlength: 1200 },
    answeredByName: { type: String, default: '' },
    answeredAt: { type: Date, default: null }
  },
  { timestamps: true }
);

productQuestionSchema.index({ productId: 1, createdAt: -1 });

export default mongoose.model('ProductQuestion', productQuestionSchema);
