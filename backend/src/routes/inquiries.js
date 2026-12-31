import express from 'express';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import WholesaleInquiry, {quoteExpiresAt} from '../models/WholesaleInquiry.js';
import Product from '../models/Product.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { createNotification } from '../services/notificationService.js';

const router = express.Router();

// The unique link on the order is the authoritative record of redemption.
async function withRedemptions(inquiries) {
  const orders = await Order.find({inquiryId:{$in:inquiries.map(i=>i._id)}}).select('inquiryId orderNumber').lean();
  const redeemed = new Map(orders.map(o=>[String(o.inquiryId),o.orderNumber]));
  return inquiries.map(i => {
    if (redeemed.has(String(i._id))) return {...i,status:'converted',orderNumber:redeemed.get(String(i._id))};
    if (!['accepted','quoted'].includes(i.status)) return i;
    const expiresAt = quoteExpiresAt(i);
    return {...i,expiresAt, status:expiresAt <= new Date() ? 'expired' : i.status};
  });
}

// Buyer submits a Micro-B2B Request for Quote (RFQ)
router.post('/', requireAuth, async (req, res) => {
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
    const product = await Product.findOne({ _id: productId, isActive: true }).lean();
    if (!product) return res.status(404).json({ message: 'Product not found.' });

    if (!['DDP','DAP'].includes(incoterms)) return res.status(400).json({message:'FOB needs a separate agreement with the workshop.'});
    const inquiry = await WholesaleInquiry.create({
      productId: product._id,
      productName: product.name.en,
      sellerId: product.sellerId,
      buyerId: req.user._id,
      buyerName: req.user.name,
      buyerEmail: req.user.email,
      destinationCountry: String(destinationCountry || req.user.country || 'US').toUpperCase(),
      requestedQty: qty,
      targetUnitPriceUSD: Math.max(0, Number(targetUnitPriceUSD) || 0),
      incoterms: ['DDP', 'DAP', 'FOB'].includes(incoterms) ? incoterms : 'DDP',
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
router.get('/mine', requireAuth, async (req, res) => {
  try {
    const inquiries = await WholesaleInquiry.find({ buyerId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();
    res.json({ inquiries:await withRedemptions(inquiries) });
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
    res.json({ inquiries:await withRedemptions(inquiries) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller sends a custom wholesale quote
router.patch('/:id/quote', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const inquiry = await WholesaleInquiry.findById(req.params.id);
    if (!inquiry) return res.status(404).json({ message: 'Inquiry not found.' });
    if (String(inquiry.sellerId) !== String(req.user._id)) {
      return res.status(403).json({ message: 'Only the owning workshop can quote this inquiry.' });
    }

    if (!['open','quoted'].includes(inquiry.status)) return res.status(409).json({message:'Báo giá đã đóng.'});
    const quotedUnitPriceUSD = Number(req.body.quotedUnitPriceUSD);
    const leadTimeDays = Math.floor(Number(req.body.leadTimeDays || 10));
    if (!Number.isFinite(quotedUnitPriceUSD) || quotedUnitPriceUSD < 0.01) {
      return res.status(400).json({ message: 'quotedUnitPriceUSD must be greater than 0.' });
    }

    inquiry.quotedUnitPriceUSD = Number(quotedUnitPriceUSD.toFixed(2));
    inquiry.leadTimeDays = Math.max(1, leadTimeDays);
    inquiry.sellerNote = String(req.body.sellerNote || '').trim().slice(0, 1200);
    inquiry.status = 'quoted';
    inquiry.quotedAt = new Date();
    await inquiry.save();

    await createNotification({
      userId: inquiry.buyerId,
      type: 'rfq',
      title: `Đã có báo giá sỉ cho ${inquiry.productName}`,
      message: `Xưởng báo giá $${inquiry.quotedUnitPriceUSD}/sp (${inquiry.leadTimeDays} ngày).`,
      link: '/vi/orders'
    });

    res.json({ inquiry });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Seller declines an incoming RFQ
router.patch('/:id/decline', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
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

    await createNotification({
      userId: inquiry.buyerId,
      type: 'rfq',
      title: `Xưởng đã từ chối báo giá sỉ ${inquiry.productName}`,
      message: inquiry.sellerNote,
      link: '/vi/orders'
    });

    res.json({ inquiry });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Buyer accepts or declines quote
router.patch('/:id/respond', requireAuth, async (req, res) => {
  try {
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

    if (decision === 'accepted' && quoteExpiresAt(inquiry) <= new Date()) return res.status(409).json({message:'Báo giá đã hết hạn.'});
    if (decision === 'accepted' && inquiry.incoterms === 'FOB') return res.status(400).json({message:'FOB needs a separate agreement with the workshop.'});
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
