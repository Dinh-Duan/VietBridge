import mongoose from 'mongoose';

const carrierRateSchema = new mongoose.Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    baseFeeUSD: { type: Number, required: true },
    perHalfKgUSD: { type: Number, required: true },
    fuelSurchargeRate: { type: Number, default: 0.12 },
    minDays: { type: Number, required: true },
    maxDays: { type: Number, required: true },
    avgCustomsHours: { type: Number, required: true }
  },
  { _id: false }
);

const countryConfigSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true },
    name: {
      vi: { type: String, required: true },
      en: { type: String, required: true }
    },
    mapName: { type: String, required: true },
    coordinates: { type: [Number], required: true }, // [lng, lat]
    customsHubName: { type: String, required: true },
    currency: { type: String, required: true, uppercase: true },
    currencySymbol: { type: String, required: true },
    timezone: { type: String, required: true },
    deMinimisUSD: { type: Number, required: true, min: 0, max: 100000 },
    vatRate: { type: Number, required: true, min: 0, max: 1 }, // e.g., 0.19 = 19%
    dutyRatesByHs: {
      type: Map,
      of: Number,
      default: {}
    },
    shippingZone: { type: String, required: true },
    freeShippingThresholdUSD: { type: Number, required: true, min: 0, max: 100000 },
    avgCustomsHours: { type: Number, required: true },
    carriers: { type: [carrierRateSchema], default: [] }
  },
  { timestamps: true }
);

export default mongoose.model('CountryConfig', countryConfigSchema);
