import React, { useMemo } from 'react';
import EChartBox from './AdminChart.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';

const CURRENCY_PALETTE = [
  '#1d4d3a',
  '#356f59',
  '#c88a1e',
  '#475569',
  '#0d5c66',
  '#944320',
  '#64748b',
  '#7c9a8b',
  '#b4762c',
  '#334155',
  '#94a3b8'
];

const FUNNEL_PALETTE = ['#15251e', '#1a382b', '#1d4d3a', '#265c45', '#2e6c52', '#355f4e'];

export default function BiExtraCharts({ data }) {
  const { lang, locale, t } = usePortalLang();
  const currencyMix = data?.currencyMix || [];
  const conversionFunnel = data?.conversionFunnel || [];
  const emailHeatmap = data?.emailHeatmap || [];

  const currencyOption = useMemo(() => ({
    color: CURRENCY_PALETTE,
    tooltip: {
      trigger: 'item',
      formatter: (p) => {
        const row = currencyMix.find((c) => c.currency === p.name);
        if (!row) return p.name;
        return `<b>${row.currency}</b><br/>${t('Doanh thu USD', 'Revenue (USD)')}: $${row.revenueUSD.toLocaleString(locale)}<br/>${t('Doanh thu thực tế', 'Actual local revenue')}: ${row.revenueLocalActual.toLocaleString(locale)} ${row.currency}<br/>${t('Số đơn', 'Orders')}: ${row.orders} (${row.sharePct}%)`;
      }
    },
    legend: { bottom: 0, type: 'scroll', textStyle: { fontSize: 11 } },
    series: [
      {
        name: t('Tỷ trọng tiền tệ', 'Currency share'),
        type: 'pie',
        radius: ['46%', '72%'],
        center: ['50%', '44%'],
        itemStyle: { borderRadius: 5, borderColor: '#fff', borderWidth: 2 },
        label: { formatter: '{b}: {d}%', fontSize: 11, color: '#334155' },
        data: currencyMix.map((c) => ({ name: c.currency, value: c.revenueUSD }))
      }
    ]
  }), [currencyMix, lang, locale, t]);

  const funnelOption = useMemo(() => {
    const funnelStepLabels = {
      page_view: t('Lượt truy cập', 'Page views'),
      product_view: t('Xem sản phẩm', 'Product views'),
      add_to_cart: t('Thêm giỏ hàng', 'Add to cart'),
      begin_checkout: t('Bắt đầu thanh toán', 'Begin checkout'),
      purchase: t('Đặt hàng thành công', 'Order completed')
    };
    return {
      color: FUNNEL_PALETTE,
      tooltip: {
        trigger: 'item',
        formatter: (p) => `<b>${p.name}</b><br/>${t('Số phiên', 'Sessions')}: ${p.value.toLocaleString(locale)}`
      },
      series: [
        {
          name: t('Phễu xuất khẩu', 'Export funnel'),
          type: 'funnel',
          left: '8%',
          width: '84%',
          top: 12,
          bottom: 12,
          minSize: '34%',
          sort: 'none',
          gap: 3,
          label: { show: true, position: 'inside', formatter: '{b}: {c}', fontSize: 11.5, color: '#ffffff', fontWeight: 500 },
          itemStyle: { borderColor: '#ffffff', borderWidth: 1.5 },
          data: conversionFunnel.map((s) => ({ name: funnelStepLabels[s.step] || s.label, value: s.sessions }))
        }
      ]
    };
  }, [conversionFunnel, lang, locale, t]);

  const heatmapOption = useMemo(() => {
    const timezones = [...new Set(emailHeatmap.map((e) => e.timezone))];
    const hours = [...new Set(emailHeatmap.map((e) => e.hour))].sort((a, b) => a - b);
    const cells = emailHeatmap.map((e) => [
      hours.indexOf(e.hour),
      timezones.indexOf(e.timezone),
      e.openRatePct
    ]);
    return {
      tooltip: {
        position: 'top',
        formatter: (p) => {
          const h = hours[p.value[0]];
          const tz = timezones[p.value[1]];
          const row = emailHeatmap.find((e) => e.timezone === tz && e.hour === h);
          return `<b>${tz}</b> · ${String(h).padStart(2, '0')}:30 ${t('địa phương', 'local')}<br/>${t('Tỷ lệ mở', 'Open rate')}: <b>${p.value[2]}%</b> (${row?.openedOrClicked || 0}/${row?.total || 0})`;
        }
      },
      grid: { top: 16, bottom: 52, left: 132, right: 20 },
      xAxis: {
        type: 'category',
        data: hours.map((h) => `${String(h).padStart(2, '0')}:30`),
        splitArea: { show: true }
      },
      yAxis: {
        type: 'category',
        data: timezones,
        splitArea: { show: true },
        axisLabel: { fontSize: 11, color: '#475569' }
      },
      visualMap: {
        min: 0,
        max: 80,
        orient: 'horizontal',
        left: 'center',
        bottom: 4,
        itemWidth: 12,
        itemHeight: 120,
        textStyle: { fontSize: 11, color: '#475569' },
        inRange: { color: ['#eef3ed', '#a8ccb8', '#2d6a4f', '#15251e'] }
      },
      series: [
        {
          name: t('Tỷ lệ mở email (%)', 'Email open rate (%)'),
          type: 'heatmap',
          data: cells,
          label: { show: true, formatter: (p) => `${p.value[2]}%`, fontSize: 11 }
        }
      ]
    };
  }, [emailHeatmap, lang, t]);

  return (
    <div className="grid gap-5 lg:grid-cols-12 min-w-0">
      <div className="lg:col-span-6 card-glass p-5 min-w-0 overflow-hidden">
        <h2 className="text-sm font-semibold text-slate-900">
          {t('6. Tỷ trọng doanh thu theo tiền tệ giao dịch', '6. Revenue Share by Transaction Currency')}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-2">
          {t('Gom trực tiếp từ số tiền thực trả theo từng đồng tiền giao dịch.', 'Aggregated directly from actual settled amounts by transaction currency.')}
        </p>
        <EChartBox option={currencyOption} height={270} />
      </div>

      <div className="lg:col-span-6 card-glass p-5 min-w-0 overflow-hidden">
        <h2 className="text-sm font-semibold text-slate-900">
          {t('7. Phễu chuyển đổi xuất khẩu (theo phiên)', '7. Export Conversion Funnel (by Session)')}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-2">
          {t('Số phiên duy nhất đi qua từng bước từ xem trang đến đặt hàng.', 'Unique sessions progressing through each step from page view to order.')}
        </p>
        <EChartBox option={funnelOption} height={270} />
      </div>

      <div className="lg:col-span-12 card-glass p-5 min-w-0 overflow-hidden">
        <h2 className="text-sm font-semibold text-slate-900">
          {t('8. Heatmap tỷ lệ mở Email theo giờ địa phương × múi giờ', '8. Email Open Rate Heatmap by Local Hour × Timezone')}
        </h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-2">
          {t('So sánh khung giờ vàng 09:30 / 19:30 địa phương với giờ gửi hàng loạt 02:30 / 03:30.', 'Comparing peak local send windows (09:30 / 19:30) against off-hour batch sends (02:30 / 03:30).')}
        </p>
        <EChartBox option={heatmapOption} height={270} />
      </div>
    </div>
  );
}
