import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, TicketPercent } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import TablePagination, { paginateList } from '../../components/TablePagination.jsx';

const emptyVoucher = {
  code: '',
  discountType: 'percent',
  discountValue: 10,
  minOrderUSD: 0,
  maxUses: 100,
  maxUsesPerUser: 1,
  expiresAt: ''
};

// Shop vouchers only discount this workshop's own items in a buyer's cart (enforced by the pricing engine).
export default function SellerShopVouchersPanel() {
  const showToast = useNotice();
  const { locale, t } = usePortalLang();
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState(emptyVoucher);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/api/pricing/vouchers/seller');
      setVouchers(data.vouchers || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    const value = Number(form.discountValue);
    if (form.discountType === 'percent' && (!Number.isFinite(value) || value <= 0 || value > 80)) {
      showToast(t('Giảm theo % phải trong khoảng 0–80%.', 'Percent discount must be between 0 and 80%.'), 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/pricing/vouchers/seller', {
        method: 'POST',
        body: {
          code: form.code.trim().toUpperCase(),
          discountType: form.discountType,
          discountValue: value,
          minOrderUSD: Number(form.minOrderUSD || 0),
          maxUses: Number(form.maxUses || 1),
          maxUsesPerUser: Number(form.maxUsesPerUser || 0),
          ...(form.expiresAt ? { expiresAt: new Date(`${form.expiresAt}T23:59:59`).toISOString() } : {})
        }
      });
      showToast(t('Đã tạo mã ưu đãi của xưởng.', 'Shop voucher created.'));
      setForm(emptyVoucher);
      setShowForm(false);
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (v) => {
    setBusyId(v._id);
    try {
      await apiRequest(`/api/pricing/vouchers/seller/${v._id}`, { method: 'PATCH', body: { isActive: !v.isActive } });
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBusyId('');
    }
  };

  const describe = (v) => (v.discountType === 'percent'
    ? `-${v.discountValue}%`
    : `-$${Number(v.discountValue).toFixed(2)}`);

  return (
    <section className="card-glass p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5">
            <TicketPercent size={16} className="text-[#944320]" /> {t('Mã ưu đãi của xưởng', 'Shop Vouchers')}
          </h2>
          <p className="mt-0.5 text-slate-500">
            {t('Chỉ giảm giá trên sản phẩm của xưởng bạn trong giỏ hàng; chi phí giảm giá do xưởng chịu.', 'Discounts apply only to your workshop\'s items in the cart; the discount is funded by your workshop.')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={load} aria-label={t('Tải lại', 'Reload')} className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50">
            <RefreshCw size={14} />
          </button>
          <button type="button" onClick={() => setShowForm((v) => !v)} className="portal-primary !py-1.5">
            <Plus size={14} /> {t('Tạo mã', 'New voucher')}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="grid gap-3 rounded-xl border border-amber-200 bg-amber-50/40 p-4 sm:grid-cols-4">
          <label className="space-y-1 font-semibold text-slate-700">
            <span>{t('Mã (A–Z, 0–9)', 'Code (A–Z, 0–9)')}</span>
            <input required pattern="[A-Za-z0-9_-]{3,32}" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="BATTRANG10" className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono" />
          </label>
          <label className="space-y-1 font-semibold text-slate-700">
            <span>{t('Loại giảm', 'Type')}</span>
            <select value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5">
              <option value="percent">{t('Theo %', 'Percent')}</option>
              <option value="fixed_usd">{t('Số tiền cố định (USD)', 'Fixed amount (USD)')}</option>
            </select>
          </label>
          <label className="space-y-1 font-semibold text-slate-700">
            <span>{form.discountType === 'percent' ? t('Giá trị (%)', 'Value (%)') : t('Giá trị (USD)', 'Value (USD)')}</span>
            <input required type="number" step="0.01" min="0.01" max={form.discountType === 'percent' ? 80 : 5000} value={form.discountValue} onChange={(e) => setForm({ ...form, discountValue: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
          </label>
          <label className="space-y-1 font-semibold text-slate-700">
            <span>{t('Đơn tối thiểu (USD, hàng của xưởng)', 'Min. spend on your items (USD)')}</span>
            <input type="number" step="0.01" min="0" value={form.minOrderUSD} onChange={(e) => setForm({ ...form, minOrderUSD: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
          </label>
          <label className="space-y-1 font-semibold text-slate-700">
            <span>{t('Tổng lượt dùng', 'Total uses')}</span>
            <input type="number" min="1" step="1" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
          </label>
          <label className="space-y-1 font-semibold text-slate-700">
            <span>{t('Lượt / khách (0 = không giới hạn)', 'Uses per buyer (0 = unlimited)')}</span>
            <input type="number" min="0" step="1" value={form.maxUsesPerUser} onChange={(e) => setForm({ ...form, maxUsesPerUser: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
          </label>
          <label className="space-y-1 font-semibold text-slate-700">
            <span>{t('Hết hạn (trống = 30 ngày)', 'Expires (blank = 30 days)')}</span>
            <input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5" />
          </label>
          <div className="flex items-end justify-end gap-2">
            <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold">{t('Hủy', 'Cancel')}</button>
            <button type="submit" disabled={saving} className="portal-primary !py-1.5">{saving ? t('Đang lưu…', 'Saving…') : t('Lưu mã', 'Save voucher')}</button>
          </div>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[620px] text-left">
          <thead className="border-b border-slate-200 text-slate-600">
            <tr>
              <th className="p-2">{t('Mã', 'Code')}</th>
              <th className="p-2">{t('Ưu đãi', 'Discount')}</th>
              <th className="p-2">{t('Đã dùng', 'Used')}</th>
              <th className="p-2">{t('Hết hạn', 'Expires')}</th>
              <th className="p-2">{t('Trạng thái', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={5} className="p-4 text-center text-slate-500">{t('Đang tải…', 'Loading…')}</td></tr>
            ) : vouchers.length === 0 ? (
              <tr><td colSpan={5} className="p-4 text-center text-slate-500">{t('Chưa có mã ưu đãi nào.', 'No shop vouchers yet.')}</td></tr>
            ) : paginateList(vouchers, page, 10).items.map((v) => {
              const expired = new Date(v.expiresAt) <= new Date();
              const exhausted = Number(v.usedCount || 0) >= Number(v.maxUses || 0);
              return (
                <tr key={v._id}>
                  <td className="p-2 font-mono font-semibold text-slate-900">{v.code}</td>
                  <td className="p-2">
                    <strong className="text-[#944320]">{describe(v)}</strong>
                    {Number(v.minOrderUSD) > 0 && <span className="text-slate-500"> · {t('từ', 'min')} ${Number(v.minOrderUSD).toFixed(2)}</span>}
                  </td>
                  <td className="p-2 tabular-nums">{v.usedCount || 0}/{v.maxUses}</td>
                  <td className="p-2">{new Date(v.expiresAt).toLocaleDateString(locale)}</td>
                  <td className="p-2">
                    {expired || exhausted ? (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">{expired ? t('Hết hạn', 'Expired') : t('Hết lượt', 'Used up')}</span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === v._id}
                        onClick={() => toggleActive(v)}
                        className={`rounded-full px-2.5 py-0.5 font-bold disabled:opacity-50 ${v.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}
                      >
                        {v.isActive ? t('Đang chạy · Tạm dừng', 'Active · Pause') : t('Đã tạm dừng · Bật lại', 'Paused · Resume')}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TablePagination page={page} pageSize={10} total={vouchers.length} setPage={setPage} loading={loading} unitVi="mã" unitEn="codes" />
    </section>
  );
}
