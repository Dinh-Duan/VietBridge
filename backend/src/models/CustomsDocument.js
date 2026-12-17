import mongoose from 'mongoose';

const customsDocumentSchema = new mongoose.Schema(
  {
    docNumber: { type: String, required: true, unique: true, index: true },
    barcodeValue: { type: String, required: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true },
    exporter: {
      company: String,
      taxId: String,
      address: String,
      portOfExport: String
    },
    consignee: {
      name: String,
      email: String,
      address: String,
      country: String,
      phone: String
    },
    incoterms: { type: String, default: 'DDP' },
    currency: { type: String, default: 'USD' },
    exchangeRate: { type: Number, default: 1 },
    invoiceData: { type: mongoose.Schema.Types.Mixed, required: true },
    packingListData: { type: mongoose.Schema.Types.Mixed, required: true },
    canonicalPayload: { type: String, required: true },
    sha256Hash: { type: String, required: true },
    rsaSignature: { type: String, required: true },
    publicKeyFingerprint: { type: String, required: true },
    verifyPath: { type: String, required: true },
    verifiedCount: { type: Number, default: 0 },
    lastVerifiedAt: { type: Date, default: null },
    signedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

export default mongoose.model('CustomsDocument', customsDocumentSchema);
