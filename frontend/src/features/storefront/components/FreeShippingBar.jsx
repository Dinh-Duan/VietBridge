import React from 'react';
import { Truck } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { formatLocalAmount } from '../cartPricing.js';

export default function FreeShippingBar({
  subtotalUSD = 0,
  countryConfig = null,
  selectedCarrier = '',
  exchangeRate = null,
  currencyCode = ''
}) {
  const { currentCountryConfig, country, formatPrice, lang } = useStorefront();
  const vi = lang === 'vi';
  const activeCfg = countryConfig || currentCountryConfig;
  const marketLabel = activeCfg?.name?.[lang] || countryConfig?.code || country;
  const threshold = Number(activeCfg?.freeShippingThresholdUSD || 180);
  const progress = Math.min(100, Math.round((Math.max(0, subtotalUSD) / Math.max(1, threshold)) * 100));
  const remaining = Math.max(0, threshold - subtotalUSD);
  const qualified = remaining <= 0;
  const paidCarrierSelected = Boolean(selectedCarrier && selectedCarrier !== 'EMS');

  const fmt = (usd) => {
    if (exchangeRate && currencyCode) {
      return formatLocalAmount(usd * exchangeRate, currencyCode, lang);
    }
    return formatPrice(usd);
  };

  return (
    <div className="rounded-xl border border-[#d9e0d5] bg-[#f4f7f1] p-3.5 space-y-2 text-xs">
      <div className="flex items-start gap-2 font-medium text-[#1d3026]">
        <Truck size={15} strokeWidth={1.6} className={qualified ? 'text-emerald-700 shrink-0 mt-0.5' : 'text-[#234c38] shrink-0 mt-0.5'} />
        {qualified ? (
          <div className="space-y-0.5">
            <span className="text-emerald-800 block">
              {vi
                ? `Đủ điều kiện miễn phí vận chuyển VNPost EMS tới ${marketLabel}`
                : `Qualified for free VNPost EMS shipping to ${marketLabel}`}
            </span>
            {paidCarrierSelected && (
              <span className="text-[11px] font-normal text-slate-600 block">
                {vi
                  ? `Đang chọn ${selectedCarrier}. Chuyển sang VNPost EMS để nhận phí vận chuyển $0.`
                  : `Currently using ${selectedCarrier}. Switch to VNPost EMS for $0 shipping.`}
              </span>
            )}
          </div>
        ) : (
          <span>
            {vi
              ? `Mua thêm ${fmt(remaining)} để miễn phí vận chuyển VNPost EMS tới ${marketLabel}`
              : `Add ${fmt(remaining)} more for free VNPost EMS shipping to ${marketLabel}`}
          </span>
        )}
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-[#dde5d8]">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${qualified ? 'bg-emerald-600' : 'bg-[#234c38]'}`}
          style={{ width: `${progress}%` }}
        />
      </div>
      <div className="flex justify-between text-xs text-slate-600 tabular-nums">
        <span>{progress}% · {vi ? 'Chỉ áp dụng VNPost EMS' : 'VNPost EMS only'}</span>
        <span>{vi ? 'Ngưỡng' : 'Threshold'}: {fmt(threshold)}</span>
      </div>
    </div>
  );
}
