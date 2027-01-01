import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['customer', 'seller', 'operator', 'admin'],
      default: 'customer'
    },
    shopName: { type: String, default: '' },
    originProvince: { type: String, default: '' },
    preferredLang: { type: String, enum: ['vi', 'en'], default: 'en' },
    preferredCurrency: { type: String, default: 'USD' },
    country: { type: String, default: 'US' },
    timezone: { type: String, default: 'America/New_York' },
    shippingAddress: {
      fullName: String,
      country: { type: String, uppercase: true },
      street: { type: String, default: '' },
      city: { type: String, default: '' },
      postalCode: { type: String, default: '' },
      phone: { type: String, default: '' }
    },
    savedAddresses: [
      {
        label: { type: String, default: 'Home' },
        fullName: { type: String, default: '' },
        street: { type: String, default: '' },
        city: { type: String, default: '' },
        postalCode: { type: String, default: '' },
        country: { type: String, default: 'US' },
        phone: { type: String, default: '' },
        isDefault: { type: Boolean, default: false }
      }
    ],
    wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }],
    followedWorkshops: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    workshopBio: {
      vi: { type: String, default: '' },
      en: { type: String, default: '' }
    },
    workshopBanner: { type: String, default: '' },
    workshopLogo: { type: String, default: '' },
    moqPolicy: {
      vi: { type: String, default: '' },
      en: { type: String, default: '' }
    },
    emailMarketingOptIn: { type: Boolean, default: true },
    resetCodeHash: { type: String, select: false, default: null },
    resetCodeExpiresAt: { type: Date, select: false, default: null },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    approvalStatus: {
      type: String,
      enum: ['approved', 'pending', 'rejected'],
      default: 'approved',
      index: true
    },
    approvalNote: { type: String, default: '', maxlength: 600 },
    approvedByName: { type: String, default: '' },
    approvedAt: { type: Date, default: null },
    requestedRole: { type: String, enum: ['', 'seller', 'operator'], default: '' },
    isActive: { type: Boolean, default: true }
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);
