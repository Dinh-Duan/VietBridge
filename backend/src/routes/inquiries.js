import express from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import CountryConfig from '../models/CountryConfig.js';
import WholesaleInquiry, { quoteExpiresAt } from '../models/WholesaleInquiry.js';
import Product from '../models/Product.js';
import User from '../models/User.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { createNotification } from '../services/notificationService.js';
import { isValidTwoDecimalPositive, toCents } from '../services/settlementService.js';

const router = express.Router();

// The unique non-cancelled link on the order is the authoritative record of redemption.
async function withRedemptions(inquiries) {
  const orders = await Order.find({
    inquiryId: { $in: inquiries.map((i) => i._id) },
    status: { $ne: 'cancelled' }
  })
    .select('inquiryId orderNumber')
    .lean();
  const redeemed = new Map(orders.map((o) => [String(o.inquiryId), o.orderNumber]));
  return inquiries.map((i) => {
    if (redeemed.has(String(i._id))) return { ...i, status: 'converted', orderNumber: redeemed.get(String(i._id)) };
    if (!['accepted', 'quoted'].includes(i.status)) return i;
    const expiresAt = quoteExpiresAt(i);
    return { ...i, expiresAt, status: expiresAt <= new Date() ? 'expired' : i.status };
  });
}

// Buyer submits a Micro-B2B Request for Quote (RFQ)
router.post('/', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const {
      productId,
      requestedQty,
      targetUnitPriceUSD = 0,
      destinationCountry = 'US',
      incoterms = 'DDP',
      notes = ''
    } = req.body;

    if (!mongoose.isValidObjectId(productId)) {
      return res.status(400).json({ message: 'Valid productId is required.' });
    }
    const qty = Number(requestedQty);
    if (!Number.isInteger(qty) || qty < 5 || qty > 200) {
      return res.status(400).json({ message: 'Wholesale RFQ requires 5–200 units.' });
    }
    const countryCode = String(destinationCountry || req.user.country || 'US').toUpperCase();
    const countryExists = await CountryConfig.exists({ code: countryCode });
    if (!countryExists) {
      return res.status(400).json({ message: 'Unsupported destination country.' });
    }
    const product = await Product.findOne({ _id: productId, isActive: true }).lean();
    if (!product) return res.status(404).json({ message: 'Product not found.' });
    const sellerActive = await User.exists({ _id: product.sellerId, role: 'seller', isActive: true });
    if (!sellerActive) {
      return res.status(409).json({ message: 'Xưởng của sản phẩm này hiện không hoạt động.' });
    }
    if (qty > Number(product.stock || 0)) {
      return res.status(400).json({
        error: 'INSUFFICIENT_STOCK',
        message: `Số lượng yêu cầu (${qty}) vượt quá tồn kho hiện tại (${product.stock}).`
      });
    }

    if (!['DDP', 'DAP'].includes(incoterms)) {
      return res.status(400).json({ message: 'FOB needs a separate agreement with the workshop.' });
    }
    const targetPrice = Number(targetUnitPriceUSD);
    if (targetUnitPriceUSD !== '' && targetUnitPriceUSD !== null && targetUnitPriceUSD !== undefined && (!Number.isFinite(targetPrice) || targetPrice < 0)) {
      return res.status(400).json({ message: 'Target unit price must be a non-negative number.' });
    }
    if (targetPrice > Number(product.priceUSD)) {
      return res.status(400).json({ message: `Giá mục tiêu không nên cao hơn giá bán lẻ ($${Number(product.priceUSD).toFixed(2)}).` });
    }
    const duplicateOpen = await WholesaleInquiry.exists({
      buyerId: req.user._id,
      productId: product._id,
      status: { $in: ['open', 'quoted'] }
    });
    if (duplicateOpen) {
      return res.status(409).json({
        error: 'ACTIVE_RFQ_EXISTS',
        message: 'Bạn đang có một yêu cầu báo giá mở cho sản phẩm này. Vui lòng hoàn tất hoặc hủy yêu cầu cũ trước.'
      });
    }

    const inquiry = await WholesaleInquiry.create({
      productId: product._id,
      productName: product.name.en,
      sellerId: product.sellerId,
      buyerId: req.user._id,
      buyerName: req.user.name,
      buyerEmail: req.user.email,
      destinationCountry: countryCode,
      requestedQty: qty,
      targetUnitPriceUSD: Math.max(0, Number.isFinite(targetPrice) ? targetPrice : 0),
      incoterms,
      notes: String(notes || '').trim().slice(0, 1200)
    });

    await createNotification({
      userId: product.sellerId,
      type: 'rfq',
      title: `Yêu cầu báo giá sỉ mới (${qty} sp)`,
      message: `${req.user.name} hỏi giá sỉ cho ${product.name.vi || product.name.en}.`,
      link: '/seller/inquiries'
    });

    res.status(201).json({ inquiry });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer's own RFQs
router.get('/mine', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const inquiries = await WholesaleInquiry.find({ buyerId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ inquiries: await withRedemptions(inquiries) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller's incoming RFQs
router.get('/seller', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const inquiries = await WholesaleInquiry.find({ sellerId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ inquiries: await withRedemptions(inquiries) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller sends a custom wholesale quote
router.patch('/:id/quote', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Inquiry not found.' });
    }
    const inquiry = await WholesaleInquiry.findById(req.params.id);
    if (!inquiry) return res.status(404).json({ message: 'Inquiry not found.' });
    if (String(inquiry.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the owning workshop can quote this inquiry.' });
    }
    if (!['open', 'quoted'].includes(inquiry.status)) {
      return res.status(409).json({ message: 'Báo giá đã đóng.' });
    }
    if (inquiry.status === 'quoted' && quoteExpiresAt(inquiry) <= new Date()) {
      return res.status(409).json({ message: 'Báo giá đã hết hạn.' });
    }

    const product = await Product.findOne({ _id: inquiry.productId, isActive: true }).select('stock priceUSD').lean();
    if (!product) {
      return res.status(409).json({ message: 'Sản phẩm đã ngừng bán, không thể gửi báo giá.' });
    }
    if (Number(product.stock || 0) < inquiry.requestedQty) {
      return res.status(409).json({
        error: 'INSUFFICIENT_STOCK',
        message: `Tồn kho hiện tại (${product.stock}) không đủ cho số lượng yêu cầu RFQ (${inquiry.requestedQty}).`
      });
    }

    const rawPrice = req.body.quotedUnitPriceUSD;
    if (!isValidTwoDecimalPositive(rawPrice)) {
      return res.status(400).json({ message: 'Đơn giá báo sỉ phải là số dương hợp lệ (tối đa 2 chữ số thập phân).' });
    }
    const quotedUnitPriceUSD = Number(Number(rawPrice).toFixed(2));
    if (quotedUnitPriceUSD > Number(product.priceUSD)) {
      return res.status(400).json({
        message: `Đơn giá báo sỉ ($${quotedUnitPriceUSD.toFixed(2)}) không được cao hơn giá bán lẻ niêm yết ($${Number(product.priceUSD).toFixed(2)}).`
      });
    }
    const leadRaw = req.body.leadTimeDays === undefined || req.body.leadTimeDays === '' ? 10 : Number(req.body.leadTimeDays);
    if (!Number.isInteger(leadRaw) || leadRaw < 1 || leadRaw > 180) {
      return res.status(400).json({ message: 'Thời gian sản xuất phải từ 1 đến 180 ngày.' });
    }

    inquiry.quotedUnitPriceUSD = quotedUnitPriceUSD;
    inquiry.leadTimeDays = leadRaw;
    inquiry.sellerNote = String(req.body.sellerNote || '').trim().slice(0, 1200);
    inquiry.status = 'quoted';
    inquiry.quotedAt = new Date();
    await inquiry.save();

    const buyer = await User.findById(inquiry.buyerId).select('preferredLang').lean();
    const buyerLang = buyer?.preferredLang === 'en' ? 'en' : 'vi';
    await createNotification({
      userId: inquiry.buyerId,
      type: 'rfq',
      title: `Đã có báo giá sỉ cho ${inquiry.productName}`,
      message: `Xưởng báo giá $${inquiry.quotedUnitPriceUSD}/sp (${inquiry.leadTimeDays} ngày).`,
      link: `/${buyerLang}/orders?tab=rfq`
    });

    res.json({ inquiry });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Seller declines an incoming RFQ
router.patch('/:id/decline', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Inquiry not found.' });
    }
    const inquiry = await WholesaleInquiry.findById(req.params.id);
    if (!inquiry) return res.status(404).json({ message: 'Inquiry not found.' });
    if (String(inquiry.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the owning workshop can decline this inquiry.' });
    }
    if (!['open', 'quoted'].includes(inquiry.status)) {
      return res.status(400).json({ message: 'Cannot decline an inquiry that is already closed.' });
    }
    inquiry.status = 'declined';
    inquiry.sellerNote = String(req.body.sellerNote || 'Workshop declined this wholesale request.').trim().slice(0, 1200);
    await inquiry.save();

    const buyer = await User.findById(inquiry.buyerId).select('preferredLang').lean();
    const buyerLang = buyer?.preferredLang === 'en' ? 'en' : 'vi';
    await createNotification({
      userId: inquiry.buyerId,
      type: 'rfq',
      title: `Xưởng đã từ chối báo giá sỉ ${inquiry.productName}`,
      message: inquiry.sellerNote,
      link: `/${buyerLang}/orders?tab=rfq`
    });

    res.json({ inquiry });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer cancels an open or unredeemed accepted RFQ
router.post('/:id/cancel', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Inquiry not found.' });
    }
    const inquiry = await WholesaleInquiry.findById(req.params.id);
    if (!inquiry) return res.status(404).json({ message: 'Inquiry not found.' });
    if (String(inquiry.buyerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to cancel this inquiry.' });
    }
    if (!['open', 'quoted', 'accepted'].includes(inquiry.status)) {
      return res.status(400).json({ message: 'This inquiry is already closed.' });
    }
    if (['quoted', 'accepted'].includes(inquiry.status) && quoteExpiresAt(inquiry) <= new Date()) {
      return res.status(409).json({
        error: 'RFQ_EXPIRED',
        message: 'Báo giá đã hết hạn, không cần hủy thêm.'
      });
    }
    const activeOrder = await Order.exists({ inquiryId: inquiry._id, status: { $ne: 'cancelled' } });
    if (activeOrder) {
      return res.status(409).json({ message: 'Cannot cancel an RFQ that is already linked to an active order.' });
    }

    inquiry.status = 'cancelled';
    inquiry.sellerNote = inquiry.sellerNote || 'Cancelled by buyer.';
    await inquiry.save();

    await createNotification({
      userId: inquiry.sellerId,
      type: 'rfq',
      title: `Khách đã hủy yêu cầu báo giá sỉ`,
      message: `${req.user.name} đã hủy RFQ cho ${inquiry.productName}.`,
      link: '/seller/inquiries'
    });

    res.json({ inquiry });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer accepts or declines quote (with TOCTOU expectedQuotedUnitPriceUSD guard)
router.patch('/:id/respond', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Inquiry not found.' });
    }
    const decision = req.body.decision;
    if (!['accepted', 'declined'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be "accepted" or "declined".' });
    }
    const inquiry = await WholesaleInquiry.findById(req.params.id);
    if (!inquiry) return res.status(404).json({ message: 'Inquiry not found.' });
    if (String(inquiry.buyerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Not authorized to respond to this inquiry.' });
    }
    if (inquiry.status !== 'quoted') {
      return res.status(400).json({ message: 'Only quoted inquiries can be accepted or declined.' });
    }
    if (decision === 'accepted' && quoteExpiresAt(inquiry) <= new Date()) {
      return res.status(409).json({ message: 'Báo giá đã hết hạn.' });
    }
    if (decision === 'accepted' && inquiry.incoterms === 'FOB') {
      return res.status(400).json({ message: 'FOB needs a separate agreement with the workshop.' });
    }
    if (
      decision === 'accepted' &&
      req.body.expectedQuotedUnitPriceUSD !== undefined &&
      toCents(req.body.expectedQuotedUnitPriceUSD) !== toCents(inquiry.quotedUnitPriceUSD)
    ) {
      return res.status(409).json({
        error: 'QUOTE_PRICE_CHANGED',
        message: 'Xưởng vừa cập nhật lại đơn giá báo sỉ. Vui lòng tải lại trang và kiểm tra trước khi chốt.'
      });
    }
    if (decision === 'accepted') {
      const product = await Product.findOne({ _id: inquiry.productId, isActive: true }).select('stock sellerId').lean();
      if (!product) {
        return res.status(409).json({ message: 'Sản phẩm đã ngừng bán, không thể chốt báo giá.' });
      }
      const sellerActive = await User.exists({ _id: product.sellerId, role: 'seller', isActive: true });
      if (!sellerActive) {
        return res.status(409).json({ error: 'WORKSHOP_INACTIVE', message: 'Xưởng hiện đang tạm ngừng hoạt động.' });
      }
      if (Number(product.stock || 0) < inquiry.requestedQty) {
        return res.status(409).json({
          error: 'INSUFFICIENT_STOCK',
          message: `Tồn kho hiện tại (${product.stock}) không đủ cho số lượng RFQ (${inquiry.requestedQty}).`
        });
      }
    }

    inquiry.status = decision;
    await inquiry.save();

    await createNotification({
      userId: inquiry.sellerId,
      type: 'rfq',
      title: decision === 'accepted' ? 'Khách đã chốt báo giá sỉ!' : 'Khách đã từ chối báo giá sỉ',
      message: `${inquiry.buyerName} đã ${decision === 'accepted' ? 'chấp nhận' : 'từ chối'} báo giá $${inquiry.quotedUnitPriceUSD}/sp.`,
      link: '/seller/inquiries'
    });

    res.json({ inquiry });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
