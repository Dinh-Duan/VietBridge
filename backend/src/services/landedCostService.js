import CountryConfig from '../models/CountryConfig.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Voucher from '../models/Voucher.js';
import WholesaleInquiry, {quoteExpiresAt} from '../models/WholesaleInquiry.js';
import { getExchangeRates, convertFromUSD } from './exchangeRateService.js';

export function resolveUnitPriceUSD(product, qty) {
  let unitPrice = Number(product.priceUSD);
  if (Array.isArray(product.tierPricing) && product.tierPricing.length > 0) {
    const sorted = [...product.tierPricing].sort((a, b) => b.minQty - a.minQty);
    const matched = sorted.find((t) => qty >= t.minQty);
    if (matched) unitPrice = Number(matched.priceUSD);
  }
  return Number(unitPrice.toFixed(2));
}

export function roundUpHalfKg(kg) {
  return Math.max(0.5, Math.ceil(kg * 2) / 2);
}

/**
 * Full Cross-border Landed Cost Calculator:
 * 1. Micro-B2B Tier Pricing
 * 2. IATA Volumetric Weight = (L * W * H) / 5000 vs Actual Weight
 * 3. Carrier Shipping Fee (Base + 0.5kg step + Fuel Surcharge + Free-shipping threshold)
 * 4. Import Duty by HS Code prefix + Country De Minimis threshold
 * 5. Destination VAT / GST
 * 6. Voucher Discount + Live Multi-Currency Conversion
 * 7. Smart Shipping Weight Optimizer (suggests lightweight add-ons fitting unused 0.5kg bracket!)
 */
