import mongoose from 'mongoose';

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    sku: { type: String, required: true },
    variantSku: { type: String, default: '' },
    variantLabel: { type: String, default: '' },
    slug: { type: String, default: '' },
    nameEn: { type: String, required: true },
    nameVi: { type: String, required: true },
    category: { type: String, required: true },
    hsCode: { type: String, required: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    sellerName: { type: String, required: true },
    originProvince: { type: String, required: true },
    qty: { type: Number, required: true, min: 1, max: 200, validate: Number.isInteger },
    unitPriceUSD: { type: Number, required: true },
    lineTotalUSD: { type: Number, required: true },
    weightKg: { type: Number, required: true },
    dimensionsCm: {
      length: Number,
      width: Number,
      height: Number
    }
  },
  { _id: false }
);

const timelineSchema = new mongoose.Schema(
  {
    status: String,
    location: String,
    note: String,
    timestamp: { type: Date, default: Date.now }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    buyerName: { type: String, required: true },
    buyerEmail: { type: String, required: true },
    buyerTimezone: { type: String, default: 'America/New_York' },
    shippingAddress: {
      fullName: String,
      street: String,
      city: String,
      postalCode: String,
      country: String,
      phone: String
    },
    items: { type: [orderItemSchema], required: true },
    destinationCountry: { type: String, required: true, uppercase: true, index: true },
    currency: { type: String, required: true, uppercase: true },
    exchangeRateAtOrder: { type: Number, required: true },
    incoterms: { type: String, enum: ['DDP', 'DAP'], default: 'DDP' },
    carrier: { type: String, required: true },
    carrierName: { type: String, required: true },
    trackingNumber: { type: String, default: '', trim: true, maxlength: 80 },
    orderNote: { type: String, default: '', maxlength: 500 },
    giftWrap: { type: Boolean, default: false },
    giftMessage: { type: String, default: '', maxlength: 300 },
    actualWeightKg: { type: Number, required: true },
    volumetricWeightKg: { type: Number, required: true },
    chargeableWeightKg: { type: Number, required: true },
    subtotalUSD: { type: Number, required: true },
    shippingFeeUSD: { type: Number, required: true },
    importDutyUSD: { type: Number, required: true },
    vatUSD: { type: Number, required: true },
    discountUSD: { type: Number, default: 0 },
    voucherCode: { type: String, default: '' },
    totalUSD: { type: Number, required: true },
    totalLocal: { type: Number, required: true },
    shippingToOrderRatio: { type: Number, required: true }, // shippingFeeUSD / subtotalUSD
    status: {
      type: String,
      enum: [
        'pending_payment',
        'paid',
        'processing',
        'packed',
        'customs_clearance',
        'cleared',
        'in_transit',
        'delivered',
        'lost',
        'cancelled'
      ],
      default: 'paid',
      index: true
    },
    customsHours: { type: Number, default: 0 },
    transitHours: { type: Number, default: 0 },
    customsHoursConfirmed: { type: Boolean, default: false },
    transitHoursConfirmed: { type: Boolean, default: false },
    readySellerIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: []
    },
    timeline: { type: [timelineSchema], default: [] },
    payment: {
      provider: { type: String, enum: ['stripe_sandbox', 'vietqr_dynamic', 'vnpay_sandbox'], default: 'stripe_sandbox' },
      sandboxRef: String,
      hmacSignature: String,
      integrityVerified: { type: Boolean, default: true },
      paidAt: Date,
      status: { type: String, enum: ['pending', 'succeeded', 'failed'], default: 'succeeded' }
    },
    utm: {
      source: { type: String, default: 'direct' },
      medium: { type: String, default: 'none' },
      campaign: { type: String, default: 'organic' }
    },
    idempotencyKey: { type: String, default: undefined },
    affiliateCode: { type: String, default: '', uppercase: true, trim: true, index: true },
    affiliateCommissionUSD: { type: Number, default: 0 },
    inquiryId: { type: mongoose.Schema.Types.ObjectId, ref: 'WholesaleInquiry' },
    cancellation: {
      state: { type: String, enum: ['requested', 'declined', 'recovering', 'completed'] },
      notificationPending: { type: Boolean, default: false },
      reason: String,
      requestedAt: Date,
      requestCount: { type: Number, default: 0 },
      skipRestockSellerIds: {
        type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
        default: []
      },
      recallResponses: [{
        _id: false,
        sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
        canRecall: { type: Boolean, required: true },
        respondedAt: { type: Date, required: true }
      }],
      resolvedAt: Date,
      decisionNote: String,
      refundUSD: Number,
      refundedAt: Date
    },
    deliveredAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    documentId: { type: mongoose.Schema.Types.ObjectId, ref: 'CustomsDocument', default: null },
    documentNumber: { type: String, default: '' },
    postCheckout: {
      documentStatus: { type: String, enum: ['pending', 'ready', 'failed'], default: 'ready' },
      emailStatus: { type: String, enum: ['pending', 'ready', 'failed'], default: 'ready' },
      affiliateRecorded: { type: Boolean, default: false },
      purchaseEventRecorded: { type: Boolean, default: false },
      notificationSent: { type: Boolean, default: false },
      language: { type: String, default: 'en' },
      sessionId: { type: String, default: 'live-session' },
      lastError: { type: String, default: '' },
      retryCount: { type: Number, default: 0 },
      lastAttemptAt: { type: Date, default: null }
    }
  },
  { timestamps: true }
);

orderSchema.index(
  { inquiryId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      inquiryId: { $type: 'objectId' },
      status: {
        $in: ['pending_payment', 'paid', 'processing', 'packed', 'customs_clearance', 'cleared', 'in_transit', 'delivered', 'lost']
      }
    },
    name: 'uniq_active_order_per_inquiry'
  }
);
orderSchema.index({ createdAt: -1 });
orderSchema.index({ 'items.sellerId': 1 });
orderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } }
  }
);

export default mongoose.model('Order', orderSchema);
