import express from 'express';
import Order from '../models/Order.js';
import PayoutRequest from '../models/PayoutRequest.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';

const router = express.Router();
const PLATFORM_FEE_RATE = 0.08;

async function computeSellerFinance(sellerId) {
  const [orders, payouts] = await Promise.all([
    Order.find({ 'items.sellerId': sellerId, status: { $ne: 'cancelled' } })
      .sort({ createdAt: -1 })
      .lean(),
    PayoutRequest.find({ sellerId }).sort({ createdAt: -1 }).lean()
  ]);

  let grossDeliveredUSD = 0;
  let pendingEscrowGrossUSD = 0;
  let platformFeeDeliveredUSD = 0;
  let affiliateShareDeliveredUSD = 0;
  let deliveredOrdersCount = 0;
  let escrowOrdersCount = 0;

  const ledger = [];

  for (const o of orders) {
    const sellerItems = (o.items || []).filter((i) => String(i.sellerId) === String(sellerId));
    const sellerGross = Number(
      sellerItems.reduce((sum, i) => sum + Number(i.lineTotalUSD || 0), 0).toFixed(2)
    );
    const feeUSD = Number((sellerGross * PLATFORM_FEE_RATE).toFixed(2));
    const shareRatio = o.subtotalUSD > 0 ? Math.min(1, sellerGross / o.subtotalUSD) : 1;
    const affiliateUSD = Number(((o.affiliateCommissionUSD || 0) * shareRatio).toFixed(2));
    const netUSD = Number(Math.max(0, sellerGross - feeUSD - affiliateUSD).toFixed(2));

    if (o.status === 'delivered') {
      grossDeliveredUSD += sellerGross;
      platformFeeDeliveredUSD += feeUSD;
      affiliateShareDeliveredUSD += affiliateUSD;
      deliveredOrdersCount += 1;
    } else {
      pendingEscrowGrossUSD += sellerGross;
      escrowOrdersCount += 1;
    }

    if (ledger.length < 30) {
      ledger.push({
        orderId: o._id,
        orderNumber: o.orderNumber,
        destinationCountry: o.destinationCountry,
        status: o.status,
        settled: o.status === 'delivered',
        createdAt: o.createdAt,
        grossUSD: sellerGross,
        platformFeeUSD: feeUSD,
        affiliateShareUSD: affiliateUSD,
        netUSD
      });
    }
  }

  const netDeliveredUSD = Number(
    Math.max(0, grossDeliveredUSD - platformFeeDeliveredUSD - affiliateShareDeliveredUSD).toFixed(2)
  );
  const pendingEscrowNetUSD = Number((pendingEscrowGrossUSD * (1 - PLATFORM_FEE_RATE)).toFixed(2));

  let paidOutUSD = 0;
  let pendingPayoutUSD = 0;
  for (const p of payouts) {
    if (p.status === 'paid') paidOutUSD += Number(p.amountUSD || 0);
    if (p.status === 'pending' || p.status === 'approved') pendingPayoutUSD += Number(p.amountUSD || 0);
  }

  const availableBalanceUSD = Number(Math.max(0, netDeliveredUSD - paidOutUSD - pendingPayoutUSD).toFixed(2));

  return {
    summary: {
      platformFeeRate: PLATFORM_FEE_RATE,
      deliveredOrdersCount,
      escrowOrdersCount,
      grossDeliveredUSD: Number(grossDeliveredUSD.toFixed(2)),
      platformFeeDeliveredUSD: Number(platformFeeDeliveredUSD.toFixed(2)),
      affiliateShareDeliveredUSD: Number(affiliateShareDeliveredUSD.toFixed(2)),
      netDeliveredUSD,
      pendingEscrowGrossUSD: Number(pendingEscrowGrossUSD.toFixed(2)),
      pendingEscrowNetUSD,
      paidOutUSD: Number(paidOutUSD.toFixed(2)),
      pendingPayoutUSD: Number(pendingPayoutUSD.toFixed(2)),
      availableBalanceUSD
    },
    payouts,
    ledger
  };
}

// Seller finance overview, settlement ledger & payout history
router.get('/seller/summary', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const data = await computeSellerFinance(req.user._id);
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller requests a payout from available settled balance
router.post('/seller/request', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const amountUSD = Number(Number(req.body.amountUSD).toFixed(2));
    const bankName = String(req.body.bankName || '').trim();
    const accountNo = String(req.body.accountNo || '').trim();
    const accountHolder = String(req.body.accountHolder || '').trim();
    const note = String(req.body.note || '').trim().slice(0, 500);

    if (!Number.isFinite(amountUSD) || amountUSD < 10) {
      return res.status(400).json({ message: 'Số tiền rút tối thiểu là $10.00 USD.' });
    }
    if (!bankName || !accountNo || !accountHolder) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ ngân hàng, số tài khoản và tên chủ tài khoản.' });
    }

    const { summary } = await computeSellerFinance(req.user._id);
    if (amountUSD > summary.availableBalanceUSD + 0.001) {
      return res.status(400).json({
        error: 'INSUFFICIENT_BALANCE',
        message: `Số dư khả dụng hiện tại là $${summary.availableBalanceUSD.toFixed(2)} USD.`
      });
    }

    const payout = await PayoutRequest.create({
      sellerId: req.user._id,
      sellerName: req.user.shopName || req.user.name,
      amountUSD,
      bankName,
      accountNo,
      accountHolder,
      note
    });

    await recordAudit({
      action: 'PAYOUT_REQUESTED',
      severity: 'info',
      actor: req.user,
      ip: req.ip,
      country: 'VN',
      resource: String(payout._id),
      details: { amountUSD, bankName }
    });

    res.status(201).json({ payout });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin global payout queue
router.get('/', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'all') filter.status = String(req.query.status);
    const payouts = await PayoutRequest.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    res.json({ payouts });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin resolves payout request
router.patch('/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const { status, resolutionNote = '' } = req.body;
    if (!['approved', 'paid', 'rejected'].includes(status)) {
      return res.status(400).json({ message: 'Status must be approved, paid, or rejected.' });
    }
    const payout = await PayoutRequest.findById(req.params.id);
    if (!payout) return res.status(404).json({ message: 'Payout request not found.' });

    payout.status = status;
    payout.resolutionNote = String(resolutionNote || '').trim().slice(0, 600);
    payout.resolvedByName = req.user.name;
    payout.resolvedAt = new Date();
    await payout.save();

    await createNotification({
      userId: payout.sellerId,
      type: 'system',
      title: `Yêu cầu rút tiền $${payout.amountUSD.toFixed(2)}: ${status.toUpperCase()}`,
      message: payout.resolutionNote || `Trạng thái đối soát đã được cập nhật bởi ${req.user.name}.`,
      link: '/seller/finance'
    });

    res.json({ payout });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
