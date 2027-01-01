import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, RotateCcw, ShieldAlert, X } from 'lucide-react';
import { apiRequest, uploadImages } from '../../utils/api.js';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import OrderQueuePagination from '../ops/OrderQueuePagination.jsx';
import ImageLightbox from '../storefront/components/ImageLightbox.jsx';

const REASON_LABELS = {
  shipment_issue: { vi: 'Sự cố vận chuyển', en: 'Shipping issue' },
  damaged_in_transit: { vi: 'Hư hỏng khi vận chuyển', en: 'Damaged in transit' },
  wrong_item: { vi: 'Giao sai sản phẩm', en: 'Wrong item delivered' },
  not_as_described: { vi: 'Không đúng mô tả', en: 'Not as described' },
  missing_parts: { vi: 'Thiếu phụ kiện/món', en: 'Missing parts or items' },
  customs_issue: { vi: 'Vấn đề hải quan', en: 'Customs issue' }
};

const STATUS_META = {
  pending: { vi: 'Chờ duyệt', en: 'Pending review', cls: 'bg-amber-100 text-amber-800' },
  approved: { vi: 'Đã duyệt', en: 'Approved', cls: 'bg-sky-100 text-sky-800' },
  refunded: { vi: 'Đã hoàn tiền', en: 'Refunded', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { vi: 'Từ chối', en: 'Rejected', cls: 'bg-rose-100 text-rose-800' }
};

const FAULT_LABELS = {
  unassigned: { vi: 'Chưa xác định lỗi', en: 'Pending attribution' },
  seller: { vi: 'Lỗi xưởng / đóng gói', en: 'Workshop fault' },
  carrier: { vi: 'Lỗi hãng vận chuyển', en: 'Carrier fault' },
  platform: { vi: 'Sàn hỗ trợ', en: 'Platform absorbed' },
  customs: { vi: 'Sự cố hải quan', en: 'Customs issue' }
};

export default function SellerReturnsPanel() {
  const showToast = useNotice();
  const { lang, locale, t } = usePortalLang();
  const [claims, setClaims] = useState([]);
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState({});
  const [uploadingId, setUploadingId] = useState('');
  const [submittingId, setSubmittingId] = useState('');
  const [lightbox, setLightbox] = useState(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const d = await apiRequest(`/api/returns/seller?status=${filter}&page=${page}&limit=15`);
      if (id !== latest.current) return;
      setClaims(d.returns || []);
      setPagination(d.pagination || null);
      if (d.pagination?.page) setPage(d.pagination.page);
    } catch (err) {
      if (id === latest.current) {
        setClaims([]);
        showToast(err.message, 'error');
      }
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [filter, page, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const setDraft = (claimId, patch) => {
    setDrafts((prev) => ({
      ...prev,
      [claimId]: { decision: 'dispute', comment: '', evidenceImages: [], ...(prev[claimId] || {}), ...patch }
    }));
  };

  const handleUploadEvidence = async (claimId, e) => {
    const files = e.target.files;
    if (!files?.length) return;
    const current = drafts[claimId]?.evidenceImages || [];
    const remaining = Math.max(0, 4 - current.length);
    if (!remaining) {
      showToast(t('Tối đa 4 ảnh bằng chứng.', 'Maximum 4 evidence photos.'), 'error');
      return;
    }
    setUploadingId(claimId);
    try {
      const urls = await uploadImages(Array.from(files).slice(0, remaining));
      setDraft(claimId, { evidenceImages: [...current, ...urls].slice(0, 4) });
      showToast(t(`Đã tải ${urls.length} ảnh bằng chứng.`, `Uploaded ${urls.length} evidence photo(s).`));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingId('');
      e.target.value = '';
    }
  };

  const submitResponse = async (claim) => {
    const d = drafts[claim._id] || {
      decision: claim.sellerResponse?.decision || 'dispute',
      comment: claim.sellerResponse?.comment || '',
      evidenceImages: claim.sellerResponse?.evidenceImages || []
    };
    const comment = String(d.comment || '').trim();
    if (comment.length < 5) {
      showToast(t('Vui lòng nhập nội dung phản hồi tối thiểu 5 ký tự.', 'Please enter at least 5 characters for your response.'), 'error');
      return;
    }
    setSubmittingId(claim._id);
    try {
      await apiRequest(`/api/returns/${claim._id}/seller-response`, {
        method: 'POST',
        body: {
          decision: d.decision,
          comment,
          evidenceImages: d.evidenceImages || []
        }
      });
      showToast(t('Đã gửi phản hồi khiếu nại tới bộ phận vận hành.', 'Response submitted to Operations.'));
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[claim._id];
        return next;
      });
      await load();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmittingId('');
    }
  };

  return (
    <div className="portal-content space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl flex items-center gap-2">
            <RotateCcw className="text-[#944320]" /> {t('Khiếu nại & Đổi trả', 'Returns & Disputes')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t(
              'Xem yêu cầu đổi trả liên quan đến sản phẩm của xưởng, kiểm tra ảnh bằng chứng và gửi phản hồi trước khi vận hành quyết toán.',
              'Review buyer claims involving your workshop items, inspect evidence photos, and submit your response before refunds settle.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label={t('Lọc trạng thái khiếu nại', 'Filter claim status')}
            value={filter}
            onChange={(e) => { setPage(1); setFilter(e.target.value); }}
            className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium bg-white"
          >
            <option value="all">{t('Tất cả', 'All')}</option>
            <option value="pending">{t('Chờ duyệt', 'Pending review')}</option>
            <option value="approved">{t('Đã duyệt', 'Approved')}</option>
            <option value="refunded">{t('Đã hoàn tiền', 'Refunded')}</option>
            <option value="rejected">{t('Từ chối', 'Rejected')}</option>
          </select>
          <button type="button" onClick={load} aria-label={t('Tải lại', 'Reload')} className="p-2 rounded-lg bg-white border border-slate-200 hover:bg-slate-50">
            <RefreshCw size={15} />
          </button>
        </div>
      </header>

      <div className="space-y-3">
        {loading ? (
          <div className="card-glass p-6 text-sm text-slate-500">{t('Đang tải danh sách khiếu nại…', 'Loading return claims…')}</div>
        ) : claims.length === 0 ? (
          <div className="card-glass p-8 text-center text-sm text-slate-500">{t('Chưa có khiếu nại hoặc yêu cầu đổi trả nào.', 'No return claims or disputes found.')}</div>
        ) : (
          claims.map((c) => {
            const sm = STATUS_META[c.status] || { vi: c.status, en: c.status, cls: 'bg-slate-100 text-slate-700' };
            const reasonText = REASON_LABELS[c.reason]?.[lang] || c.reason;
            const faultText = FAULT_LABELS[c.faultParty]?.[lang] || c.faultParty;
            const canRespond = ['pending', 'approved'].includes(c.status);
            const draft = drafts[c._id] || {
              decision: c.sellerResponse?.decision || 'dispute',
              comment: c.sellerResponse?.comment || '',
              evidenceImages: c.sellerResponse?.evidenceImages || []
            };
            const isBusy = submittingId === c._id;
            const itemsToShow = c.claimedItems?.length > 0 ? c.claimedItems : c.sellerItems || [];

            return (
              <article key={c._id} className="card-glass p-5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-slate-900">{c.orderNumber}</span>
                    <span className="text-slate-600">· {reasonText}</span>
                    <span className="text-slate-500">· {c.buyerName} ({c.destinationCountry})</span>
                    {c.isMultiSellerClaim && (
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">
                        {t('Đơn nhiều xưởng', 'Multi-workshop order')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {c.faultParty && c.faultParty !== 'unassigned' && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">{faultText}</span>
                    )}
                    <span className={`px-2.5 py-0.5 rounded-full font-semibold ${sm.cls}`}>{sm[lang]}</span>
                  </div>
                </div>

                <p className="text-sm text-slate-700">{c.description}</p>

                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2.5 py-0.5 font-semibold ${c.resolutionType === 'exchange' ? 'bg-indigo-50 text-indigo-700' : 'bg-slate-100 text-slate-700'}`}>
                    {c.resolutionType === 'exchange' ? t('Khách yêu cầu đổi hàng mới', 'Buyer requested an exchange') : t('Khách yêu cầu hoàn tiền', 'Buyer requested a refund')}
                  </span>
                  {c.returnTrackingNumber && (
                    <span className="text-slate-600">{t('Mã vận đơn hàng hoàn về', 'Return parcel tracking')}: <strong className="font-mono">{c.returnTrackingNumber}</strong></span>
                  )}
                </div>

                {itemsToShow.length > 0 && (
                  <div className="rounded-lg bg-slate-50 p-3 space-y-1">
                    <div className="font-semibold text-slate-700">
                      {c.claimedItems?.length > 0
                        ? t('Sản phẩm của xưởng bị khiếu nại:', 'Claimed items from your workshop:')
                        : t('Sản phẩm của xưởng trong đơn:', 'Your workshop items in this order:')}
                    </div>
                    {itemsToShow.map((it, idx) => (
                      <div key={idx} className="flex justify-between gap-2 text-slate-600">
                        <span>{lang === 'vi' ? it.nameVi : it.nameEn} × {it.qty}</span>
                        <span className="font-mono tabular-nums">${Number(it.requestedAmountUSD ?? it.lineTotalUSD ?? 0).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {c.evidenceImages?.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="font-semibold text-slate-700">{t('Ảnh bằng chứng từ người mua:', 'Buyer evidence photos:')}</div>
                    <div className="flex flex-wrap gap-2">
                      {c.evidenceImages.map((url, idx) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setLightbox({ images: c.evidenceImages, initialIndex: idx, alt: c.orderNumber })}
                          className="h-16 w-16 overflow-hidden rounded-lg border border-slate-200 hover:border-[#944320]"
                        >
                          <img src={url} alt="" className="h-full w-full object-cover" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-4 font-semibold text-slate-900 tabular-nums">
                  <span>{t('Khách đề nghị hoàn', 'Requested refund')}: ${Number(c.requestedRefundUSD || 0).toFixed(2)}</span>
                  {c.status === 'refunded' && (
                    <span className="text-emerald-700">
                      {t('Thực hoàn', 'Refunded')}: ${Number(c.refundedAmountUSD ?? c.requestedRefundUSD ?? 0).toFixed(2)}
                    </span>
                  )}
                  <span className="text-slate-500 font-normal">{new Date(c.createdAt).toLocaleString(locale)}</span>
                </div>

                {c.resolutionNote && (
                  <p className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-slate-700">
                    {t(`Quyết định vận hành (${c.resolvedByName || 'Ops'})`, `Operations decision (${c.resolvedByName || 'Ops'})`)}: {c.resolutionNote}
                  </p>
                )}

                {c.sellerResponse && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 space-y-2 text-amber-950">
                    <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                      <span className="inline-flex items-center gap-1">
                        <ShieldAlert size={13} />
                        {c.sellerResponse.decision === 'agree'
                          ? t('Phản hồi của xưởng: Đồng ý hoàn tiền', 'Your response: Agreed to refund')
                          : t('Phản hồi của xưởng: Phản biện / Cung cấp bằng chứng', 'Your response: Disputed with evidence')}
                      </span>
                      <span className="text-[11px] font-normal text-amber-800">
                        {new Date(c.sellerResponse.respondedAt).toLocaleString(locale)}
                      </span>
                    </div>
                    <p>{c.sellerResponse.comment}</p>
                    {c.sellerResponse.evidenceImages?.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {c.sellerResponse.evidenceImages.map((url, idx) => (
                          <button
                            key={url}
                            type="button"
                            onClick={() => setLightbox({ images: c.sellerResponse.evidenceImages, initialIndex: idx, alt: c.orderNumber })}
                            className="h-14 w-14 overflow-hidden rounded-lg border border-amber-300"
                          >
                            <img src={url} alt="" className="h-full w-full object-cover" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {canRespond && (
                  <div className="border-t border-slate-200 pt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <input
                          type="radio"
                          name={`resp-${c._id}`}
                          checked={draft.decision === 'dispute'}
                          onChange={() => setDraft(c._id, { decision: 'dispute' })}
                        />
                        {t('Phản biện / gửi bằng chứng', 'Dispute with evidence')}
                      </label>
                      <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                        <input
                          type="radio"
                          name={`resp-${c._id}`}
                          checked={draft.decision === 'agree'}
                          onChange={() => setDraft(c._id, { decision: 'agree' })}
                        />
                        {t('Đồng ý phương án hoàn tiền', 'Agree to refund')}
                      </label>
                    </div>
                    <textarea
                      rows={2}
                      maxLength={1200}
                      value={draft.comment}
                      onChange={(e) => setDraft(c._id, { comment: e.target.value })}
                      placeholder={t('Giải trình quy cách đóng gói, mã vận đơn, tình trạng hàng trước khi xuất xưởng…', 'Explain packaging standards, dispatch condition, or evidence…')}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-amber-400 bg-amber-50/40 px-2.5 py-1.5 font-semibold text-amber-900 hover:bg-amber-50">
                          <Camera size={13} />
                          <span>
                            {uploadingId === c._id
                              ? t('Đang tải…', 'Uploading…')
                              : t(`Đính kèm ảnh (${(draft.evidenceImages || []).length}/4)`, `Attach photos (${(draft.evidenceImages || []).length}/4)`)}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            disabled={uploadingId === c._id || (draft.evidenceImages || []).length >= 4}
                            onChange={(e) => handleUploadEvidence(c._id, e)}
                            className="sr-only"
                          />
                        </label>
                        {(draft.evidenceImages || []).map((url, idx) => (
                          <div key={url} className="relative h-10 w-10 overflow-hidden rounded border border-amber-300">
                            <img src={url} alt="" className="h-full w-full object-cover" />
                            <button
                              type="button"
                              aria-label={t('Xóa ảnh', 'Remove photo')}
                              onClick={() => setDraft(c._id, { evidenceImages: draft.evidenceImages.filter((_, i) => i !== idx) })}
                              className="absolute right-0 top-0 rounded-bl bg-black/70 p-0.5 text-white"
                            >
                              <X size={10} />
                            </button>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={isBusy || uploadingId === c._id}
                        onClick={() => submitResponse(c)}
                        className="portal-primary !min-h-8 !py-1.5 !px-3 !text-xs disabled:opacity-50"
                      >
                        {isBusy
                          ? t('Đang gửi…', 'Submitting…')
                          : c.sellerResponse
                            ? t('Cập nhật phản hồi', 'Update Response')
                            : t('Gửi phản hồi', 'Submit Response')}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>

      {pagination && <OrderQueuePagination pagination={pagination} loading={loading} setPage={setPage} unitVi="khiếu nại" unitEn="claims" />}

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          initialIndex={lightbox.initialIndex}
          alt={lightbox.alt}
          lang={lang}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
