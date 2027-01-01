import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: {
      type: String,
      enum: ['order', 'rfq', 'return', 'message', 'qa', 'system'],
      default: 'system'
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, required: true, trim: true, maxlength: 400 },
    link: { type: String, default: '' },
    dedupeKey: { type: String, default: undefined },
    isRead: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index(
  { dedupeKey: 1 },
  {
    unique: true,
    partialFilterExpression: { dedupeKey: { $type: 'string', $gt: '' } },
    name: 'uniq_notification_dedupe_key'
  }
);

export default mongoose.model('Notification', notificationSchema);
