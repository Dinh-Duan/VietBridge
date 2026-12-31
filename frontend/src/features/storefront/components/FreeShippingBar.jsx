import React from 'react';
import { Truck } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';

export default function FreeShippingBar({ subtotalUSD = 0 }) {
  const { currentCountryConfig, country, formatPrice, lang } = useStorefront();
  const vi = lang === 'vi';
  const marketLabel = currentCountryConfig?.name?.[lang] || country;
  const threshold = Number(currentCountryConfig?.freeShippingThresholdUSD || 180);
  const progress = Math.min(100, Math.round((Math.max(0, subtotalUSD) / Math.max(1, threshold)) * 100));
  const remaining = Math.max(0, threshold - subtotalUSD);
  const qualified = remaining <= 0;

  return (
    <div className="rounded-xl border border-[#d9e0d5] bg-[#f4f7f1] p-3.5 space-y-2 text-xs">
      <div className="flex items-center gap-2 font-medium text-[#1d3026]">
        <Truck size={15} strokeWidth={1.6} className={qualified ? 'text-emerald-700 shrink-0' : 'text-[#234c38] shrink-0'} />
        {qualified ? (
          <span className="text-emerald-800">
            {vi
              ? `Đủ điều kiện miễn phí vận chuyển tới ${marketLabel}`
              : `Qualified for free shipping to ${marketLabel}`}
          </span>
        ) : (
          <span>
            {vi
              ? `Mua thêm ${formatPrice(remaining)} để miễn phí vận chuyển tới ${marketLabel}`
              : `Add ${formatPrice(remaining)} more for free shipping to ${marketLabel}`}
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
        <span>{progress}%</span>
        <span>{vi ? 'Ngưỡng miễn phí' : 'Threshold'}: {formatPrice(threshold)}</span>
      </div>
    </div>
  );
}
