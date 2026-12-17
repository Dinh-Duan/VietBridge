import mongoose from 'mongoose';

const exchangeRateSchema = new mongoose.Schema(
  {
    base: { type: String, default: 'USD', unique: true },
    rates: { type: Map, of: Number, required: true },
    source: { type: String, default: 'open.er-api.com' },
    fetchedAt: { type: Date, default: Date.now },
    nextUpdateAt: { type: Date, default: () => new Date(Date.now() + 6 * 3600 * 1000) }
  },
  { timestamps: true }
);

export default mongoose.model('ExchangeRate', exchangeRateSchema);
