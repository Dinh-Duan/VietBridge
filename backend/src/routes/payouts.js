import express from 'express';
import PayoutRequest from '../models/PayoutRequest.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { recordAudit } from '../services/auditService.js';
import { createNotification } from '../services/notificationService.js';
import {
  computeSellerFinance,
  toCents,
  fromCents,
  isValidTwoDecimalPositive,
  withKeyLock,
  maskBankAccount
} from '../services/settlementService.js';

const router = express.Router();

const ALLOWED_PAYOUT_TRANSITIONS = {
  pending: ['approved', 'rejected'],
  approved: ['paid', 'rejected'],
  paid: [],
  rejected: []
};

const PAYOUT_STATUS_VI = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt chi',
  paid: 'Đã chuyển khoản',
  rejected: 'Từ chối'
};

// Seller finance overview, settlement ledger & payout history
router.get('/seller/summary', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    const data = await computeSellerFinance(req.user._id);
    const { availableBalanceCents: _a, deficitCents: _d, ...publicSummary } = data.summary;
    res.json({
      summary: publicSummary,
      payouts: data.payouts,
      ledger: data.ledger
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Seller requests a payout from available settled balance (concurrency-locked per seller)
router.post('/seller/request', requireAuth, requireRoles('seller'), async (req, res) => {
  try {
    if (!isValidTwoDecimalPositive(req.body.amountUSD)) {
      return res.status(400).json({ message: 'Số tiền rút phải là số dương hợp lệ (tối đa 2 chữ số thập phân).' });
    }
    const amountCents = toCents(req.body.amountUSD);
    const amountUSD = fromCents(amountCents);
    const bankName = String(req.body.bankName || '').trim();
    const accountNo = String(req.body.accountNo || '').trim();
    const accountHolder = String(req.body.accountHolder || '').trim();
    const note = String(req.body.note || '').trim().slice(0, 500);

    if (amountCents < 1000) {
      return res.status(400).json({ message: 'Số tiền rút tối thiểu là $10.00 USD.' });
    }
    if (!bankName || !accountNo || !accountHolder) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ ngân hàng, số tài khoản và tên chủ tài khoản.' });
    }

    const result = await withKeyLock(`seller-payout:${req.user._id}`, async () => {
      const { summary } = await computeSellerFinance(req.user._id);
      if (amountCents > summary.availableBalanceCents) {
        return {
          status: 400,
          body: {
            error: 'INSUFFICIENT_BALANCE',
            message: `Số dư khả dụng hiện tại là $${summary.availableBalanceUSD.toFixed(2)} USD.`
          }
        };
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
        details: { amountUSD, bankName, accountNoMasked: maskBankAccount(accountNo) }
      });

      return { status: 201, body: { payout } };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

// Admin global payout queue with full-dataset KPI summary & pagination
router.get('/', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const filter = {};
    if (req.query.status && req.query.status !== 'all') {
      filter.status = String(req.query.status);
    }
    if (req.query.search && String(req.query.search).trim()) {
      const rx = new RegExp(String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ sellerName: rx }, { bankName: rx }, { accountHolder: rx }];
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const [rawPayouts, totalFiltered, kpiAgg] = await Promise.all([
      PayoutRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PayoutRequest.countDocuments(filter),
      PayoutRequest.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalUSD: { $sum: '$amountUSD' }
          }
        }
      ])
    ]);

    const byStatus = new Map(kpiAgg.map((r) => [r._id, r]));
    const pendingCount = byStatus.get('pending')?.count || 0;
    const approvedCount = byStatus.get('approved')?.count || 0;
    const paidCount = byStatus.get('paid')?.count || 0;
    const rejectedCount = byStatus.get('rejected')?.count || 0;
    const pendingHoldAmountCents =
      toCents(byStatus.get('pending')?.totalUSD || 0) +
      toCents(byStatus.get('approved')?.totalUSD || 0);
    const paidTotalCents = toCents(byStatus.get('paid')?.totalUSD || 0);

    const payouts = rawPayouts.map((p) => ({
      ...p,
      accountNoMasked: maskBankAccount(p.accountNo)
    }));

    res.json({
      payouts,
      pagination: {
        page,
        limit,
        total: totalFiltered,
        totalPages: Math.max(1, Math.ceil(totalFiltered / limit))
      },
      summary: {
        pendingCount,
        approvedCount,
        paidCount,
        rejectedCount,
        pendingHoldAmountUSD: fromCents(pendingHoldAmountCents),
        paidTotalUSD: fromCents(paidTotalCents)
      }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Admin resolves payout request with strict state transitions, balance re-check, and concurrency control
router.patch('/:id', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const { status, resolutionNote = '' } = req.body;
    if (!['approved', 'paid', 'rejected'].includes(status)) {
      return res.status(400).json({
        error: 'INVALID_PAYOUT_STATE',
        message: 'Trạng thái xử lý phải là approved, paid hoặc rejected.'
      });
    }

    const existing = await PayoutRequest.findById(req.params.id).lean();
    if (!existing) {
      return res.status(404).json({ message: 'Không tìm thấy yêu cầu rút tiền.' });
    }

    const result = await withKeyLock(`seller-payout:${existing.sellerId}`, async () => {
      const current = await PayoutRequest.findById(req.params.id).lean();
      if (!current) {
        return { status: 404, body: { message: 'Không tìm thấy yêu cầu rút tiền.' } };
      }

      const allowedNext = ALLOWED_PAYOUT_TRANSITIONS[current.status] || [];
      if (!allowedNext.includes(status)) {
        return {
          status: 400,
          body: {
            error: 'INVALID_PAYOUT_STATE',
            message: `Không thể chuyển yêu cầu rút tiền từ "${PAYOUT_STATUS_VI[current.status] || current.status}" sang "${PAYOUT_STATUS_VI[status] || status}".`
          }
        };
      }

      // Re-verify settled balance before approving or marking paid (excluding this payout's own hold)
      if (status === 'approved' || status === 'paid') {
        const { summary } = await computeSellerFinance(current.sellerId, {
          excludePayoutId: current._id
        });
        const payoutCents = toCents(current.amountUSD);
        if (payoutCents > summary.availableBalanceCents) {
          return {
            status: 400,
            body: {
              error: 'INSUFFICIENT_BALANCE_AFTER_REFUND',
              message: `Số dư khả dụng sau đối soát/hoàn tiền chỉ còn $${summary.availableBalanceUSD.toFixed(2)} USD, không đủ chi trả $${current.amountUSD.toFixed(2)} USD.`
            }
          };
        }
      }

      const cleanNote = String(resolutionNote || '').trim().slice(0, 600);
      const resolvedAt = new Date();
      const updated = await PayoutRequest.findOneAndUpdate(
        { _id: current._id, status: current.status },
        {
          $set: {
            status,
            resolutionNote: cleanNote,
            resolvedByName: req.user.name,
            resolvedAt
          }
        },
        { new: true }
      );

      if (!updated) {
        return {
          status: 400,
          body: {
            error: 'INVALID_PAYOUT_STATE',
            message: 'Yêu cầu rút tiền vừa được quản trị viên khác xử lý.'
          }
        };
      }

      await recordAudit({
        action: 'PAYOUT_RESOLVED',
        severity: 'info',
        actor: req.user,
        ip: req.ip,
        country: 'VN',
        resource: String(updated._id),
        details: {
          payoutId: String(updated._id),
          sellerName: updated.sellerName,
          previousStatus: current.status,
          nextStatus: updated.status,
          amountUSD: updated.amountUSD,
          resolvedBy: req.user.name,
          resolvedAt: resolvedAt.toISOString(),
          resolutionNote: cleanNote
        }
      });

      const statusLabelVi = PAYOUT_STATUS_VI[updated.status] || updated.status;
      await createNotification({
        userId: updated.sellerId,
        type: 'system',
        title: `Yêu cầu rút tiền $${updated.amountUSD.toFixed(2)}: ${statusLabelVi}`,
        message:
          updated.resolutionNote ||
          `Yêu cầu đối soát đã được ${req.user.name} cập nhật sang trạng thái "${statusLabelVi}".`,
        link: '/seller/finance'
      });

      return { status: 200, body: { payout: updated } };
    });

    return res.status(result.status).json(result.body);
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

export default router;
