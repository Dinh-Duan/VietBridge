import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Copy, Tag } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';

export default function VouchersPage() {
  const { user, requireBuyerAuth, lang, country, formatPrice, selectedCartCount, showToast } = useStorefront();
  const navigate = useNavigate();
  const vi = lang === 'vi';
  const [vouchers, setVouchers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savedCode, setSavedCode] = useState(() => (user ? sessionStorage.getItem('vb_campaign_voucher') || '' : ''));

  useEffect(() => {
    apiRequest('/api/pricing/vouchers')
      .then((d) => setVouchers(d.vouchers || []))
      .catch(() => setVouchers([]))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    setSavedCode(user ? sessionStorage.getItem('vb_campaign_voucher') || '' : '');
  }, [user]);

  const saveAndApply = (code) => {
    if (!requireBuyerAuth('lưu và sử dụng mã ưu đãi', 'save and use vouchers')) return false;
    sessionStorage.setItem('vb_campaign_voucher', code);
    setSavedCode(code);
    navigator.clipboard?.writeText(code).catch(() => {});
    showToast(vi ? `Đã lưu mã ${code} để áp dụng khi thanh toán.` : `Saved promo code ${code} for checkout.`);
    return true;
  };

  return (
    <div className="shop-container py-8 sm:py-12 space-y-6">
      <div className="space-y-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e7ecdf] px-3 py-1 text-xs font-bold text-brand-800">
          <Tag size={14} /> {vi ? 'Kho mã ưu đãi xuyên biên giới' : 'Cross-border voucher wallet'}
        </span>
        <h1 className="shop-title text-4xl sm:text-5xl">{vi ? 'Mã giảm giá & Freeship' : 'Vouchers & shipping offers'}</h1>
        <p className="text-sm text-slate-600">
          {vi ? `Thị trường giao hàng hiện tại của bạn: ${country}. Lưu mã để tự động điền khi thanh toán.` : `Current destination: ${country}. Save a code to pre-fill it automatically at checkout.`}
        </p>
      </div>

      {loading ? (
        <p className="shop-panel p-6 text-sm text-slate-500">{vi ? 'Đang tải ưu đãi…' : 'Loading offers…'}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {vouchers.map((v) => {
            const isSaved = savedCode === v.code;
            const label = v.discountType === 'percent'
              ? `-${v.discountValue}%`
              : v.discountType === 'fixed_usd'
                ? `-${formatPrice(v.discountValue)}`
                : 'FREESHIP';
            const marketMatch = !v.applicableCountries?.length || v.applicableCountries.includes(country);
            return (
              <article key={v._id} className={`shop-panel p-5 flex flex-col gap-3 ${marketMatch ? '' : 'opacity-75'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-2xl font-semibold text-[#1d3026] tabular-nums">{label}</div>
                    <div className="font-mono text-xs font-semibold text-slate-700 mt-0.5">{v.code}</div>
                    {v.sellerName && (
                      <div className="mt-1 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                        {vi ? `Mã xưởng: ${v.sellerName}` : `Shop: ${v.sellerName}`}
                      </div>
                    )}
                  </div>
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${marketMatch ? 'bg-[#edf2ea] text-[#1d3026]' : 'bg-slate-100 text-slate-500'}`}>
                    {v.applicableCountries?.length ? v.applicableCountries.join(', ') : (vi ? 'Toàn cầu' : 'Global')}
                  </span>
                </div>
                <p className="text-xs text-slate-600">{v.description?.[lang] || v.description?.en || v.code}</p>
                <div className="text-xs text-slate-500 tabular-nums">
                  {vi ? 'Đơn tối thiểu' : 'Min order'}: <strong>{formatPrice(v.minOrderUSD)}</strong> · {vi ? 'HSD' : 'Expires'}: {new Date(v.expiresAt).toLocaleDateString(vi ? 'vi-VN' : 'en-US')}
                </div>
                <div className="mt-auto grid grid-cols-2 gap-2 pt-2">
                  <button type="button" onClick={() => saveAndApply(v.code)} className={isSaved ? 'shop-button text-xs' : 'shop-button-outline text-xs'}>
                    {isSaved ? <><Check size={14} /> {vi ? 'Đã lưu mã' : 'Saved'}</> : <><Copy size={14} /> {vi ? 'Lưu mã' : 'Save code'}</>}
                  </button>
                  <button
                    type="button"
                    disabled={!marketMatch}
                    onClick={() => {
                      if (saveAndApply(v.code)) {
                        navigate(selectedCartCount > 0 ? `/${lang}/checkout` : `/${lang}/catalog`);
                      }
                    }}
                    className="shop-button text-xs disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {!marketMatch ? (vi ? 'Khác thị trường' : 'Other market') : selectedCartCount > 0 ? (vi ? 'Dùng ngay' : 'Use') : (vi ? 'Mua sắm' : 'Shop now')}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
