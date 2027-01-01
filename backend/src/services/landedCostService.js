import CountryConfig from '../models/CountryConfig.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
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
  const byProductTotals = new Map();
  const normalizedLines = [];
  for (const item of items) {
    const id = String(item?.productId || '').toLowerCase();
    const variantSku = String(item?.variantSku || '').trim().toUpperCase();
    const qty = item?.qty;
    const key = `${id}::${variantSku}`;
    if (!Number.isSafeInteger(qty) || qty < 1 || qty + (byProductTotals.get(id) || 0) > 200) {
      throw new Error('Quantity must be a whole number from 1 to 200 per product.');
    }
    totals.set(key, qty + (totals.get(key) || 0));
    byProductTotals.set(id, qty + (byProductTotals.get(id) || 0));
  }
  for (const [key, qty] of totals.entries()) {
    const [productId, variantSku] = key.split('::');
    normalizedLines.push({ productId, variantSku, qty });
  }
  items = normalizedLines;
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
        byProductTotals.get(String(acceptedInquiry.productId)) !== acceptedInquiry.requestedQty ||
        country.code !== acceptedInquiry.destinationCountry || incoterms !== acceptedInquiry.incoterms ||
        await Order.exists({ inquiryId: acceptedInquiry._id, status: { $ne: 'cancelled' } })) {
      throw new Error('Báo giá đã sử dụng hoặc không khớp sản phẩm, số lượng, thị trường và điều kiện giao hàng.');
    }
  }

  const productIds = [...new Set(items.map((i) => i.productId))];
  const products = await Product.find({ _id: { $in: productIds }, isActive: true });
  const productMap = new Map(products.map((p) => [String(p._id), p]));

  const sellerIds = [...new Set(products.map((p) => String(p.sellerId)).filter(Boolean))];
  const activeSellers = sellerIds.length
    ? await User.find({ _id: { $in: sellerIds }, role: 'seller', isActive: true }).select('_id').lean()
    : [];
  const activeSellerSet = new Set(activeSellers.map((s) => String(s._id)));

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
    if (!activeSellerSet.has(String(product.sellerId))) {
      const err = new Error(`Workshop for ${product.name.en} is currently unavailable.`);
      err.code = 'WORKSHOP_INACTIVE';
      throw err;
    }

    let matchedVariant = null;
    if (reqItem.variantSku) {
      matchedVariant = (product.variants || []).find(
        (v) => String(v.sku || '').toUpperCase() === reqItem.variantSku
      );
      if (!matchedVariant) {
        throw new Error(`Variant ${reqItem.variantSku} not found for ${product.name.en}.`);
      }
    }

    const availableStock = matchedVariant ? Number(matchedVariant.stock) : Number(product.stock);
    const effectiveWeightKg = matchedVariant ? Number(matchedVariant.weightKg) : Number(product.weightKg);
    const effectiveBasePrice = matchedVariant ? Number(matchedVariant.priceUSD) : Number(product.priceUSD);
    const qty = reqItem.qty;
    if (qty > availableStock) {
      const err = new Error('Insufficient stock for ' + product.name.en + (matchedVariant ? ` (${matchedVariant.labelEn})` : '') + ' (' + availableStock + ')');
      err.code = 'INSUFFICIENT_STOCK';
      err.stockIssue = {
        productId: String(product._id),
        variantSku: matchedVariant ? matchedVariant.sku : '',
        nameEn: product.name.en,
        nameVi: product.name.vi,
        requestedQty: qty,
        availableStock
      };
      throw err;
    }
    const isInquiryProduct =
      acceptedInquiry && String(acceptedInquiry.productId) === String(product._id);
    let unitPriceUSD;
    if (isInquiryProduct) {
      unitPriceUSD = Number(acceptedInquiry.quotedUnitPriceUSD);
    } else if (matchedVariant) {
      // Scale tier discounts proportionally against the selected variant's base price.
      const baseRetail = Math.max(0.01, Number(product.priceUSD));
      const tierUnit = resolveUnitPriceUSD(product, qty);
      const ratio = tierUnit < baseRetail ? tierUnit / baseRetail : 1;
      unitPriceUSD = Number((effectiveBasePrice * ratio).toFixed(2));
    } else {
      unitPriceUSD = resolveUnitPriceUSD(product, qty);
    }
    const lineTotalUSD = Number((unitPriceUSD * qty).toFixed(2));

    const itemActual = effectiveWeightKg * qty;
    const dim = product.dimensionsCm || { length: 20, width: 15, height: 10 };
    const itemVol = ((dim.length * dim.width * dim.height) / 5000) * qty;

    subtotalUSD += lineTotalUSD;
    actualWeightKg += itemActual;
    volumetricWeightKg += itemVol;

    resolvedItems.push({
      productId: product._id,
      sku: matchedVariant ? matchedVariant.sku : product.sku,
      variantSku: matchedVariant ? matchedVariant.sku : '',
      variantLabel: matchedVariant ? matchedVariant.labelEn : '',
      slug: product.slug,
      nameEn: product.name.en,
      nameVi: product.name.vi,
      category: product.category,
      hsCode: product.hsCode,
      sellerId: product.sellerId,
      sellerName: product.sellerName,
      originProvince: product.originProvince,
      qty,
      basePriceUSD: effectiveBasePrice,
      unitPriceUSD,
      lineTotalUSD,
      weightKg: effectiveWeightKg,
      dimensionsCm: dim,
      stock: availableStock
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

  // Voucher check BEFORE VAT so waived shipping from free_shipping vouchers is never taxed!
  // Negotiated wholesale RFQ orders cannot stack promotional vouchers.
  let discountUSD = 0;
  let appliedVoucher = null;
  let voucherRejectedReason = null;
  if (voucherCode && voucherCode.trim()) {
    if (acceptedInquiry) {
      voucherRejectedReason = 'RFQ_NO_STACK';
    } else {
      const v = await Voucher.findOne({
        code: voucherCode.trim().toUpperCase(),
        isActive: true,
        expiresAt: { $gt: new Date() }
      });
      if (!v) {
        voucherRejectedReason = 'INVALID_OR_EXPIRED';
      } else if (v.usedCount >= v.maxUses) {
        voucherRejectedReason = 'EXHAUSTED';
      } else {
        let perUserLimitHit = false;
        if (v.maxUsesPerUser > 0 && buyerId) {
          const usedByBuyer = await Order.countDocuments({
            userId: buyerId,
            voucherCode: v.code,
            status: { $ne: 'cancelled' }
          });
          if (usedByBuyer >= v.maxUsesPerUser) perUserLimitHit = true;
        }
        const countryOk =
          !v.applicableCountries?.length || v.applicableCountries.includes(country.code);
        const shopScoped = Boolean(v.sellerId);
        const eligibleSubtotalUSD = shopScoped
          ? Number(
              resolvedItems
                .filter((it) => String(it.sellerId) === String(v.sellerId))
                .reduce((sum, it) => sum + Number(it.lineTotalUSD || 0), 0)
                .toFixed(2)
            )
          : subtotalUSD;
        const minOrderOk = eligibleSubtotalUSD >= v.minOrderUSD;

        if (perUserLimitHit) {
          voucherRejectedReason = 'PER_USER_LIMIT';
        } else if (!countryOk) {
          voucherRejectedReason = 'COUNTRY_NOT_ELIGIBLE';
        } else if (shopScoped && eligibleSubtotalUSD <= 0) {
          voucherRejectedReason = 'SHOP_NOT_IN_CART';
        } else if (!minOrderOk) {
          voucherRejectedReason = 'MIN_ORDER_NOT_MET';
        } else if (v.discountType === 'free_shipping' && shippingFeeUSD <= 0) {
          voucherRejectedReason = 'ALREADY_FREE_SHIPPING';
        } else {
          if (v.discountType === 'percent') {
            discountUSD = Math.min(
              eligibleSubtotalUSD,
              Number(((eligibleSubtotalUSD * v.discountValue) / 100).toFixed(2))
            );
          } else if (v.discountType === 'fixed_usd') {
            discountUSD = Math.min(eligibleSubtotalUSD, Number(v.discountValue));
          } else if (v.discountType === 'free_shipping') {
            discountUSD = shippingFeeUSD;
          }
          appliedVoucher = {
            code: v.code,
            discountType: v.discountType,
            discountValue: v.discountValue,
            description: v.description,
            ...(shopScoped ? { sellerId: v.sellerId, sellerName: v.sellerName || '' } : {})
          };
        }
      }
    }
  }

  // VAT / GST calculation — zero waived shipping when a free_shipping voucher applies
  const taxableShippingUSD = appliedVoucher?.discountType === 'free_shipping' ? 0 : shippingFeeUSD;
  const vatTaxableBase = subtotalUSD + taxableShippingUSD + importDutyUSD;
  const vatUSD = Number((vatTaxableBase * country.vatRate).toFixed(2));

  // If DAP, buyer pays duties/VAT to carrier at customs rather than upfront at checkout
  const dutiesCollectedNow = incoterms === 'DDP' ? importDutyUSD + vatUSD : 0;
  // Cap discount so subtotal + shipping + duties - discount === totalUSD cleanly (minimum $1.00 charge)
  const preDiscountTotal = Number((subtotalUSD + shippingFeeUSD + dutiesCollectedNow).toFixed(2));
  const maxDiscount = Math.max(0, Number((preDiscountTotal - 1).toFixed(2)));
  discountUSD = Number(Math.min(discountUSD, maxDiscount).toFixed(2));
  const totalUSD = Number(Math.max(1, preDiscountTotal - discountUSD).toFixed(2));
  const shippingToOrderRatio = Number((taxableShippingUSD / Math.max(1, subtotalUSD)).toFixed(4));

  // Multi-currency conversion
  const fx = await getExchangeRates();
  const targetCurrency = String(currency || country.currency || 'USD').toUpperCase();
  const converted = convertFromUSD(totalUSD, targetCurrency, fx.rates);

  // Smart Shipping Weight Optimizer: strictly fit within current 0.5kg billed bracket & active workshops only
  let weightOptimizerSuggestions = [];
  if (remainingFreeWeightKg >= 0.08) {
    const inCartIds = resolvedItems.map((i) => i.productId);
    const allActiveSellers = await User.find({ role: 'seller', isActive: true }).select('_id').lean();
    const candidates = await Product.find({
      _id: { $nin: inCartIds },
      sellerId: { $in: allActiveSellers.map((s) => s._id) },
      isActive: true,
      stock: { $gt: 0 },
      weightKg: { $lte: remainingFreeWeightKg }
    })
      .sort({ rating: -1, priceUSD: 1 })
      .limit(12)
      .lean();

    weightOptimizerSuggestions = candidates
      .filter((p) => {
        const d = p.dimensionsCm || { length: 20, width: 15, height: 10 };
        const vol = (d.length * d.width * d.height) / 5000;
        return Math.max(actualWeightKg + Number(p.weightKg), volumetricWeightKg + vol) <= billedWeightKg;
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
      vndRate: Number(fx.rates?.VND || 25450),
      fxSource: fx.source,
      fxFetchedAt: fx.fetchedAt
    },
    appliedVoucher,
    voucherRejectedReason,
    weightOptimizerSuggestions
  };
}
