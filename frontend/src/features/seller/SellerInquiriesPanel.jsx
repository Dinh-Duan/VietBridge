import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquareQuote, RefreshCw, XCircle } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { useDialog } from '../../context/DialogContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import TablePagination, { paginateList } from '../../components/TablePagination.jsx';

const statusMeta = {
  open: { vi: 'Chờ báo giá', en: 'Pending quote', cls: 'bg-amber-100 text-amber-800' },
  quoted: { vi: 'Đã báo giá', en: 'Quoted', cls: 'bg-sky-100 text-sky-800' },
  expired: {vi:'Hết hạn',en:'Expired',cls:'bg-stone-100 text-stone-700'},
  converted: { vi:'Đã đặt hàng', en:'Ordered', cls:'bg-emerald-100 text-emerald-800' },
  accepted: { vi: 'Đã chốt', en: 'Accepted', cls: 'bg-emerald-100 text-emerald-800' },
  declined: { vi: 'Đã từ chối', en: 'Declined', cls: 'bg-rose-100 text-rose-800' }
};

export default function SellerInquiriesPanel() {
  const showToast = useNotice();
  const { confirm } = useDialog();
  const { lang, t } = usePortalLang();
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiRequest('/api/inquiries/seller');
      setInquiries(data.inquiries || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => { load(); }, [load]);

  const setDraft = (id, patch) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), ...patch } }));
  };

  const sendQuote = async (inq) => {
    const d = drafts[inq._id] || {};
    const rawPrice = d.quotedUnitPriceUSD !== undefined
      ? d.quotedUnitPriceUSD
      : (inq.quotedUnitPriceUSD ?? inq.targetUnitPriceUSD ?? '');
    const quotedUnitPriceUSD = Number(rawPrice);
    if (rawPrice === '' || !Number.isFinite(quotedUnitPriceUSD) || quotedUnitPriceUSD < 0.01) {
      showToast(t('Vui lòng nhập đơn giá báo sỉ hợp lệ (> $0).', 'Please enter a valid positive unit price (> $0).'), 'error');
      return;
    }
    const rawDays = d.leadTimeDays !== undefined ? d.leadTimeDays : (inq.leadTimeDays ?? 10);
    const leadTimeDays = Number(rawDays);
    if (!Number.isInteger(leadTimeDays) || leadTimeDays < 1 || leadTimeDays > 180) {
      showToast(t('Thời gian sản xuất phải từ 1 đến 180 ngày.', 'Lead time must be between 1 and 180 days.'), 'error');
      return;
    }
    try {
      await apiRequest(`/api/inquiries/${inq._id}/quote`, {
        method: 'PATCH',
        body: { quotedUnitPriceUSD: Number(quotedUnitPriceUSD.toFixed(2)), leadTimeDays, sellerNote: d.sellerNote ?? inq.sellerNote ?? '' }
      });
      showToast(
        t(
          `Đã gửi báo giá $${quotedUnitPriceUSD.toFixed(2)}/sp cho ${inq.buyerName}.`,
          `Sent quote of $${quotedUnitPriceUSD.toFixed(2)}/unit to ${inq.buyerName}.`
        )
      );
      load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const declineInquiry = async (inq) => {
    const ok = await confirm({
      tone: 'danger',
      badge: `${inq.requestedQty} ${t('sp', 'units')}`,
      title: t('Từ chối yêu cầu báo giá sỉ?', 'Decline wholesale quote request?'),
      message: t(
        `Bạn có chắc muốn từ chối yêu cầu báo giá sỉ của ${inq.buyerName} (${inq.requestedQty} sản phẩm)?`,
        `Are you sure you want to decline the wholesale quote request from ${inq.buyerName} (${inq.requestedQty} units)?`
      ),
      confirmLabel: t('Từ chối yêu cầu', 'Decline request'),
      cancelLabel: t('Hủy', 'Cancel')
    });
    if (!ok) return;
    const d = drafts[inq._id] || {};
    try {
      await apiRequest(`/api/inquiries/${inq._id}/decline`, {
        method: 'PATCH',
        body: {
          sellerNote:
            (d.sellerNote || '').trim() ||
            t('Xưởng chưa thể đáp ứng lô hàng này.', 'Workshop cannot fulfill this order batch at this time.')
        }
      });
      showToast(t(`Đã từ chối yêu cầu của ${inq.buyerName}.`, `Declined inquiry from ${inq.buyerName}.`));
      load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="portal-content space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl flex items-center gap-2">
            <MessageSquareQuote className="text-amber-700" /> {t('Yêu cầu báo giá sỉ', 'Wholesale Quote Requests')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t('Thương lượng giá đặt sỉ theo lô trực tiếp với khách quốc tế.', 'Negotiate wholesale batch pricing directly with international buyers.')}
          </p>
        </div>
        <button type="button" aria-label={t('Tải lại danh sách báo giá sỉ', 'Reload quote requests')} onClick={load} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
          <RefreshCw size={16} />
        </button>
      </header>

      <div className="space-y-3">
        {loading ? (
          <div className="card-glass p-6 text-sm text-slate-500">{t('Đang tải yêu cầu báo giá sỉ…', 'Loading wholesale quote requests…')}</div>
        ) : inquiries.length === 0 ? (
          <div className="card-glass p-8 text-center text-sm text-slate-500">{t('Chưa có yêu cầu báo giá sỉ nào.', 'No wholesale quote requests yet.')}</div>
        ) : (
          paginateList(inquiries, page, 10).items.map((inq) => {
            const d = drafts[inq._id] || {};
            const meta = statusMeta[inq.status];
            const statusLabel = meta ? meta[lang] : inq.status;
            const statusCls = meta ? meta.cls : 'bg-slate-100 text-slate-700';
            const previewPrice = Number(d.quotedUnitPriceUSD ?? inq.quotedUnitPriceUSD ?? inq.targetUnitPriceUSD ?? 0);
            const estimatedTotal = previewPrice > 0 ? previewPrice * Number(inq.requestedQty || 0) : 0;

            return (
              <article key={inq._id} className="card-glass p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">{inq.productName}</h2>
                    <div className="text-slate-500">
                      {inq.buyerName} ({inq.buyerEmail}) · {t('Thị trường', 'Market')}: <strong>{inq.destinationCountry}</strong>
                    </div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap ${statusCls}`}>
                    {statusLabel}
                  </span>
                </div>
                <div className="flex flex-wrap gap-4 text-slate-700">
                  <span>{t('Số lượng hỏi', 'Requested qty')}: <strong>{inq.requestedQty} {t('sp', 'units')}</strong></span>
                  <span>
                    {t('Giá mục tiêu', 'Target price')}:{' '}
                    <strong>{inq.targetUnitPriceUSD ? `$${inq.targetUnitPriceUSD}/${t('sp', 'unit')}` : t('Thương lượng', 'Negotiable')}</strong>
                  </span>
                  <span>{t('Điều kiện', 'Incoterms')}: <strong>{inq.incoterms}</strong></span>
                  {estimatedTotal > 0 && (
                    <span className="text-brand-800">
                      {t('Tổng giá trị dự kiến', 'Estimated total')}:{' '}
                      <strong>${estimatedTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                    </span>
                  )}
                </div>
                {inq.notes && <p className="rounded-lg bg-slate-50 p-2.5 text-slate-600">{t('Ghi chú khách', 'Buyer note')}: {inq.notes}</p>}

                {inq.expiresAt && <p className="text-xs">{t('Hết hạn','Expires')} · {new Date(inq.expiresAt).toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-US')}</p>}
                {inq.status === 'quoted' && (
                  <p className="rounded-lg bg-sky-50 p-2.5 text-sky-900">
                    {t('Đã báo giá', 'Quoted')}: <strong>${inq.quotedUnitPriceUSD}/{t('sp', 'unit')}</strong> ({t('tổng', 'total')}{' '}
                    <strong>${(inq.quotedUnitPriceUSD * inq.requestedQty).toFixed(2)}</strong>) · {t('Giao hàng', 'Lead time')}:{' '}
                    <strong>{inq.leadTimeDays} {t('ngày', 'days')}</strong> {inq.sellerNote && `· ${inq.sellerNote}`}
                  </p>
                )}

                {inq.status === 'accepted' && (
                  <p className="rounded-lg bg-emerald-50 p-2.5 text-emerald-900">
                    {t('Khách đã chốt giá', 'Buyer accepted quote')}: <strong>${inq.quotedUnitPriceUSD}/{t('sp', 'unit')}</strong> × {inq.requestedQty} {t('sp', 'units')} ={' '}
                    <strong>${(inq.quotedUnitPriceUSD * inq.requestedQty).toFixed(2)}</strong> · {t('Tiến độ SX', 'Lead time')}:{' '}
                    <strong>{inq.leadTimeDays} {t('ngày', 'days')}</strong>
                  </p>
                )}

                {['open', 'quoted'].includes(inq.status) && (
                  <div className="grid gap-3 sm:grid-cols-12 items-end pt-3 border-t border-slate-200">
                    <div className="sm:col-span-3">
                      <label htmlFor={`rfq-price-${inq._id}`} className="block font-bold text-slate-700 mb-1">{t('Giá báo (USD/sp)', 'Quoted Price (USD/unit)')}</label>
                      <input
                        id={`rfq-price-${inq._id}`}
                        type="number"
                        step="0.5"
                        min="1"
                        placeholder={t('VD: 25', 'e.g., 25')}
                        value={d.quotedUnitPriceUSD ?? inq.quotedUnitPriceUSD ?? inq.targetUnitPriceUSD ?? ''}
                        onChange={(e) => setDraft(inq._id, { quotedUnitPriceUSD: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor={`rfq-days-${inq._id}`} className="block font-bold text-slate-700 mb-1">{t('Thời gian SX (ngày)', 'Lead Time (days)')}</label>
                      <input
                        id={`rfq-days-${inq._id}`}
                        type="number"
                        min="1"
                        value={d.leadTimeDays ?? inq.leadTimeDays ?? 10}
                        onChange={(e) => setDraft(inq._id, { leadTimeDays: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label htmlFor={`rfq-note-${inq._id}`} className="block font-bold text-slate-700 mb-1">{t('Ghi chú đóng gói / Số lượng đặt tối thiểu', 'Packaging / Minimum order qty note')}</label>
                      <input
                        id={`rfq-note-${inq._id}`}
                        placeholder={t('VD: Đóng thùng carton 5 lớp…', 'e.g., 5-ply export carton packaging…')}
                        value={d.sellerNote ?? inq.sellerNote ?? ''}
                        onChange={(e) => setDraft(inq._id, { sellerNote: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => sendQuote(inq)} className="portal-primary flex-1 !py-1.5 justify-center whitespace-nowrap">
                        {inq.status === 'quoted' ? t('Cập nhật giá', 'Update Quote') : t('Gửi báo giá', 'Send Quote')}
                      </button>
                      <button
                        type="button"
                        onClick={() => declineInquiry(inq)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 font-bold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                        title={t('Từ chối yêu cầu báo giá sỉ', 'Decline quote request')}
                      >
                        <XCircle size={13} /> {t('Từ chối', 'Decline')}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
      <TablePagination page={page} pageSize={10} total={inquiries.length} setPage={setPage} loading={loading} unitVi="báo giá" unitEn="quotes" />
    </div>
  );
}
