import express from 'express';
import mongoose from 'mongoose';
import Conversation from '../models/Conversation.js';
import DirectMessage from '../models/DirectMessage.js';
import User from '../models/User.js';
import Product from '../models/Product.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { emitToUser } from '../services/realtimeService.js';
import { createNotification } from '../services/notificationService.js';

const router = express.Router();

function formatConversation(conv, viewerRole) {
  const buyer = conv.buyerId;
  const seller = conv.sellerId;
  const isBuyer = viewerRole === 'customer';
  return {
    _id: conv._id,
    buyerId: buyer?._id || buyer,
    sellerId: seller?._id || seller,
    buyerName: buyer?.name || 'Buyer',
    sellerName: seller?.shopName || seller?.name || 'Workshop',
    sellerOwnerName: seller?.name || '',
    originProvince: seller?.originProvince || 'Vietnam',
    partnerName: isBuyer ? (seller?.shopName || seller?.name || 'Workshop') : (buyer?.name || 'Buyer'),
    partnerSubtitle: isBuyer ? (seller?.originProvince || 'Vietnam') : (buyer?.country || 'Global buyer'),
    partnerActive: isBuyer ? Boolean(seller?.isActive !== false) : Boolean(buyer?.isActive !== false),
    lastMessageText: conv.lastMessageText || '',
    lastMessageAt: conv.lastMessageAt,
    unreadCount: isBuyer ? (conv.unreadByBuyer || 0) : (conv.unreadBySeller || 0)
  };
}

function getParticipantIds(conv) {
  const buyerId = conv?.buyerId?._id || conv?.buyerId;
  const sellerId = conv?.sellerId?._id || conv?.sellerId;
  return {
    buyerId: buyerId ? String(buyerId) : '',
    sellerId: sellerId ? String(sellerId) : ''
  };
}

