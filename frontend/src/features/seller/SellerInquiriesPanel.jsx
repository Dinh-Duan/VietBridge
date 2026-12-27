import React, { useCallback, useEffect, useState } from 'react';
import { MessageSquareQuote, RefreshCw, XCircle } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';

const statusMeta = {
  open: { label: 'Chờ báo giá', cls: 'bg-amber-100 text-amber-800' },
  quoted: { label: 'Đã báo giá', cls: 'bg-sky-100 text-sky-800' },
  accepted: { label: 'Đã chốt', cls: 'bg-emerald-100 text-emerald-800' },
  declined: { label: 'Đã từ chối', cls: 'bg-rose-100 text-rose-800' }
};

export default function SellerInquiriesPanel() {
  const showToast = useNotice();
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});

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
    const quotedUnitPriceUSD = Number(d.quotedUnitPriceUSD || inq.quotedUnitPriceUSD || inq.targetUnitPriceUSD || 25);
    const leadTimeDays = Number(d.leadTimeDays || inq.leadTimeDays || 10);
    try {
      await apiRequest(`/api/inquiries/${inq._id}/quote`, {
        method: 'PATCH',
        body: { quotedUnitPriceUSD, leadTimeDays, sellerNote: d.sellerNote ?? inq.sellerNote ?? '' }
      });
      showToast(`Đã gửi báo giá $${quotedUnitPriceUSD}/sp cho ${inq.buyerName}.`);
      load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const declineInquiry = async (inq) => {
    if (!window.confirm(`Từ chối yêu cầu báo giá sỉ của ${inq.buyerName} (${inq.requestedQty} sp)?`)) return;
    const d = drafts[inq._id] || {};
    try {
      await apiRequest(`/api/inquiries/${inq._id}/decline`, {
        method: 'PATCH',
        body: { sellerNote: (d.sellerNote || '').trim() || 'Xưởng chưa thể đáp ứng lô hàng này.' }
      });
      showToast(`Đã từ chối yêu cầu của ${inq.buyerName}.`);
      load();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="portal-content space-y-5">
      <header className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl flex items-center gap-2">
            <MessageSquareQuote className="text-amber-700" /> Yêu cầu báo giá sỉ (RFQ)
          </h1>
          <p className="text-xs text-slate-500 mt-1">Thương lượng giá lô nhỏ Micro-B2B trực tiếp với khách quốc tế.</p>
        </div>
        <button type="button" aria-label="Tải lại danh sách RFQ" onClick={load} className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50">
          <RefreshCw size={16} />
        </button>
      </header>

      <div className="space-y-3">
        {loading ? (
          <div className="card-glass p-6 text-sm text-slate-500">Đang tải RFQ…</div>
        ) : inquiries.length === 0 ? (
          <div className="card-glass p-8 text-center text-sm text-slate-500">Chưa có yêu cầu báo giá sỉ nào.</div>
        ) : (
          inquiries.map((inq) => {
            const d = drafts[inq._id] || {};
            const meta = statusMeta[inq.status] || { label: inq.status, cls: 'bg-slate-100 text-slate-700' };
            const previewPrice = Number(d.quotedUnitPriceUSD ?? inq.quotedUnitPriceUSD ?? inq.targetUnitPriceUSD ?? 0);
            const estimatedTotal = previewPrice > 0 ? previewPrice * Number(inq.requestedQty || 0) : 0;

            return (
              <article key={inq._id} className="card-glass p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">{inq.productName}</h2>
                    <div className="text-slate-500">{inq.buyerName} ({inq.buyerEmail}) · Thị trường: <strong>{inq.destinationCountry}</strong></div>
                  </div>
                  <span className={`px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap ${meta.cls}`}>
                    {meta.label}
                  </span>
                </div>
                <div className="flex flex-wrap gap-4 text-slate-700">
                  <span>Số lượng hỏi: <strong>{inq.requestedQty} sp</strong></span>
                  <span>Giá mục tiêu: <strong>{inq.targetUnitPriceUSD ? `$${inq.targetUnitPriceUSD}/sp` : 'Thương lượng'}</strong></span>
                  <span>Điều kiện: <strong>{inq.incoterms}</strong></span>
                  {estimatedTotal > 0 && (
                    <span className="text-brand-800">
                      Tổng giá trị dự kiến: <strong>${estimatedTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                    </span>
                  )}
                </div>
                {inq.notes && <p className="rounded-lg bg-slate-50 p-2.5 text-slate-600">Ghi chú khách: {inq.notes}</p>}

                {inq.status === 'quoted' && (
                  <p className="rounded-lg bg-sky-50 p-2.5 text-sky-900">
                    Đã báo giá: <strong>${inq.quotedUnitPriceUSD}/sp</strong> (tổng <strong>${(inq.quotedUnitPriceUSD * inq.requestedQty).toFixed(2)}</strong>) · Giao hàng: <strong>{inq.leadTimeDays} ngày</strong> {inq.sellerNote && `· ${inq.sellerNote}`}
                  </p>
                )}

                {inq.status === 'accepted' && (
                  <p className="rounded-lg bg-emerald-50 p-2.5 text-emerald-900">
                    Khách đã chốt giá: <strong>${inq.quotedUnitPriceUSD}/sp</strong> × {inq.requestedQty} sp = <strong>${(inq.quotedUnitPriceUSD * inq.requestedQty).toFixed(2)}</strong> · Tiến độ SX: <strong>{inq.leadTimeDays} ngày</strong>
                  </p>
                )}

                {['open', 'quoted'].includes(inq.status) && (
                  <div className="grid gap-3 sm:grid-cols-12 items-end pt-3 border-t border-slate-200">
                    <div className="sm:col-span-3">
                      <label htmlFor={`rfq-price-${inq._id}`} className="block font-bold text-slate-700 mb-1">Giá báo (USD/sp)</label>
                      <input
                        id={`rfq-price-${inq._id}`}
                        type="number"
                        step="0.5"
                        min="1"
                        placeholder="VD: 25"
                        value={d.quotedUnitPriceUSD ?? inq.quotedUnitPriceUSD ?? inq.targetUnitPriceUSD ?? ''}
                        onChange={(e) => setDraft(inq._id, { quotedUnitPriceUSD: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor={`rfq-days-${inq._id}`} className="block font-bold text-slate-700 mb-1">Thời gian SX (ngày)</label>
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
                      <label htmlFor={`rfq-note-${inq._id}`} className="block font-bold text-slate-700 mb-1">Ghi chú đóng gói / MOQ</label>
                      <input
                        id={`rfq-note-${inq._id}`}
                        placeholder="VD: Đóng thùng carton 5 lớp…"
                        value={d.sellerNote ?? inq.sellerNote ?? ''}
                        onChange={(e) => setDraft(inq._id, { sellerNote: e.target.value })}
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div className="sm:col-span-3 flex gap-1.5">
                      <button type="button" onClick={() => sendQuote(inq)} className="portal-primary flex-1 !py-1.5 justify-center whitespace-nowrap">
                        {inq.status === 'quoted' ? 'Cập nhật giá' : 'Gửi báo giá'}
                      </button>
                      <button
                        type="button"
                        onClick={() => declineInquiry(inq)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-2.5 py-1.5 font-bold text-rose-700 hover:bg-rose-50 whitespace-nowrap"
                        title="Từ chối RFQ"
                      >
                        <XCircle size={13} /> Từ chối
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
