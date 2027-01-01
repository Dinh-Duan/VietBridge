import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Link2, Plus } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import TablePagination, { paginateList } from '../../components/TablePagination.jsx';

export default function AffiliateManagerPanel() {
  const showToast = useNotice();
  const { t } = usePortalLang();
  const [data, setData] = useState({ partners: [], recentClicks: [], summary: {} });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [form, setForm] = useState({
    code: '',
    name: '',
    channel: 'instagram',
    country: 'US',
    commissionRate: 0.08
  });

  const loadAffiliates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest('/api/affiliates');
      setData(res);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAffiliates();
  }, [loadAffiliates]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/affiliates', {
        method: 'POST',
        body: { ...form, commissionRate: Number(form.commissionRate) }
      });
      showToast(t(`Đã tạo đối tác Affiliate ${form.code.toUpperCase()}`, `Created affiliate partner ${form.code.toUpperCase()}`));
      setForm({ code: '', name: '', channel: 'instagram', country: 'US', commissionRate: 0.08 });
      await loadAffiliates();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const togglePartner = async (p) => {
    try {
      await apiRequest(`/api/affiliates/${p._id}`, {
        method: 'PATCH',
        body: { isActive: !p.isActive }
      });
      await loadAffiliates();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const summary = data.summary || {};

  return (
    <div className="card-glass p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Link2 className="w-4 h-4 text-[#1d4d3a]" /> {t('Đối tác Affiliate / KOL & Chống click ảo', 'Affiliate / KOL Partners & Click Fraud Protection')}
        </h3>
        <div className="flex flex-wrap gap-3 text-xs font-semibold">
          <span>{t('Click hợp lệ:', 'Valid clicks:')} <strong>{summary.totalClicks || 0}</strong></span>
          <span className="text-amber-700 inline-flex items-center gap-1">
            <AlertTriangle size={13} /> {t('Click nghi ngờ:', 'Suspicious clicks:')} <strong>{summary.suspiciousClicks || 0}</strong>
          </span>
          <span>{t('Đơn chuyển đổi:', 'Conversions:')} <strong>{summary.conversions || 0}</strong></span>
          <span>{t('Hoa hồng:', 'Commission:')} <strong>${(summary.commissionUSD || 0).toFixed(2)}</strong></span>
        </div>
      </div>

      <form onSubmit={handleCreate} className="grid gap-2.5 sm:grid-cols-6 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200 items-end">
        <label className="space-y-1 font-semibold">
          <span>{t('Mã ref (?ref=)', 'Ref code (?ref=)')}</span>
          <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="KOL_VN_01" className="w-full border rounded-lg px-2.5 py-1.5 bg-white font-mono uppercase" />
        </label>
        <label className="sm:col-span-2 space-y-1 font-semibold">
          <span>{t('Tên KOL / Đối tác', 'KOL / Partner name')}</span>
          <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('Tên đối tác', 'Partner name')} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
        </label>
        <label className="space-y-1 font-semibold">
          <span>{t('Kênh', 'Channel')}</span>
          <select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white">
            <option value="youtube">YouTube</option>
            <option value="instagram">Instagram</option>
            <option value="tiktok">TikTok</option>
            <option value="pinterest">Pinterest</option>
            <option value="blog">Blog / SEO</option>
          </select>
        </label>
        <label className="space-y-1 font-semibold">
          <span>{t('Hoa hồng (0.08 = 8%)', 'Commission (0.08 = 8%)')}</span>
          <input type="number" step="0.01" min="0.01" max="0.5" value={form.commissionRate} onChange={(e) => setForm({ ...form, commissionRate: e.target.value })} className="w-full border rounded-lg px-2.5 py-1.5 bg-white" />
        </label>
        <button type="submit" className="portal-primary !py-2 !px-3 text-xs justify-center">
          <Plus size={14} /> {t('Thêm KOL', 'Add KOL')}
        </button>
      </form>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[740px] text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
            <tr>
              <th className="p-2.5">{t('Mã ref', 'Ref code')}</th>
              <th className="p-2.5">{t('Đối tác', 'Partner')}</th>
              <th className="p-2.5">{t('Kênh / Thị trường', 'Channel / Market')}</th>
              <th className="p-2.5">{t('Click hợp lệ', 'Valid clicks')}</th>
              <th className="p-2.5">{t('Click ảo', 'Fraud clicks')}</th>
              <th className="p-2.5">{t('Đơn / Doanh thu', 'Orders / Revenue')}</th>
              <th className="p-2.5">{t('Hoa hồng', 'Commission')}</th>
              <th className="p-2.5">{t('Trạng thái', 'Status')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={8} className="p-4 text-center text-slate-500">{t('Đang tải đối tác Affiliate…', 'Loading affiliate partners…')}</td></tr>
            ) : data.partners.length === 0 ? (
              <tr><td colSpan={8} className="p-4 text-center text-slate-500">{t('Chưa có đối tác Affiliate nào.', 'No affiliate partners yet.')}</td></tr>
            ) : paginateList(data.partners, page, 10).items.map((p) => (
              <tr key={p._id} className="hover:bg-slate-50">
                <td className="p-2.5 font-mono font-bold text-slate-900">{p.code}</td>
                <td className="p-2.5 font-semibold">{p.name}</td>
                <td className="p-2.5">{p.channel} · {p.country}</td>
                <td className="p-2.5 font-bold text-emerald-700">{p.totalClicks}</td>
                <td className="p-2.5 font-bold text-rose-700">{p.suspiciousClicks}</td>
                <td className="p-2.5 tabular-nums">{p.conversions} {t('đơn', 'orders')} · ${Number(p.revenueUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td className="p-2.5 tabular-nums">{(p.commissionRate * 100).toFixed(0)}% (${Number(p.commissionUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})</td>
                <td className="p-2.5">
                  <button
                    type="button"
                    onClick={() => togglePartner(p)}
                    className={`px-2.5 py-0.5 rounded-full font-bold ${p.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}
                  >
                    {p.isActive ? t('Hoạt động', 'Active') : t('Tạm dừng', 'Paused')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <TablePagination page={page} pageSize={10} total={data.partners.length} setPage={setPage} loading={loading} unitVi="đối tác" unitEn="partners" />
    </div>
  );
}