export async function calculateLandedCost({
  items = [],
  countryCode = 'US',
  carrierCode = 'DHL',
  currency = 'USD',
  voucherCode = '',
  incoterms = 'DDP',
  acceptedInquiryId = '',
  buyerId = null
}) {
  const country = await CountryConfig.findOne({ code: String(countryCode).toUpperCase() });
  if (!country) {
    throw new Error(`Unsupported destination country: ${countryCode}`);
  }

  if (!Array.isArray(items) || !items.length) throw new Error('Cart is empty');
  const totals = new Map();
  for (const item of items) {
    const id = String(item?.productId || '').toLowerCase();
    const qty = item?.qty;
    if (!Number.isSafeInteger(qty) || qty < 1 || qty + (totals.get(id) || 0) > 200) {
      throw new Error('Quantity must be a whole number from 1 to 200 per product.');
    }
    totals.set(id, qty + (totals.get(id) || 0));
  }
  items = Array.from(totals, ([productId,qty]) => ({productId,qty}));
  if (!['DDP','DAP'].includes(incoterms)) throw new Error('Only DDP and DAP are available at checkout.');
  let acceptedInquiry = null;
  if (acceptedInquiryId) {
    if (!buyerId || typeof acceptedInquiryId !== 'string') throw new Error('Invalid RFQ.');
    acceptedInquiry = await WholesaleInquiry.findOne({
      _id: acceptedInquiryId,
      buyerId,
      status: 'accepted',
      quotedUnitPriceUSD: { $gt: 0 }
    }).lean();
    if (!acceptedInquiry || quoteExpiresAt(acceptedInquiry) <= new Date() || items.length !== 1 ||
        totals.get(String(acceptedInquiry.productId)) !== acceptedInquiry.requestedQty ||
        country.code !== acceptedInquiry.destinationCountry || incoterms !== acceptedInquiry.incoterms ||
        await Order.exists({ inquiryId: acceptedInquiry._id, status: { $ne: 'cancelled' } })) {
      throw new Error('Báo giá đã sử dụng hoặc không khớp sản phẩm, số lượng, thị trường và điều kiện giao hàng.');
    }
  }

  const productIds = items.map((i) => i.productId);
  const products = await Product.find({ _id: { $in: productIds }, isActive: true });
  const productMap = new Map(products.map((p) => [String(p._id), p]));

  if (items.length === 0) {
    throw new Error('Cart is empty');
  }

  const resolvedItems = [];
  let subtotalUSD = 0;
  let actualWeightKg = 0;
  let volumetricWeightKg = 0;

  for (const reqItem of items) {
    const product = productMap.get(String(reqItem.productId));
    if (!product) {
      throw new Error(`Product not found or inactive: ${reqItem.productId}`);
    }
    const qty = reqItem.qty;
    if (qty > product.stock) throw new Error('Insufficient stock for ' + product.name.en + ' (' + product.stock + ')');
    const isInquiryProduct =
      acceptedInquiry && String(acceptedInquiry.productId) === String(product._id);
    const unitPriceUSD = isInquiryProduct
      ? Number(acceptedInquiry.quotedUnitPriceUSD)
      : resolveUnitPriceUSD(product, qty);
    const lineTotalUSD = Number((unitPriceUSD * qty).toFixed(2));

    const itemActual = Number(product.weightKg) * qty;
    const dim = product.dimensionsCm || { length: 20, width: 15, height: 10 };
    const itemVol = ((dim.length * dim.width * dim.height) / 5000) * qty;

    subtotalUSD += lineTotalUSD;
    actualWeightKg += itemActual;
    volumetricWeightKg += itemVol;

    resolvedItems.push({
      productId: product._id,
      sku: product.sku,
      slug: product.slug,
      nameEn: product.name.en,
      nameVi: product.name.vi,
      category: product.category,
      hsCode: product.hsCode,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      originProvince: product.originProvince,
      qty,
      basePriceUSD: product.priceUSD,
      unitPriceUSD,
      lineTotalUSD,
      weightKg: product.weightKg,
      dimensionsCm: dim,
      stock: product.stock
    });
  }

  subtotalUSD = Number(subtotalUSD.toFixed(2));
  actualWeightKg = Number(actualWeightKg.toFixed(3));
  volumetricWeightKg = Number(volumetricWeightKg.toFixed(3));
  const rawChargeableKg = Math.max(actualWeightKg, volumetricWeightKg);
  const billedWeightKg = roundUpHalfKg(rawChargeableKg);
  const remainingFreeWeightKg = Number(Math.max(0, billedWeightKg - rawChargeableKg).toFixed(3));

  // Carrier quotes
  const carrierQuotes = country.carriers.map((c) => {
    const extraHalfKgSteps = Math.max(0, Math.round((billedWeightKg - 0.5) * 2));
    const baseAndWeight = c.baseFeeUSD + extraHalfKgSteps * c.perHalfKgUSD;
    const rawFee = Number((baseAndWeight * (1 + c.fuelSurchargeRate)).toFixed(2));
    const qualifiedFreeShip =
      subtotalUSD >= country.freeShippingThresholdUSD && c.code === 'EMS';
    return {
      code: c.code,
      name: c.name,
      feeUSD: qualifiedFreeShip ? 0 : rawFee,
      originalFeeUSD: rawFee,
      freeShippingApplied: qualifiedFreeShip,
      minDays: c.minDays,
      maxDays: c.maxDays,
      avgCustomsHours: c.avgCustomsHours
    };
  });

  const selectedCarrier =
    carrierQuotes.find((c) => c.code === String(carrierCode).toUpperCase()) || carrierQuotes[0];

  let shippingFeeUSD = selectedCarrier.feeUSD;

  // Import Duty calculation (HS Code + De Minimis)
  const dutyMap = country.dutyRatesByHs instanceof Map
    ? Object.fromEntries(country.dutyRatesByHs.entries())
    : country.dutyRatesByHs || {};

  const aboveDeMinimis = subtotalUSD > country.deMinimisUSD;
  let importDutyUSD = 0;
  const dutyBreakdown = resolvedItems.map((item) => {
    const hsPrefix = item.hsCode.slice(0, 4);
    const rate = Number(dutyMap[hsPrefix] ?? 0.05);
    const itemDuty = aboveDeMinimis ? Number((item.lineTotalUSD * rate).toFixed(2)) : 0;
    importDutyUSD += itemDuty;
    return {
      sku: item.sku,
      hsCode: item.hsCode,
      dutyRate: aboveDeMinimis ? rate : 0,
      standardDutyRate: rate,
      dutyUSD: itemDuty
    };
  });
  importDutyUSD = Number(importDutyUSD.toFixed(2));

  // VAT / GST calculation
  // Note: For EU/UK/AU/SG/JP, VAT/GST applies on CIF + Duty; for US, state sales tax estimate (~6%)
  const vatTaxableBase = subtotalUSD + shippingFeeUSD + importDutyUSD;
  const vatUSD = Number((vatTaxableBase * country.vatRate).toFixed(2));

  // Voucher check
  let discountUSD = 0;
  let appliedVoucher = null;
  if (voucherCode && voucherCode.trim()) {
    const v = await Voucher.findOne({
      code: voucherCode.trim().toUpperCase(),
      isActive: true,
      expiresAt: { $gt: new Date() }
    });
    if (v && v.usedCount < v.maxUses) {
      const countryOk =
        !v.applicableCountries?.length || v.applicableCountries.includes(country.code);
      const minOrderOk = subtotalUSD >= v.minOrderUSD;
      if (countryOk && minOrderOk) {
        if (v.discountType === 'percent') {
          discountUSD = Number(((subtotalUSD * v.discountValue) / 100).toFixed(2));
        } else if (v.discountType === 'fixed_usd') {
          discountUSD = Math.min(subtotalUSD, Number(v.discountValue));
        } else if (v.discountType === 'free_shipping') {
          discountUSD = shippingFeeUSD;
        }
        appliedVoucher = {
          code: v.code,
          discountType: v.discountType,
          discountValue: v.discountValue,
          description: v.description
        };
      }
    }
  }

  // If DAP, buyer pays duties/VAT to carrier at customs rather than upfront at checkout
  const dutiesCollectedNow = incoterms === 'DDP' ? importDutyUSD + vatUSD : 0;
  const totalUSD = Number(
    Math.max(1, subtotalUSD + shippingFeeUSD + dutiesCollectedNow - discountUSD).toFixed(2)
  );
  const shippingToOrderRatio = Number((shippingFeeUSD / Math.max(1, subtotalUSD)).toFixed(4));

  // Multi-currency conversion
  const fx = await getExchangeRates();
  const targetCurrency = String(currency || country.currency || 'USD').toUpperCase();
  const converted = convertFromUSD(totalUSD, targetCurrency, fx.rates);

  // Smart Shipping Weight Optimizer: recommend lightweight items fitting remaining 0.5kg bracket
  let weightOptimizerSuggestions = [];
  if (remainingFreeWeightKg >= 0.08) {
    const inCartIds = resolvedItems.map((i) => i.productId);
    const candidates = await Product.find({
      _id: { $nin: inCartIds },
      isActive: true,
      stock: { $gt: 0 },
      weightKg: { $lte: remainingFreeWeightKg }
    })
      .sort({ rating: -1, priceUSD: 1 })
      .limit(6)
      .lean();

    weightOptimizerSuggestions = candidates
      .filter((p) => {
        const vol = (p.dimensionsCm.length * p.dimensionsCm.width * p.dimensionsCm.height) / 5000;
        return Math.max(p.weightKg, vol) <= remainingFreeWeightKg + 0.02;
      })
      .slice(0, 3)
      .map((p) => ({
        _id: p._id,
        slug: p.slug,
        name: p.name,
        priceUSD: p.priceUSD,
        tierPricing: p.tierPricing,
        stock: p.stock,
        hsCode: p.hsCode,
        sellerName: p.sellerName,
        weightKg: p.weightKg,
        images: p.images,
        category: p.category
      }));
  }

  return {
    country: {
      code: country.code,
      name: country.name,
      currency: country.currency,
      timezone: country.timezone,
      deMinimisUSD: country.deMinimisUSD,
      vatRate: country.vatRate,
      freeShippingThresholdUSD: country.freeShippingThresholdUSD,
      customsHubName: country.customsHubName,
      coordinates: country.coordinates
    },
    incoterms,
    items: resolvedItems,
    weight: {
      actualWeightKg,
      volumetricWeightKg,
      chargeableWeightKg: Number(rawChargeableKg.toFixed(3)),
      billedWeightKg,
      remainingFreeWeightKg,
      isVolumetricApplied: volumetricWeightKg > actualWeightKg
    },
    carriers: carrierQuotes,
    selectedCarrier,
    tax: {
      aboveDeMinimis,
      deMinimisUSD: country.deMinimisUSD,
      importDutyUSD,
      vatRate: country.vatRate,
      vatUSD,
      dutyBreakdown
    },
    pricing: {
      subtotalUSD,
      shippingFeeUSD,
      importDutyUSD,
      vatUSD,
      discountUSD,
      totalUSD,
      shippingToOrderRatio,
      freeShippingGapUSD: Math.max(0, Number((country.freeShippingThresholdUSD - subtotalUSD).toFixed(2))),
      currency: targetCurrency,
      exchangeRate: converted.rate,
      currencySymbol: converted.symbol,
      totalLocal: converted.converted,
      fxSource: fx.source,
      fxFetchedAt: fx.fetchedAt
    },
    appliedVoucher,
    weightOptimizerSuggestions
  };
}
