import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema(
  {
    buyerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    lastMessageText: { type: String, default: '', maxlength: 300 },
    lastMessageAt: { type: Date, default: Date.now, index: true },
    lastSenderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    unreadByBuyer: { type: Number, default: 0, min: 0 },
    unreadBySeller: { type: Number, default: 0, min: 0 }
  },
  { timestamps: true }
);

conversationSchema.index({ buyerId: 1, sellerId: 1 }, { unique: true });

export default mongoose.model('Conversation', conversationSchema);
