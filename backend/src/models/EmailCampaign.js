import mongoose from 'mongoose';

const emailCampaignSchema = new mongoose.Schema(
  {
    campaignName: { type: String, required: true },
    triggerType: {
      type: String,
      enum: ['order_confirmation', 'cart_recovery', 'seasonal_promo'],
      required: true
    },
    recipientEmail: { type: String, required: true },
    recipientName: { type: String, default: 'Valued Buyer' },
    country: { type: String, required: true, uppercase: true, index: true },
    timezone: { type: String, required: true },
    language: { type: String, enum: ['vi', 'en'], default: 'en' },
    targetLocalHour: { type: Number, default: 9 },
    targetLocalMinute: { type: Number, default: 30 },
    scheduledLocalDisplay: { type: String, required: true },
    scheduledUtcAt: { type: Date, required: true },
    sentAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['scheduled', 'sent', 'opened', 'clicked', 'cancelled'],
      default: 'scheduled',
      index: true
    },
    isTimezoneOptimized: { type: Boolean, default: true },
    subject: { type: String, required: true },
    htmlBody: { type: String, required: true },
    orderNumber: { type: String, default: '' },
    utmCampaign: { type: String, default: 'timezone_email' }
  },
  { timestamps: true }
);

emailCampaignSchema.index({ createdAt: -1 });
emailCampaignSchema.index(
  { orderNumber: 1, triggerType: 1 },
  {
    unique: true,
    partialFilterExpression: {
      triggerType: 'order_confirmation',
      orderNumber: { $type: 'string', $gt: '' }
    }
  }
);

export default mongoose.model('EmailCampaign', emailCampaignSchema);