// Quick unread badge count for header
router.get('/unread-count', requireAuth, async (req, res) => {
  try {
    if (req.user.role === 'customer') {
      const agg = await Conversation.aggregate([
        { $match: { buyerId: req.user._id, unreadByBuyer: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: '$unreadByBuyer' } } }
      ]);
      return res.json({ unreadCount: agg[0]?.total || 0 });
    }
    if (req.user.role === 'seller') {
      const agg = await Conversation.aggregate([
        { $match: { sellerId: req.user._id, unreadBySeller: { $gt: 0 } } },
        { $group: { _id: null, total: { $sum: '$unreadBySeller' } } }
      ]);
      return res.json({ unreadCount: agg[0]?.total || 0 });
    }
    return res.json({ unreadCount: 0 });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// List conversations for current buyer or seller
router.get('/conversations', requireAuth, requireRoles('customer', 'seller'), async (req, res) => {
  try {
    const query = req.user.role === 'customer' ? { buyerId: req.user._id } : { sellerId: req.user._id };
    const convs = await Conversation.find(query)
      .populate('buyerId', 'name email country isActive preferredLang')
      .populate('sellerId', 'name shopName originProvince isActive')
      .sort({ lastMessageAt: -1 })
      .limit(50)
      .lean();

    const formatted = convs.map((c) => formatConversation(c, req.user.role));
    const totalUnread = formatted.reduce((sum, c) => sum + c.unreadCount, 0);
    res.json({ conversations: formatted, totalUnread });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Buyer opens or resumes a 1-1 conversation with a workshop
router.post('/conversations', requireAuth, requireRoles('customer'), async (req, res) => {
  try {
    const { sellerId, productId } = req.body;
    if (!mongoose.isValidObjectId(sellerId)) {
      return res.status(400).json({ message: 'Valid sellerId is required.' });
    }
    const seller = await User.findOne({ _id: sellerId, role: 'seller', isActive: true })
      .select('name shopName originProvince')
      .lean();
    if (!seller) return res.status(404).json({ message: 'Workshop not found.' });

    const conv = await Conversation.findOneAndUpdate(
      { buyerId: req.user._id, sellerId: seller._id },
      { $setOnInsert: { buyerId: req.user._id, sellerId: seller._id, lastMessageAt: new Date() } },
      { new: true, upsert: true }
    )
      .populate('buyerId', 'name email country')
      .populate('sellerId', 'name shopName originProvince')
      .lean();

    let productContext = null;
    if (productId && mongoose.isValidObjectId(productId)) {
      const prod = await Product.findOne({ _id: productId, sellerId: seller._id, isActive: true })
        .select('_id slug name priceUSD images')
        .lean();
      if (prod) {
        productContext = {
          productId: prod._id,
          slug: prod.slug,
          nameEn: prod.name.en,
          nameVi: prod.name.vi,
          priceUSD: prod.priceUSD,
          image: prod.images?.[0] || ''
        };
      }
    }

    res.status(201).json({
      conversation: formatConversation(conv, 'customer'),
      productContext
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Fetch latest 120 messages (newest-selected then reversed to chronological order) & mark read
router.get('/conversations/:id', requireAuth, requireRoles('customer', 'seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Conversation not found.' });
    }
    const conv = await Conversation.findById(req.params.id)
      .populate('buyerId', 'name email country isActive preferredLang')
      .populate('sellerId', 'name shopName originProvince isActive')
      .lean();
    if (!conv) return res.status(404).json({ message: 'Conversation not found.' });

    const uid = String(req.user._id);
    const { buyerId, sellerId } = getParticipantIds(conv);
    const isBuyer = buyerId === uid;
    const isSeller = sellerId === uid;
    if (!isBuyer && !isSeller) {
      return res.status(403).json({ message: 'Access denied to this conversation.' });
    }

    await Promise.all([
      Conversation.updateOne(
        { _id: conv._id },
        { $set: isBuyer ? { unreadByBuyer: 0 } : { unreadBySeller: 0 } }
      ),
      DirectMessage.updateMany(
        { conversationId: conv._id, senderId: { $ne: req.user._id }, readAt: null },
        { $set: { readAt: new Date() } }
      )
    ]);

    const recentMessages = await DirectMessage.find({ conversationId: conv._id })
      .sort({ createdAt: -1 })
      .limit(120)
      .lean();
    recentMessages.reverse();

    res.json({
      conversation: {
        ...formatConversation(conv, req.user.role),
        unreadCount: 0
      },
      messages: recentMessages
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Mark an active conversation read without refetching full history
router.patch('/conversations/:id/read', requireAuth, requireRoles('customer', 'seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Conversation not found.' });
    }
    const conv = await Conversation.findById(req.params.id).select('buyerId sellerId').lean();
    if (!conv) return res.status(404).json({ message: 'Conversation not found.' });

    const uid = String(req.user._id);
    const isBuyer = String(conv.buyerId) === uid;
    const isSeller = String(conv.sellerId) === uid;
    if (!isBuyer && !isSeller) {
      return res.status(403).json({ message: 'Access denied to this conversation.' });
    }

    await Promise.all([
      Conversation.updateOne(
        { _id: conv._id },
        { $set: isBuyer ? { unreadByBuyer: 0 } : { unreadBySeller: 0 } }
      ),
      DirectMessage.updateMany(
        { conversationId: conv._id, senderId: { $ne: req.user._id }, readAt: null },
        { $set: { readAt: new Date() } }
      )
    ]);
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Send a message inside a conversation (atomic unread $inc + Socket.IO push + typed notification)
router.post('/conversations/:id/messages', requireAuth, requireRoles('customer', 'seller'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: 'Conversation not found.' });
    }
    const cleanBody = String(req.body.body || '').trim();
    if (!cleanBody) {
      return res.status(400).json({ message: 'Message body cannot be empty.' });
    }

    const conv = await Conversation.findById(req.params.id)
      .populate('buyerId', 'name email country isActive preferredLang')
      .populate('sellerId', 'name shopName originProvince isActive')
      .lean();
    if (!conv) return res.status(404).json({ message: 'Conversation not found.' });

    const uid = String(req.user._id);
    const { buyerId, sellerId } = getParticipantIds(conv);
    const isBuyer = buyerId === uid;
    const isSeller = sellerId === uid;
    if (!isBuyer && !isSeller) {
      return res.status(403).json({ message: 'Access denied to this conversation.' });
    }

    const recipientObj = isBuyer ? conv.sellerId : conv.buyerId;
    if (!recipientObj || recipientObj.isActive === false) {
      return res.status(403).json({ message: 'Recipient account is no longer active.' });
    }

    let productRef = undefined;
    if (req.body.productId && mongoose.isValidObjectId(req.body.productId)) {
      const prod = await Product.findOne({ _id: req.body.productId, sellerId, isActive: true })
        .select('_id slug name priceUSD images')
        .lean();
      if (prod) {
        productRef = {
          productId: prod._id,
          slug: prod.slug,
          nameEn: prod.name.en,
          nameVi: prod.name.vi,
          priceUSD: prod.priceUSD,
          image: prod.images?.[0] || ''
        };
      }
    }

    const senderDisplayName = isSeller ? (req.user.shopName || req.user.name) : req.user.name;
    const msg = await DirectMessage.create({
      conversationId: conv._id,
      senderId: req.user._id,
      senderRole: req.user.role,
      senderName: senderDisplayName,
      body: cleanBody.slice(0, 2000),
      ...(productRef ? { productRef } : {})
    });

    const updatedConv = await Conversation.findOneAndUpdate(
      { _id: conv._id },
      {
        $set: {
          lastMessageText: cleanBody.slice(0, 200),
          lastMessageAt: msg.createdAt,
          lastSenderId: req.user._id
        },
        $inc: isBuyer ? { unreadBySeller: 1 } : { unreadByBuyer: 1 }
      },
      { new: true }
    )
      .populate('buyerId', 'name email country')
      .populate('sellerId', 'name shopName originProvince')
      .lean();

    const payload = {
      conversationId: String(conv._id),
      message: msg.toObject()
    };
    if (buyerId) emitToUser(buyerId, 'chat:message', payload);
    if (sellerId) emitToUser(sellerId, 'chat:message', payload);

    const recipientId = isBuyer ? sellerId : buyerId;
    const buyerLang = conv.buyerId?.preferredLang === 'en' ? 'en' : 'vi';
    if (recipientId) {
      await createNotification({
        userId: recipientId,
        type: 'message',
        title: `Tin nhắn mới từ ${senderDisplayName}`,
        message: cleanBody.slice(0, 120),
        link: isBuyer ? `/seller/messages?conversationId=${conv._id}` : `/${buyerLang}/messages?conversationId=${conv._id}`
      });
    }

    res.status(201).json({
      message: msg,
      conversation: formatConversation(updatedConv || conv, req.user.role)
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
