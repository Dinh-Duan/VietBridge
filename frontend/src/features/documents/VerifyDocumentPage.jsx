import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ShieldCheck, ShieldAlert, FileDown, Search, Lock } from 'lucide-react';
import { apiRequest } from '../../utils/api.js';

export default function DocumentVerification({ lang, t, basePath }) {
  const { docNumber: paramDoc } = useParams();
  const navigate = useNavigate();

  const vi = lang === 'vi';
  const [inputDoc, setInputDoc] = useState(paramDoc || '');
  const [sampleDocs, setSampleDocs] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    let active = true;
    apiRequest('/api/documents/samples')
      .then((data) => {
        if (!active) return;
        const list = data.docNumbers || [];
        setSampleDocs(list);
        if (!paramDoc && list[0]) {
          setInputDoc((prev) => prev || list[0]);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [paramDoc]);

  const runVerify = async (docNum, simulateTamper = false) => {
    if (!docNum) return;
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest(
        `/api/documents/verify/${encodeURIComponent(docNum.trim())}${simulateTamper ? '?simulateTamper=true' : ''}`
      );
      setResult(data);
    } catch (err) {
      setResult(null);
      const raw = err.message || '';
      if (vi && err.code === 'DOCUMENT_NOT_FOUND') {
        setError(`Không tìm thấy chứng từ hải quan cho mã ${docNum.trim().toUpperCase()}.`);
      } else {
        setError(raw);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (paramDoc) {
      setInputDoc(paramDoc);
      runVerify(paramDoc, false);
    }
  }, [paramDoc]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const documentNumber = inputDoc.trim().toUpperCase();
    if (!documentNumber) return;
    if (documentNumber === paramDoc) runVerify(documentNumber);
    else navigate(`${basePath}/${encodeURIComponent(documentNumber)}`);
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-6">
      <div className="text-center space-y-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-100 text-brand-800 text-xs font-bold">
          <Lock className="w-3.5 h-3.5" /> {vi ? 'Cổng xác minh công khai RSA-2048 + SHA-256' : 'RSA-2048 + SHA-256 Public Verification Portal'}
        </span>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">{t.verify.title}</h1>
        <p className="text-sm text-slate-600 max-w-2xl mx-auto">{t.verify.subtitle}</p>
      </div>

      <form onSubmit={handleSubmit} className="card-glass space-y-2 p-4">
        <label htmlFor="verification-document" className="block text-sm font-medium">{vi ? 'Mã chứng từ' : 'Document number'}</label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              id="verification-document"
              value={inputDoc}
              onChange={(e) => setInputDoc(e.target.value.toUpperCase())}
              placeholder={t.verify.placeholder}
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-300 font-mono text-sm uppercase focus:outline-none focus:ring-2 focus:ring-brand-500"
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

      {sampleDocs.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2 text-xs">
          <span className="text-slate-500">{vi ? 'Chứng từ mới ký gần đây:' : 'Recently signed certificates:'}</span>
          {sampleDocs.map((sample) => (
            <button
              key={sample}
              type="button"
              onClick={() => {
                setInputDoc(sample);
                runVerify(sample, false);
              }}
              className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-brand-100 hover:text-brand-800 font-mono font-semibold"
            >
              {sample}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm text-center">
          {error}
        </div>
      )}

      {result && (() => {
        const isInvalid = Boolean(result.cancelled || result.lost || result.fullyRefunded || !result.verification.valid);
        const hasPartialRefund = !result.cancelled && !result.lost && !result.fullyRefunded && Number(result.refundedUSD || 0) > 0;
        const verdictText = result.cancelled
          ? (vi ? 'Đơn đã hủy · Chứng từ không còn hiệu lực' : 'Order cancelled · Document void')
          : result.lost
            ? (vi ? 'Kiện hàng thất lạc · Chứng từ không còn hiệu lực vận chuyển' : 'Shipment lost · Certificate superseded')
            : result.fullyRefunded
              ? (vi ? 'Đơn đã hoàn tiền 100% · Đã điều chỉnh giảm hóa đơn' : 'Order fully refunded · Invoice adjusted')
              : result.verification.valid ? t.verify.valid : t.verify.invalid;
        return (
        <div
          className={`card-glass p-6 space-y-5 border-2 ${
            !isInvalid ? 'border-emerald-500' : 'border-rose-500'
          }`}
        >
          {/* Verification Verdict Banner */}
          <div
            className={`p-4 rounded-xl flex flex-wrap items-center justify-between gap-4 ${
              !isInvalid ? 'bg-emerald-50 text-emerald-900' : 'bg-rose-50 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-3">
              {!isInvalid ? (
                <ShieldCheck className="w-10 h-10 text-emerald-600 shrink-0" />
              ) : (
                <ShieldAlert className="w-10 h-10 text-rose-600 shrink-0" />
              )}
              <div>
                <div className="font-extrabold text-lg">
                  {verdictText}
                </div>
                {hasPartialRefund && (
                  <div className="text-xs font-semibold text-amber-800 mt-0.5">
                    {vi
                      ? `Lưu ý: Đơn hàng đã hoàn tiền một phần ($${Number(result.refundedUSD).toFixed(2)} USD).`
                      : `Note: This order has a partial refund ($${Number(result.refundedUSD).toFixed(2)} USD).`}
                  </div>
                )}
                <div className="text-xs opacity-80">
                  {vi ? 'Thuật toán:' : 'Algorithm:'} {result.verification.algorithm} • {vi ? `Đã xác minh ${result.document.verifiedCount} lần` : `Verified ${result.document.verifiedCount} times`}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {result.canDownload && (
                <a
                  href={`/api/documents/${result.document.docNumber}/pdf`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-700 text-white text-xs font-bold hover:bg-brand-800"
                >
                  <FileDown className="w-4 h-4" /> {lang === 'vi' ? 'Tải PDF đã ký' : 'Download signed PDF'}
                </a>
              )}
              <button
                onClick={() => runVerify(result.document.docNumber, !result.verification.simulatedTamper)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold border ${
                  result.verification.simulatedTamper
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-rose-700 border-rose-300 hover:bg-rose-50'
                }`}
              >
                {result.verification.simulatedTamper ? (vi ? 'Khôi phục dữ liệu gốc' : 'Restore Authentic Payload') : t.verify.simulateTamper}
              </button>
            </div>
          </div>

          {/* Cryptographic Proof Details */}
          <div className="bg-slate-900 text-slate-200 rounded-xl p-4 font-mono text-xs space-y-1.5 overflow-x-auto">
            <div><span className="text-slate-400">{vi ? 'Số chứng từ:' : 'Document No:'}</span> {result.document.docNumber} ({vi ? 'Mã vạch:' : 'Barcode:'} {result.document.barcodeValue})</div>
            <div><span className="text-slate-400">{vi ? 'Dấu vân tay PKI:' : 'PKI Fingerprint:'}</span> {result.verification.publicKeyFingerprint}</div>
            <div><span className="text-slate-400">{vi ? 'SHA-256 đã ký:' : 'Signed SHA-256:'}</span>   <span className="text-emerald-400">{result.verification.expectedSha256}</span></div>
            <div><span className="text-slate-400">{vi ? 'SHA-256 tính lại:' : 'Computed SHA-256:'}</span> <span className={result.verification.hashMatches ? 'text-emerald-400' : 'text-rose-400'}>{result.verification.computedSha256}</span></div>
            <div><span className="text-slate-400">{vi ? 'Kiểm tra chữ ký RSA:' : 'RSA Signature Verify:'}</span> <strong className={result.verification.signatureValid ? 'text-emerald-400' : 'text-rose-400'}>{vi ? (result.verification.signatureValid ? 'HỢP LỆ' : 'KHÔNG HỢP LỆ') : String(result.verification.signatureValid).toUpperCase()}</strong></div>
          </div>

          {/* Public document metadata */}
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-bold text-slate-900 uppercase mb-1">{vi ? 'Đơn vị xuất khẩu / Giao hàng' : 'Exporter / Shipper'}</div>
              <div>{result.document.exporter?.company}</div>
              <div>{vi ? 'Mã số thuế:' : 'Tax ID:'} {result.document.exporter?.taxId}</div>
              <div className="text-slate-500">{result.document.exporter?.portOfExport}</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-bold text-slate-900 uppercase mb-1">{lang === 'vi' ? 'Chứng từ' : 'Document'}</div>
              <div>{result.document.orderNumber}</div>
              <time dateTime={result.document.signedAt}>{new Date(result.document.signedAt).toLocaleString(lang)}</time>
            </div>
          </div>

        </div>
        );
      })()}
    </div>
  );
}
