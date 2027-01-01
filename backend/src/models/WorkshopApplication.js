import mongoose from 'mongoose';

const workshopApplicationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    applicationType: {
      type: String,
      enum: ['seller', 'operator'],
      default: 'seller',
      index: true
    },
    source: {
      type: String,
      enum: ['direct_register', 'customer_upgrade'],
      default: 'customer_upgrade'
    },
    applicantEmail: { type: String, required: true, lowercase: true, trim: true },
    applicantName: { type: String, required: true, trim: true },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    taxOrLicenseCode: { type: String, default: '', trim: true, maxlength: 80 },
    // Seller-specific fields
    shopName: {
      type: String,
      default: '',
      trim: true,
      maxlength: 140,
      required() { return this.applicationType !== 'operator'; }
    },
    originProvince: {
      type: String,
      default: '',
      trim: true,
      maxlength: 100,
      required() { return this.applicationType !== 'operator'; }
    },
    category: {
      type: String,
      enum: ['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles', ''],
      default: 'handicrafts',
      required() { return this.applicationType !== 'operator'; }
    },
    // Operator-specific fields
    department: {
      type: String,
      enum: ['customs', 'warehouse', 'logistics', 'disputes', ''],
      default: ''
    },
    experienceYears: { type: Number, default: 0, min: 0, max: 60 },
    portfolioOrDocsNote: { type: String, default: '', trim: true, maxlength: 1000 },
    description: { type: String, default: '', trim: true, maxlength: 1500 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true
    },
    verificationChecklist: {
      identityVerified: { type: Boolean, default: false },
      contactVerified: { type: Boolean, default: false },
      documentsVerified: { type: Boolean, default: false },
      backgroundChecked: { type: Boolean, default: false }
    },
    reviewNote: { type: String, default: '', maxlength: 600 },
    reviewedByName: { type: String, default: '' },
    reviewedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

workshopApplicationSchema.index({ applicationType: 1, status: 1, createdAt: -1 });
workshopApplicationSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model('WorkshopApplication', workshopApplicationSchema);
