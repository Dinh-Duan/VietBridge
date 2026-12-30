import mongoose from 'mongoose';

const eventLogSchema = new mongoose.Schema(
  {
    sessionId: { type: String, required: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    eventType: {
      type: String,
      enum: [
        'page_view',
        'product_view',
        'add_to_cart',
        'shipping_estimated',
        'begin_checkout',
        'cart_abandoned',
        'purchase'
      ],
      required: true,
      index: true
    },
    path: { type: String, default: '/' },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
    category: { type: String, default: '' },
    country: { type: String, default: 'US', uppercase: true, index: true },
    currency: { type: String, default: 'USD', uppercase: true },
    cartValueUSD: { type: Number, default: 0 },
    shippingFeeUSD: { type: Number, default: 0 },
    shippingRatio: { type: Number, default: 0 },
    hasShippingQuote: { type: Boolean, default: undefined },
    utmSource: { type: String, default: 'direct', index: true },
    utmMedium: { type: String, default: 'none' },
    utmCampaign: { type: String, default: 'organic' },
    deviceType: { type: String, enum: ['desktop', 'mobile', 'tablet'], default: 'desktop' },
    ip: { type: String, default: '127.0.0.1' },
    isSuspiciousBot: { type: Boolean, default: false, index: true }
  },
  { timestamps: true }
);

eventLogSchema.index({ createdAt: -1 });

export default mongoose.model('EventLog', eventLogSchema);
