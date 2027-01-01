import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Tag } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import TablePagination, { paginateList } from '../../components/TablePagination.jsx';

export default function VoucherManagerPanel() {
  const showToast = useNotice();
  const { locale, t } = usePortalLang();
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({
    code: '',
    descriptionVi: '',
    descriptionEn: '',
    discountType: 'percent',
    discountValue: 10,
    minOrderUSD: 60,
    applicableCountries: '',
    maxUses: 1000,
    maxUsesPerUser: 0,
    expiresAt: ''
  });

  const loadVouchers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/api/pricing/vouchers/all');
      setVouchers(data.vouchers || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadVouchers();
  }, [loadVouchers]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const countries = form.applicableCountries
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      await apiRequest('/api/pricing/vouchers', {
        method: 'POST',
        body: {
          code: form.code,
          description: {
            vi: form.descriptionVi || form.code,
            en: form.descriptionEn || form.descriptionVi || form.code
          },
          discountType: form.discountType,
          discountValue: form.discountType === 'free_shipping' ? 0 : Number(form.discountValue),
          minOrderUSD: Number(form.minOrderUSD),
          maxUses: Number(form.maxUses || 1000),
          maxUsesPerUser: Number(form.maxUsesPerUser || 0),
          applicableCountries: countries,
          expiresAt: form.expiresAt || undefined
        }
      });
      showToast(t(`Đã tạo mã ưu đãi ${form.code.toUpperCase()}`, `Created voucher ${form.code.toUpperCase()}`));
      setForm({
        code: '',
        descriptionVi: '',
        descriptionEn: '',
        discountType: 'percent',
        discountValue: 10,
        minOrderUSD: 60,
        applicableCountries: '',
        maxUses: 1000,
        maxUsesPerUser: 0,
        expiresAt: ''
      });
      await loadVouchers();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const toggleActive = async (v) => {
    try {
      await apiRequest(`/api/pricing/vouchers/${v._id}`, {
        method: 'PATCH',
        body: { isActive: !v.isActive }
      });
      showToast(
        t(
          `Đã ${v.isActive ? 'tắt' : 'bật'} mã ${v.code}`,
          `${v.isActive ? 'Disabled' : 'Enabled'} voucher ${v.code}`
        )
      );
      await loadVouchers();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="card-glass p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Tag className="w-4 h-4 text-[#1d4d3a]" /> {t('Quản lý mã ưu đãi (Voucher theo quốc gia)', 'Voucher Management (By Country)')}
        </h3>
        <span className="text-xs text-slate-500">{t(`${vouchers.length} mã`, `${vouchers.length} codes`)}</span>
      </div>

      <form onSubmit={handleCreate} className="grid gap-2.5 sm:grid-cols-6 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200 items-end">
        <label className="space-y-1 font-semibold">
          <span>{t('Mã voucher', 'Voucher code')}</span>
          <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder={t('VD: EU15', 'e.g. EU15')} className="w-full border rounded-lg px-2.5 py-1.5 bg-white font-mono uppercase" />
        </label>
        <label className="space-y-1 font-semibold">
          <span>{t('Mô tả ngắn', 'Short description')}</span>
          <input value={form.descriptionVi} onChange={(e) => setForm({ ...form, descriptionVi: e.target.value })} placeholder={t('Giảm 15% đơn EU', '15% off EU orders')} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
        </label>
        <label className="space-y-1 font-semibold">
          <span>{t('Loại ưu đãi', 'Discount type')}</span>
          <select
            value={form.discountType}
            onChange={(e) => {
              const nextType = e.target.value;
              setForm({
                ...form,
                discountType: nextType,
                discountValue: nextType === 'free_shipping' ? 0 : nextType === 'percent' ? Math.min(100, Math.max(1, Number(form.discountValue) || 10)) : Math.max(1, Number(form.discountValue) || 10)
              });
            }}
            className="w-full border rounded-lg px-2.5 py-1.5 bg-white"
          >
            <option value="percent">{t('Giảm %', 'Percentage off')}</option>
            <option value="fixed_usd">{t('Giảm USD', 'Fixed USD off')}</option>
            <option value="free_shipping">{t('Miễn phí ship', 'Free shipping')}</option>
          </select>
        </label>
        <label className="space-y-1 font-semibold">
          <span>{t('Giá trị (% / USD)', 'Value (% / USD)')}</span>
          <input
            type="number"
            min={form.discountType === 'free_shipping' ? 0 : 1}
            max={form.discountType === 'percent' ? 100 : undefined}
            step="1"
            disabled={form.discountType === 'free_shipping'}
            value={form.discountType === 'free_shipping' ? 0 : form.discountValue}
            onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
            className="w-full border rounded-lg px-2.5 py-1.5 bg-white disabled:bg-slate-100"
          />
        </label>
        <label className="space-y-1 font-semibold">
          <span>{t('Đơn tối thiểu ($)', 'Min order ($)')}</span>
          <input type="number" min="0" step="1" value={form.minOrderUSD} onChange={(e) => setForm({ ...form, minOrderUSD: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
        </label>
        <button type="submit" className="portal-primary !py-2 !px-3 text-xs justify-center">
          <Plus size={14} /> {t('Tạo mã', 'Create code')}
        </button>
        <label className="sm:col-span-2 space-y-1 font-semibold">
          <span>{t('Quốc gia áp dụng (trống = toàn cầu)', 'Markets (blank = global)')}</span>
          <input value={form.applicableCountries} onChange={(e) => setForm({ ...form, applicableCountries: e.target.value })} placeholder="US,DE,JP" className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
        </label>
        <label className="space-y-1 font-semibold">
          <span>{t('Tổng lượt dùng', 'Max uses')}</span>
          <input type="number" min="1" step="1" value={form.maxUses} onChange={(e) => setForm({ ...form, maxUses: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
        </label>
        <label className="space-y-1 font-semibold">
          <span>{t('Lượt/khách (0=∞)', 'Per user (0=∞)')}</span>
          <input type="number" min="0" step="1" value={form.maxUsesPerUser} onChange={(e) => setForm({ ...form, maxUsesPerUser: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
        </label>
        <label className="sm:col-span-2 space-y-1 font-semibold">
          <span>{t('Ngày hết hạn', 'Expiry date')}</span>
          <input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
        </label>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
            <tr>
              <th className="p-2.5">{t('Mã', 'Code')}</th>
              <th className="p-2.5">{t('Loại / Giá trị', 'Type / Value')}</th>
              <th className="p-2.5">{t('Tối thiểu', 'Min order')}</th>
              <th className="p-2.5">{t('Thị trường', 'Markets')}</th>
              <th className="p-2.5">{t('Đã dùng', 'Used')}</th>
              <th className="p-2.5">{t('Hết hạn', 'Expires')}</th>
              <th className="p-2.5">{t('Trạng thái', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={7} className="p-4 text-center text-slate-500">{t('Đang tải danh sách voucher…', 'Loading vouchers…')}</td></tr>
            ) : vouchers.length === 0 ? (
              <tr><td colSpan={7} className="p-4 text-center text-slate-500">{t('Chưa có mã ưu đãi nào.', 'No vouchers yet.')}</td></tr>
            ) : paginateList(vouchers, page, 10).items.map((v) => (
              <tr key={v._id} className="hover:bg-slate-50">
                <td className="p-2.5 font-mono font-bold text-slate-900">{v.code}</td>
                <td className="p-2.5">
                  {v.discountType === 'percent' ? `${v.discountValue}%` : v.discountType === 'fixed_usd' ? `$${v.discountValue}` : t('Miễn phí ship', 'Free shipping')}
                </td>
                <td className="p-2.5">${v.minOrderUSD}</td>
                <td className="p-2.5">{v.applicableCountries?.length ? v.applicableCountries.join(', ') : t('Toàn cầu', 'Global')}</td>
                <td className="p-2.5">{v.usedCount} / {v.maxUses}</td>
                <td className="p-2.5">{new Date(v.expiresAt).toLocaleDateString(locale)}</td>
                <td className="p-2.5">
                  <button
                    type="button"
                    onClick={() => toggleActive(v)}
                    className={`px-2.5 py-0.5 rounded-full font-bold ${v.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}
                  >
                    {v.isActive ? t('Đang bật', 'Active') : t('Đã tắt', 'Inactive')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TablePagination page={page} pageSize={10} total={vouchers.length} setPage={setPage} loading={loading} unitVi="mã" unitEn="codes" />
    </div>
  );
}
