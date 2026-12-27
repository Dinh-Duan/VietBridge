import mongoose from 'mongoose';

const directMessageSchema = new mongoose.Schema(
  {
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true, index: true },
    senderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ['customer', 'seller'], required: true },
    senderName: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    productRef: {
      productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
      slug: { type: String, default: '' },
      nameEn: { type: String, default: '' },
      nameVi: { type: String, default: '' },
      priceUSD: { type: Number, default: 0 },
      image: { type: String, default: '' }
    },
    readAt: { type: Date, default: null }
  },
  { timestamps: true }
);

directMessageSchema.index({ conversationId: 1, createdAt: 1 });

export default mongoose.model('DirectMessage', directMessageSchema);
