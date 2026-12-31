import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Clock, Landmark, Percent, RefreshCw, Wallet } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { useAuth } from '../auth/AuthContext.jsx';

const payoutStatusMeta = {
  pending: ['Chờ duyệt', 'bg-amber-100 text-amber-800'],
  approved: ['Đã duyệt chi', 'bg-sky-100 text-sky-800'],
  paid: ['Đã chuyển khoản', 'bg-emerald-100 text-emerald-800'],
  rejected: ['Từ chối', 'bg-rose-100 text-rose-800']
};

const fmtUSD = (val) => `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function SellerFinancePanel() {
  const showToast = useNotice();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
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
      showToast('Đã gửi yêu cầu đối soát & rút tiền tới kế toán VietBridge.');
      setForm((prev) => ({ ...prev, amountUSD: '', note: '' }));
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const s = data?.summary || {};
  const payouts = data?.payouts || [];
  const ledger = data?.ledger || [];

  return (
    <div className="portal-content space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl flex items-center gap-2">
            <Wallet className="text-[#944320]" /> Tài chính & Đối soát xưởng
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Phí sàn tiêu chuẩn <strong>{Math.round((s.platformFeeRate || 0.08) * 100)}%</strong> trên đơn hàng đã giao thành công. Đơn đang vận chuyển được giữ ở trạng thái tạm giữ (Escrow).
          </p>
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold hover:bg-slate-50">
          <RefreshCw size={14} /> Làm mới
        </button>
      </header>

      {loading && !data ? (
        <div className="card-glass p-6 text-sm text-slate-500">Đang tổng hợp dữ liệu đối soát…</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="card-glass p-4 space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-1.5"><Banknote size={14} className="text-[#944320]" /> Số dư khả dụng rút</div>
              <div className="text-2xl font-semibold text-[#944320] tabular-nums">{fmtUSD(s.availableBalanceUSD)}</div>
              <div className="text-xs text-slate-500">Đã rút: {fmtUSD(s.paidOutUSD)} · Chờ chi: {fmtUSD(s.pendingPayoutUSD)}</div>
            </div>
            <div className="card-glass p-4 space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-1.5"><Landmark size={14} className="text-slate-600" /> Doanh thu ròng sau hoàn</div>
              <div className="text-2xl font-semibold text-slate-900 tabular-nums">{fmtUSD(s.netDeliveredUSD)}</div>
              <div className="text-xs text-slate-500">
                {s.deliveredOrdersCount || 0} đơn · Gross {fmtUSD(s.grossDeliveredUSD)}
                {(s.refundedDeductionUSD || 0) > 0 && ` · Trừ hoàn -${fmtUSD(s.refundedDeductionUSD)}`}
              </div>
            </div>
            <div className="card-glass p-4 space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-1.5"><Percent size={14} className="text-slate-600" /> Phí sàn (8%), KOL & Hoàn tiền</div>
              <div className="text-2xl font-semibold text-rose-700 tabular-nums">
                -{fmtUSD((s.platformFeeDeliveredUSD || 0) + (s.affiliateShareDeliveredUSD || 0) + (s.refundedDeductionUSD || 0))}
              </div>
              <div className="text-xs text-slate-500">
                Phí sàn {fmtUSD(s.platformFeeDeliveredUSD)} · KOL {fmtUSD(s.affiliateShareDeliveredUSD)} · Hoàn {fmtUSD(s.refundedDeductionUSD)} ({s.refundedOrdersCount || 0} đơn)
              </div>
            </div>
            <div className="card-glass p-4 space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-1.5"><Clock size={14} className="text-slate-600" /> Tạm giữ chờ giao (Escrow)</div>
              <div className="text-2xl font-semibold text-slate-900 tabular-nums">{fmtUSD(s.pendingEscrowNetUSD)}</div>
              <div className="text-xs text-slate-500">{s.escrowOrdersCount || 0} đơn đang xử lý/vận chuyển</div>
            </div>
          </div>

          {(s.deficitUSD || 0) > 0 && (
            <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
              <strong>Khoản cần bù trừ sau hoàn tiền: {fmtUSD(s.deficitUSD)}.</strong>{' '}
              Do phát sinh hoàn tiền sau khi xưởng đã rút số dư trước đó, hệ thống sẽ tự động khấu trừ khoản này vào doanh thu quyết toán tiếp theo.
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-12 items-start">
            {/* Payout Request Form */}
            <form onSubmit={handleRequestPayout} className="lg:col-span-5 card-glass p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-slate-900">Tạo yêu cầu rút tiền (Payout)</h2>
                {s.availableBalanceUSD >= 10 && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, amountUSD: String(s.availableBalanceUSD) }))}
                    className="font-bold text-amber-800 hover:underline"
                  >
                    Rút tối đa ({fmtUSD(s.availableBalanceUSD)})
                  </button>
                )}
              </div>
              <div>
                <label htmlFor="payout-amount" className="block font-bold text-slate-700 mb-1">Số tiền muốn rút (USD, tối thiểu $10) *</label>
                <input
                  id="payout-amount"
                  type="number"
                  step="0.01"
                  min="10"
                  max={Math.max(10, s.availableBalanceUSD || 0)}
                  required
                  value={form.amountUSD}
                  onChange={(e) => setForm({ ...form, amountUSD: e.target.value })}
                  placeholder="VD: 150.00"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="payout-bank" className="block font-medium text-slate-700 mb-1">Ngân hàng nhận *</label>
                  <input id="payout-bank" required value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="VD: Vietcombank" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                </div>
                <div>
                  <label htmlFor="payout-acc" className="block font-medium text-slate-700 mb-1">Số tài khoản *</label>
                  <input id="payout-acc" required value={form.accountNo} onChange={(e) => setForm({ ...form, accountNo: e.target.value })} placeholder="001100..." className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm" />
                </div>
              </div>
              <div>
                <label htmlFor="payout-holder" className="block font-medium text-slate-700 mb-1">Tên chủ tài khoản (không dấu) *</label>
                <input id="payout-holder" required value={form.accountHolder} onChange={(e) => setForm({ ...form, accountHolder: e.target.value })} placeholder={user?.name ? user.name.toUpperCase() : 'NGUYEN VAN A'} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm uppercase" />
              </div>
              <div>
                <label htmlFor="payout-note" className="block font-bold text-slate-700 mb-1">Ghi chú kỳ đối soát (tùy chọn)</label>
                <input id="payout-note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="VD: Đối soát đợt 2 tháng 12" className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm" />
              </div>
              <button
                type="submit"
                disabled={submitting || (s.availableBalanceUSD || 0) < 10}
                className="portal-primary w-full justify-center !py-2.5 disabled:opacity-50"
              >
                {submitting ? 'Đang gửi yêu cầu…' : 'Gửi yêu cầu rút tiền'}
              </button>
            </form>

            {/* Payout History */}
            <div className="lg:col-span-7 card-glass overflow-hidden">
              <div className="border-b border-slate-200 px-5 py-3 text-sm font-extrabold text-slate-900">
                Lịch sử yêu cầu rút tiền ({payouts.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <tr>
                      <th className="p-3">Ngày tạo</th>
                      <th className="p-3">Tài khoản nhận</th>
                      <th className="p-3 text-right">Số tiền</th>
                      <th className="p-3">Trạng thái</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {payouts.length === 0 ? (
                      <tr><td colSpan={4} className="p-6 text-center text-slate-500">Chưa có yêu cầu rút tiền nào.</td></tr>
                    ) : payouts.map((p) => {
                      const [label, cls] = payoutStatusMeta[p.status] || [p.status, 'bg-slate-100 text-slate-700'];
                      return (
                        <tr key={p._id}>
                          <td className="p-3 whitespace-nowrap">{new Date(p.createdAt).toLocaleDateString('vi-VN')}</td>
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{p.bankName} · <span className="font-mono">{p.accountNo}</span></div>
                            <div className="text-slate-500">{p.accountHolder}{p.note ? ` — ${p.note}` : ''}</div>
                          </td>
                          <td className="p-3 text-right font-extrabold text-emerald-700 tabular-nums">{fmtUSD(p.amountUSD)}</td>
                          <td className="p-3"><span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${cls}`}>{label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Settlement Ledger */}
          <div className="card-glass overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-3 text-sm font-extrabold text-slate-900">
              Bảng kê đối soát từng đơn hàng gần nhất ({ledger.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                    <tr>
                      <th className="p-3">Mã đơn</th>
                      <th className="p-3">Thị trường</th>
                      <th className="p-3 text-right">Doanh thu gộp</th>
                      <th className="p-3 text-right">Phí sàn (8%)</th>
                      <th className="p-3 text-right">Hoa hồng KOL</th>
                      <th className="p-3 text-right">Khấu trừ hoàn</th>
                      <th className="p-3 text-right">Thực nhận</th>
                      <th className="p-3">Hạch toán</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ledger.map((row) => (
                      <tr key={row.orderId} className="hover:bg-slate-50">
                        <td className="p-3 font-mono font-bold text-slate-900">{row.orderNumber}</td>
                        <td className="p-3">{row.destinationCountry}</td>
                        <td className="p-3 text-right tabular-nums">{fmtUSD(row.grossUSD)}</td>
                        <td className="p-3 text-right text-rose-700 tabular-nums">-{fmtUSD(row.platformFeeUSD)}</td>
                        <td className="p-3 text-right text-amber-700 tabular-nums">{row.affiliateShareUSD > 0 ? `-${fmtUSD(row.affiliateShareUSD)}` : '$0.00'}</td>
                        <td className="p-3 text-right text-rose-700 tabular-nums">{row.refundedDeductionUSD > 0 ? `-${fmtUSD(row.refundedDeductionUSD)}` : '$0.00'}</td>
                        <td className="p-3 text-right font-extrabold text-emerald-700 tabular-nums">{fmtUSD(row.netUSD)}</td>
                        <td className="p-3 space-x-1 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${row.settled ? 'bg-emerald-100 text-emerald-800' : 'bg-sky-100 text-sky-800'}`}>
                            {row.settled ? 'Đã quyết toán' : 'Tạm giữ (Escrow)'}
                          </span>
                          {row.refunded && (
                            <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${row.refundStatus === 'full' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>
                              {row.refundStatus === 'full' ? 'Đã hoàn tiền' : 'Hoàn một phần'}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
