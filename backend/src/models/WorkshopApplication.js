import mongoose from 'mongoose';

const workshopApplicationSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    applicantEmail: { type: String, required: true, lowercase: true, trim: true },
    applicantName: { type: String, required: true, trim: true },
    shopName: { type: String, required: true, trim: true, maxlength: 140 },
    originProvince: { type: String, required: true, trim: true, maxlength: 100 },
    category: {
      type: String,
      enum: ['handicrafts', 'ceramics', 'coffee_tea', 'silk_textiles'],
      required: true
    },
    description: { type: String, default: '', trim: true, maxlength: 1500 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true
    },
    reviewNote: { type: String, default: '', maxlength: 600 },
    reviewedByName: { type: String, default: '' },
    reviewedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

workshopApplicationSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model('WorkshopApplication', workshopApplicationSchema);
