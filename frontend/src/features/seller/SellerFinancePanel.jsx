import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Clock, Landmark, Percent, RefreshCw, Wallet } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { useDialog } from '../../context/DialogContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import TablePagination, { paginateList } from '../../components/TablePagination.jsx';

const payoutStatusMeta = {
  pending: { vi: 'Chờ duyệt', en: 'Pending review', cls: 'bg-amber-100 text-amber-800' },
  approved: { vi: 'Đã duyệt chi', en: 'Approved', cls: 'bg-sky-100 text-sky-800' },
  paid: { vi: 'Đã ghi nhận chi trả', en: 'Payout recorded', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { vi: 'Từ chối', en: 'Rejected', cls: 'bg-rose-100 text-rose-800' },
  cancelled: { vi: 'Đã hủy', en: 'Cancelled', cls: 'bg-slate-100 text-slate-600' }
};

const fmtUSD = (val) => `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SellerFinancePanel() {
  const showToast = useNotice();
  const { confirm } = useDialog();
  const { lang, locale, t } = usePortalLang();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [payoutsPage, setPayoutsPage] = useState(1);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [form, setForm] = useState({
    amountUSD: '',
    bankName: '',
    accountNo: '',
    accountHolder: '',
    note: ''
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/payouts/seller/summary');
      setData(res);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const handleRequestPayout = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/payouts/seller/request', {
        method: 'POST',
        body: {
          ...form,
          amountUSD: Number(form.amountUSD)
        }
      });
      showToast(t('Đã gửi yêu cầu đối soát & rút tiền tới kế toán VietBridge.', 'Payout request submitted to VietBridge finance.'));
      setForm((prev) => ({ ...prev, amountUSD: '', note: '' }));
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelPayout = async (payout) => {
    const amountLabel = `$${Number(payout.amountUSD).toFixed(2)}`;
    const ok = await confirm({
      tone: 'danger',
      badge: amountLabel,
      title: t('Hủy yêu cầu rút tiền?', 'Cancel payout request?'),
      message: t(
        `Yêu cầu rút ${amountLabel} đang chờ duyệt sẽ bị hủy và số dư sẽ quay về tài khoản khả dụng của xưởng.`,
        `Your pending payout request of ${amountLabel} will be cancelled and returned to your available balance.`
      ),
      confirmLabel: t('Hủy yêu cầu', 'Cancel request'),
      cancelLabel: t('Quay lại', 'Keep request')
    });
    if (!ok) return;
    try {
      await apiRequest(`/api/payouts/seller/${payout._id}/cancel`, { method: 'POST' });
      showToast(t('Đã hủy yêu cầu rút tiền.', 'Payout request cancelled.'));
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const s = data?.summary || {};
  const payouts = data?.payouts || [];
  const ledger = data?.ledger || [];
  const feePct = Math.round((s.platformFeeRate || 0.08) * 100);
  const maxSafePayout = s.safeWithdrawableUSD !== undefined ? s.safeWithdrawableUSD : (s.availableBalanceUSD || 0);

  return (
    <div className="portal-content space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl flex items-center gap-2">
            <Wallet className="text-[#944320]" /> {t('Tài chính & Đối soát xưởng', 'Workshop Finance & Settlement')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {lang === 'vi' ? (
              <>
                Phí sàn tiêu chuẩn <strong>{feePct}%</strong> trên đơn hàng đã giao thành công. Đơn đang vận chuyển được giữ ở trạng thái tạm giữ (Escrow).
              </>
            ) : (
              <>
                Standard platform fee is <strong>{feePct}%</strong> on delivered orders. Orders in transit are held in escrow.
              </>
            )}
          </p>
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold hover:bg-slate-50">
          <RefreshCw size={14} /> {t('Làm mới', 'Refresh')}
        </button>
      </header>

      {loading && !data ? (
        <div className="card-glass p-6 text-sm text-slate-500">{t('Đang tổng hợp dữ liệu đối soát…', 'Compiling settlement data…')}</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card-glass p-4 space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-1.5"><Banknote size={14} className="text-[#944320]" /> {t('Số dư khả dụng rút', 'Available for Payout')}</div>
              <div className="text-2xl font-semibold text-[#944320] tabular-nums">{fmtUSD(s.availableBalanceUSD)}</div>
              <div className="text-xs text-slate-500">{t('Đã rút', 'Paid out')}: {fmtUSD(s.paidOutUSD)} · {t('Chờ chi', 'Pending')}: {fmtUSD(s.pendingPayoutUSD)}</div>
            </div>
            <div className="card-glass p-4 space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-1.5"><Landmark size={14} className="text-slate-600" /> {t('Doanh thu ròng sau hoàn', 'Net Delivered Revenue')}</div>
              <div className="text-2xl font-semibold text-slate-900 tabular-nums">{fmtUSD(s.netDeliveredUSD)}</div>
              <div className="text-xs text-slate-500">
                {s.deliveredOrdersCount || 0} {t('đơn', 'orders')} · Gross {fmtUSD(s.grossDeliveredUSD)}
                {(s.refundedDeductionUSD || 0) > 0 && ` · ${t('Trừ hoàn', 'Refunds')} -${fmtUSD(s.refundedDeductionUSD)}`}
              </div>
            </div>
            <div className="card-glass p-4 space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-1.5"><Percent size={14} className="text-slate-600" /> {t(`Phí sàn (${feePct}%), KOL & Hoàn tiền`, `Platform Fee (${feePct}%), KOL & Refunds`)}</div>
              <div className="text-2xl font-semibold text-rose-700 tabular-nums">
                -{fmtUSD((s.platformFeeDeliveredUSD || 0) + (s.affiliateShareDeliveredUSD || 0) + (s.refundedDeductionUSD || 0))}
              </div>
              <div className="text-xs text-slate-500">
                {t('Phí sàn', 'Platform')} {fmtUSD(s.platformFeeDeliveredUSD)} · KOL {fmtUSD(s.affiliateShareDeliveredUSD)} · {t('Hoàn', 'Refunds')} {fmtUSD(s.refundedDeductionUSD)} ({s.refundedOrdersCount || 0} {t('đơn', 'orders')})
              </div>
            </div>
            <div className="card-glass p-4 space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-1.5"><Clock size={14} className="text-slate-600" /> {t('Tạm giữ chờ giao (Escrow)', 'Pending Escrow')}</div>
              <div className="text-2xl font-semibold text-slate-900 tabular-nums">{fmtUSD(s.pendingEscrowNetUSD)}</div>
              <div className="text-xs text-slate-500">{s.escrowOrdersCount || 0} {t('đơn đang xử lý/vận chuyển', 'orders in processing/transit')}</div>
            </div>
          </div>

          {(s.disputeHoldUSD || 0) > 0 && (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              <strong>{t('Đang tạm phong tỏa do khiếu nại mở:', 'Dispute hold active:')} {fmtUSD(s.disputeHoldUSD)} ({s.openDisputesCount || 0} {t('khiếu nại', 'open claim(s)')}).</strong>{' '}
              {t(
                `Số tiền rút an toàn tối đa hiện tại là ${fmtUSD(maxSafePayout)}. Khoản phong tỏa sẽ được mở ngay khi khiếu nại hoàn tất.`,
                `Maximum safe withdrawal right now is ${fmtUSD(maxSafePayout)}. Held funds release once open claims close.`
              )}
            </div>
          )}

          {(s.deficitUSD || 0) > 0 && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
              <strong>{t('Khoản cần bù trừ sau hoàn tiền:', 'Refund deficit balance:')} {fmtUSD(s.deficitUSD)}.</strong>{' '}
              {t(
                'Do phát sinh hoàn tiền sau khi xưởng đã rút số dư trước đó, hệ thống sẽ tự động khấu trừ khoản này vào doanh thu quyết toán tiếp theo.',
                'Because a refund occurred after a previous payout, this amount will be deducted automatically from your next settled revenue.'
              )}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-12 items-start">
            {/* Payout Request Form */}
            <form onSubmit={handleRequestPayout} className="lg:col-span-5 card-glass p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900">{t('Tạo yêu cầu rút tiền (Payout)', 'Request Payout')}</h2>
                {maxSafePayout >= 10 && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, amountUSD: String(maxSafePayout) }))}
                    className="font-bold text-amber-800 hover:underline"
                  >
                    {t('Rút tối đa', 'Withdraw max')} ({fmtUSD(maxSafePayout)})
                  </button>
                )}
              </div>
              <div>
                <label htmlFor="payout-amount" className="block font-bold text-slate-700 mb-1">{t('Số tiền muốn rút (USD, tối thiểu $10) *', 'Withdrawal Amount (USD, min $10) *')}</label>
                <input
                  id="payout-amount"
                  type="number"
                  step="0.01"
                  min="10"
                  max={Math.max(10, maxSafePayout)}
                  required
                  value={form.amountUSD}
                  onChange={(e) => setForm({ ...form, amountUSD: e.target.value })}
                  placeholder={t('VD: 150.00', 'e.g., 150.00')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="payout-bank" className="block font-medium text-slate-700 mb-1">{t('Ngân hàng nhận *', 'Receiving Bank *')}</label>
                  <input id="payout-bank" required value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder={t('VD: Vietcombank', 'e.g., Vietcombank')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="payout-acc" className="block font-medium text-slate-700 mb-1">{t('Số tài khoản *', 'Account Number *')}</label>
                  <input id="payout-acc" required value={form.accountNo} onChange={(e) => setForm({ ...form, accountNo: e.target.value })} placeholder="001100..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm" />
                </div>
              </div>
              <div>
                <label htmlFor="payout-holder" className="block font-medium text-slate-700 mb-1">{t('Tên chủ tài khoản (không dấu) *', 'Account Holder Name (ASCII) *')}</label>
                <input id="payout-holder" required value={form.accountHolder} onChange={(e) => setForm({ ...form, accountHolder: e.target.value })} placeholder={user?.name ? user.name.toUpperCase() : 'NGUYEN VAN A'} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase" />
              </div>
              <div>
                <label htmlFor="payout-note" className="block font-bold text-slate-700 mb-1">{t('Ghi chú kỳ đối soát (tùy chọn)', 'Settlement Note (optional)')}</label>
                <input id="payout-note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder={t('VD: Đối soát đợt 2 tháng 12', 'e.g., December batch 2 settlement')} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
              </div>
              <button
                type="submit"
                disabled={submitting || maxSafePayout < 10}
                className="portal-primary w-full justify-center !py-2.5 disabled:opacity-50"
              >
                {submitting ? t('Đang gửi yêu cầu…', 'Submitting request…') : t('Gửi yêu cầu rút tiền', 'Submit Payout Request')}
              </button>
            </form>

            {/* Payout History */}
            <div className="lg:col-span-7 card-glass overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3 text-sm font-extrabold text-slate-900">
                {t('Lịch sử yêu cầu rút tiền', 'Payout History')} ({payouts.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <tr>
                      <th className="p-3">{t('Ngày tạo', 'Date')}</th>
                      <th className="p-3">{t('Tài khoản nhận', 'Receiving Account')}</th>
                      <th className="p-3 text-right">{t('Số tiền', 'Amount')}</th>
                      <th className="p-3">{t('Trạng thái', 'Status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payouts.length === 0 ? (
                      <tr><td colSpan={4} className="p-6 text-center text-slate-500">{t('Chưa có yêu cầu rút tiền nào.', 'No payout requests yet.')}</td></tr>
                    ) : paginateList(payouts, payoutsPage, 10).items.map((p) => {
                      const meta = payoutStatusMeta[p.status];
                      const label = meta ? meta[lang] : p.status;
                      const cls = meta ? meta.cls : 'bg-slate-100 text-slate-700';
                      return (
                        <tr key={p._id}>
                          <td className="p-3 whitespace-nowrap">{new Date(p.createdAt).toLocaleDateString(locale)}</td>
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{p.bankName} · <span className="font-mono">{p.accountNo}</span></div>
                            <div className="text-slate-500">{p.accountHolder}{p.note ? ` — ${p.note}` : ''}</div>
                          </td>
                          <td className="p-3 text-right font-extrabold text-emerald-700 tabular-nums">{fmtUSD(p.amountUSD)}</td>
                          <td className="p-3 space-y-1">
                            <span className={`inline-block px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${cls}`}>{label}</span>
                            {p.status === 'pending' && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => handleCancelPayout(p)}
                                  className="text-[11px] font-semibold text-rose-700 hover:underline"
                                >
                                  {t('Hủy yêu cầu', 'Cancel')}
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <TablePagination
                page={payoutsPage}
                pageSize={10}
                total={payouts.length}
                setPage={setPayoutsPage}
                loading={loading}
                unitVi="yêu cầu"
                unitEn="requests"
                className="border-t border-slate-100 p-3"
              />
            </div>
          </div>

          {/* Settlement Ledger */}
          <div className="card-glass overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3 text-sm font-extrabold text-slate-900">
              {t('Bảng kê đối soát từng đơn hàng gần nhất', 'Recent Order Settlement Ledger')} ({ledger.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <tr>
                      <th className="p-3">{t('Mã đơn', 'Order #')}</th>
                      <th className="p-3">{t('Thị trường', 'Market')}</th>
                      <th className="p-3 text-right">{t('Doanh thu gộp', 'Gross')}</th>
                      <th className="p-3 text-right">{t(`Phí sàn (${feePct}%)`, `Platform Fee (${feePct}%)`)}</th>
                      <th className="p-3 text-right">{t('Hoa hồng KOL', 'KOL Commission')}</th>
                      <th className="p-3 text-right">{t('Khấu trừ hoàn', 'Refund Deduction')}</th>
                      <th className="p-3 text-right">{t('Thực nhận', 'Net Payout')}</th>
                      <th className="p-3">{t('Hạch toán', 'Settlement')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledger.length === 0 ? (
                      <tr><td colSpan={8} className="p-6 text-center text-slate-500">{t('Chưa có giao dịch đối soát nào.', 'No settlement entries yet.')}</td></tr>
                    ) : paginateList(ledger, ledgerPage, 15).items.map((row) => (
                      <tr key={row.orderId} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-bold text-slate-900">{row.orderNumber}</td>
                        <td className="p-3">{row.destinationCountry}</td>
                        <td className="p-3 text-right tabular-nums">{fmtUSD(row.grossUSD)}</td>
                        <td className="p-3 text-right text-rose-700 tabular-nums">-{fmtUSD(row.platformFeeUSD)}</td>
                        <td className="p-3 text-right text-amber-700 tabular-nums">{row.affiliateShareUSD > 0 ? `-${fmtUSD(row.affiliateShareUSD)}` : '$0.00'}</td>
                        <td className="p-3 text-right text-rose-700 tabular-nums">{row.refundedDeductionUSD > 0 ? `-${fmtUSD(row.refundedDeductionUSD)}` : '$0.00'}</td>
                        <td className="p-3 text-right font-extrabold text-emerald-700 tabular-nums">{fmtUSD(row.netUSD)}</td>
                        <td className="p-3 space-x-1 whitespace-nowrap">
                          {row.status === 'lost' ? (
                            <span className="px-2 py-0.5 rounded-full font-bold whitespace-nowrap bg-rose-100 text-rose-800">
                              {t('Thất lạc', 'Lost')}
                            </span>
                          ) : row.settled ? (
                            <span className="px-2 py-0.5 rounded-full font-bold whitespace-nowrap bg-emerald-100 text-emerald-800">
                              {t('Đã quyết toán', 'Settled')}
                            </span>
                          ) : row.inHoldPeriod ? (
                            <span className="px-2 py-0.5 rounded-full font-bold whitespace-nowrap bg-amber-100 text-amber-800">
                              {t('Đang chờ đối soát', 'In hold period')}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full font-bold whitespace-nowrap bg-sky-100 text-sky-800">
                              {t('Tạm giữ (Escrow)', 'Escrow')}
                            </span>
                          )}
                          {row.refunded && (
                            <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${row.refundStatus === 'full' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                              {row.refundStatus === 'full' ? t('Đã hoàn tiền', 'Refunded') : t('Hoàn một phần', 'Partial refund')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
              </table>
            </div>
            <TablePagination
              page={ledgerPage}
              pageSize={15}
              total={ledger.length}
              setPage={setLedgerPage}
              loading={loading}
              unitVi="giao dịch"
              unitEn="entries"
              className="border-t border-slate-100 p-3"
            />
          </div>
        </>
      )}
    </div>
  );
}
