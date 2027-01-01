import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, FileDown, Search } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';

export default function DocumentVerification({ lang, t, basePath }) {
  const { docNumber: paramDoc } = useParams();
  const navigate = useNavigate();

  const vi = lang === 'vi';
  const inStorefront = basePath === `/${lang}/verify`;
  const [inputDoc, setInputDoc] = useState(paramDoc || '');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    setInputDoc(paramDoc || '');
    setResult(null);
    setError('');
    if (!paramDoc) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    apiRequest(`/api/documents/verify/${encodeURIComponent(paramDoc)}`, { signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult(data);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err.code === 'DOCUMENT_NOT_FOUND') {
          setError(vi
            ? `Không tìm thấy chứng từ ${paramDoc.toUpperCase()}. Vui lòng kiểm tra lại mã.`
            : `Document ${paramDoc.toUpperCase()} was not found. Please check the number.`);
        } else if (err.status === 409) {
          setError(vi
            ? 'Chứng từ chưa được phát hành hoặc đã hết hiệu lực.'
            : 'This document has not been issued or is no longer valid.');
        } else {
          setError(vi
            ? 'Hiện chưa thể xác minh chứng từ. Vui lòng thử lại.'
            : 'We could not verify this document. Please try again.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, paramDoc, vi]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const documentNumber = inputDoc.trim().toUpperCase();
    if (!documentNumber) return;
    if (documentNumber === paramDoc) setAttempt((value) => value + 1);
    else navigate(`${basePath}/${encodeURIComponent(documentNumber)}`);
  };

  const verifiedDocument = result?.document;
  const exporter = verifiedDocument?.exporter;
  const isInvalid = result && Boolean(result.cancelled || result.lost || result.fullyRefunded || !result.verification.valid);
  const hasPartialRefund = result && !result.cancelled && !result.lost && !result.fullyRefunded && Number(result.refundedUSD) > 0;
  let verdictText = result?.verification.valid ? t.verify.valid : t.verify.invalid;
  if (result?.cancelled) {
    verdictText = vi ? 'Chứng từ hết hiệu lực do đơn đã hủy' : 'Document void because the order was cancelled';
  } else if (result?.lost) {
    verdictText = vi ? 'Chứng từ vận chuyển hết hiệu lực do kiện hàng thất lạc' : 'Shipping document void because the shipment was lost';
  } else if (result?.fullyRefunded) {
    verdictText = vi ? 'Hóa đơn đã điều chỉnh do đơn được hoàn tiền toàn bộ' : 'Invoice adjusted after a full refund';
  }

  return (
    <div className={inStorefront ? 'shop-container shop-page max-w-4xl space-y-4 sm:space-y-5' : 'max-w-4xl mx-auto px-4 py-10 space-y-6'}>
      <header className={inStorefront ? 'space-y-1.5' : 'text-center space-y-2'}>
        <h1 className={inStorefront ? 'shop-page-title' : 'text-2xl sm:text-3xl font-extrabold text-slate-900'}>{t.verify.title}</h1>
        <p className={`max-w-2xl text-sm text-slate-600 ${inStorefront ? '' : 'mx-auto'}`}>{t.verify.subtitle}</p>
      </header>

      <form onSubmit={handleSubmit} className="card-glass space-y-2 p-4">
        <label htmlFor="verification-document" className="block text-sm font-medium">{vi ? 'Mã chứng từ' : 'Document number'}</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="verification-document"
              required
              value={inputDoc}
              onChange={(e) => setInputDoc(e.target.value.toUpperCase())}
              placeholder={t.verify.placeholder}
              className="w-full pl-10 pr-3 py-2.5 rounded-lg border border-slate-300 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-[var(--portal-accent,#234c38)] px-6 py-2.5 text-sm font-semibold text-white hover:brightness-90"
          >
            {loading ? (vi ? 'Đang kiểm tra…' : 'Verifying…') : t.verify.button}
          </button>
        </div>
      </form>

      {error && (
        <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm text-center">
          {error}
        </div>
      )}

      {verifiedDocument && (
        <section className="card-glass p-4 sm:p-6 space-y-5" aria-labelledby="verification-result">
          <div
            className={`p-4 rounded-xl flex flex-wrap items-center justify-between gap-4 ${
              isInvalid ? 'bg-rose-50 text-rose-900' : 'bg-emerald-50 text-emerald-900'
            }`}
          >
            <div role="status" className="flex items-center gap-3">
              {isInvalid ? (
                <ShieldAlert className="size-7 shrink-0" aria-hidden="true" />
              ) : (
                <ShieldCheck className="size-7 shrink-0" aria-hidden="true" />
              )}
              <div>
                <h2 id="verification-result" className="font-bold text-base">{verdictText}</h2>
                {hasPartialRefund && (
                  <p className="text-sm mt-0.5">
                    {vi
                      ? `Đơn hàng đã được hoàn một phần ${Number(result.refundedUSD).toFixed(2)} USD.`
                      : `This order has a partial refund of ${Number(result.refundedUSD).toFixed(2)} USD.`}
                  </p>
                )}
              </div>
            </div>
            {result.canDownload && (
              <a
                href={`/api/documents/${encodeURIComponent(verifiedDocument.docNumber)}/pdf`}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--portal-accent,#234c38)] px-4 py-2 text-sm font-semibold text-white hover:brightness-90"
              >
                <FileDown className="size-4" aria-hidden="true" /> {vi ? 'Tải chứng từ PDF' : 'Download PDF'}
              </a>
            )}
          </div>

          <dl className="grid gap-x-8 gap-y-4 px-1 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-600">{vi ? 'Mã chứng từ' : 'Document number'}</dt>
              <dd className="mt-1 font-semibold">{verifiedDocument.docNumber}</dd>
            </div>
            <div>
              <dt className="text-slate-600">{vi ? 'Mã đơn hàng' : 'Order number'}</dt>
              <dd className="mt-1 font-semibold">{verifiedDocument.orderNumber}</dd>
            </div>
            <div>
              <dt className="text-slate-600">{vi ? 'Đơn vị xuất khẩu' : 'Exporter'}</dt>
              <dd className="mt-1 font-semibold">{exporter?.company}</dd>
            </div>
            <div>
              <dt className="text-slate-600">{vi ? 'Ngày ký' : 'Signed on'}</dt>
              <dd className="mt-1 font-semibold">
                <time dateTime={verifiedDocument.signedAt}>{new Date(verifiedDocument.signedAt).toLocaleDateString(lang, { dateStyle: 'medium' })}</time>
              </dd>
            </div>
          </dl>

        </section>
      )}
    </div>
  );
}
