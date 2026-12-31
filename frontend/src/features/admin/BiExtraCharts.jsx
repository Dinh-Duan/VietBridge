import React, { useMemo } from 'react';
import EChartBox from './AdminChart.jsx';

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
        return `<b>${row.currency}</b><br/>Doanh thu USD: $${row.revenueUSD.toLocaleString()}<br/>Doanh thu thực tế: ${row.revenueLocalActual.toLocaleString()} ${row.currency}<br/>Số đơn: ${row.orders} (${row.sharePct}%)`;
      }
    },
    legend: { bottom: 0, type: 'scroll', textStyle: { fontSize: 11 } },
    series: [
      {
        name: 'Tỷ trọng tiền tệ',
        type: 'pie',
        radius: ['46%', '72%'],
        center: ['50%', '44%'],
        itemStyle: { borderRadius: 5, borderColor: '#fff', borderWidth: 2 },
        label: { formatter: '{b}: {d}%', fontSize: 11, color: '#334155' },
        data: currencyMix.map((c) => ({ name: c.currency, value: c.revenueUSD }))
      }
    ]
  }), [currencyMix]);

  const funnelOption = useMemo(() => ({
    color: FUNNEL_PALETTE,
    tooltip: {
      trigger: 'item',
      formatter: (p) => `<b>${p.name}</b><br/>Số phiên: ${p.value.toLocaleString()}`
    },
    series: [
      {
        name: 'Phễu xuất khẩu',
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
        data: conversionFunnel.map((s) => ({ name: s.label, value: s.sessions }))
      }
    ]
  }), [conversionFunnel]);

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
          return `<b>${tz}</b> · ${String(h).padStart(2, '0')}:30 địa phương<br/>Tỷ lệ mở: <b>${p.value[2]}%</b> (${row?.openedOrClicked || 0}/${row?.total || 0})`;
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
          name: 'Tỷ lệ mở email (%)',
          type: 'heatmap',
          data: cells,
          label: { show: true, formatter: (p) => `${p.value[2]}%`, fontSize: 11 }
        }
      ]
    };
  }, [emailHeatmap]);

  return (
    <div className="grid gap-5 lg:grid-cols-12 min-w-0">
      <div className="lg:col-span-6 card-glass p-5 min-w-0 overflow-hidden">
        <h2 className="text-sm font-semibold text-slate-900">6. Tỷ trọng doanh thu theo tiền tệ giao dịch</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-2">Gom trực tiếp từ số tiền thực trả theo từng đồng tiền giao dịch.</p>
        <EChartBox option={currencyOption} height={270} />
      </div>

      <div className="lg:col-span-6 card-glass p-5 min-w-0 overflow-hidden">
        <h2 className="text-sm font-semibold text-slate-900">7. Phễu chuyển đổi xuất khẩu (theo phiên)</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-2">Số phiên duy nhất đi qua từng bước từ xem trang đến đặt hàng.</p>
        <EChartBox option={funnelOption} height={270} />
      </div>

      <div className="lg:col-span-12 card-glass p-5 min-w-0 overflow-hidden">
        <h2 className="text-sm font-semibold text-slate-900">8. Heatmap tỷ lệ mở Email theo giờ địa phương × múi giờ</h2>
        <p className="text-xs text-slate-500 mt-0.5 mb-2">So sánh khung giờ vàng 09:30 / 19:30 địa phương với giờ gửi hàng loạt 02:30 / 03:30.</p>
        <EChartBox option={heatmapOption} height={270} />
      </div>
    </div>
  );
}
