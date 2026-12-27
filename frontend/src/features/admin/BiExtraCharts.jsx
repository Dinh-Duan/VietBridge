import React, { useMemo } from 'react';
import EChartBox from '../../components/EChartBox.jsx';

export default function BiExtraCharts({ data }) {
  const currencyMix = data?.currencyMix || [];
  const conversionFunnel = data?.conversionFunnel || [];
  const emailHeatmap = data?.emailHeatmap || [];

  const currencyOption = useMemo(() => ({
    tooltip: {
      trigger: 'item',
      formatter: (p) => {
        const row = currencyMix.find((c) => c.currency === p.name);
        if (!row) return p.name;
        return `<b>${row.currency}</b><br/>Doanh thu USD: $${row.revenueUSD.toLocaleString()}<br/>Doanh thu thực tế: ${row.revenueLocalActual.toLocaleString()} ${row.currency}<br/>Số đơn: ${row.orders} (${row.sharePct}%)`;
      }
    },
    legend: { bottom: 0, type: 'scroll' },
    series: [
      {
        name: 'Tỷ trọng tiền tệ',
        type: 'pie',
        radius: ['45%', '72%'],
        center: ['50%', '44%'],
        itemStyle: { borderRadius: 6, borderColor: '#fff', borderWidth: 2 },
        label: { formatter: '{b}: {d}%', fontSize: 11 },
        data: currencyMix.map((c) => ({ name: c.currency, value: c.revenueUSD }))
      }
    ]
  }), [currencyMix]);

  const funnelOption = useMemo(() => ({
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
        minSize: '30%',
        sort: 'none',
        gap: 3,
        label: { show: true, position: 'inside', formatter: '{b}: {c}', fontSize: 11, color: '#fff' },
        itemStyle: { borderColor: '#fff', borderWidth: 1 },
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
          return `<b>${tz}</b> · ${String(h).padStart(2, '0')}:30 local<br/>Tỷ lệ mở: <b>${p.value[2]}%</b> (${row?.openedOrClicked || 0}/${row?.total || 0})`;
        }
      },
      grid: { top: 20, bottom: 38, left: 130, right: 20 },
      xAxis: {
        type: 'category',
        data: hours.map((h) => `${String(h).padStart(2, '0')}:30`),
        splitArea: { show: true }
      },
      yAxis: {
        type: 'category',
        data: timezones,
        splitArea: { show: true },
        axisLabel: { fontSize: 10 }
      },
      visualMap: {
        min: 0,
        max: 80,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        itemWidth: 12,
        itemHeight: 110,
        inRange: { color: ['#eef2ff', '#93c5fd', '#2563eb', '#1e3a8a'] }
      },
      series: [
        {
          name: 'Tỷ lệ mở email (%)',
          type: 'heatmap',
          data: cells,
          label: { show: true, formatter: (p) => `${p.value[2]}%`, fontSize: 10 }
        }
      ]
    };
  }, [emailHeatmap]);

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <div className="lg:col-span-6 card-glass p-4">
        <h3 className="text-sm font-extrabold text-slate-900">Tỷ trọng doanh thu theo tiền tệ giao dịch</h3>
        <p className="text-xs text-slate-500 mb-2">Gom trực tiếp từ số tiền thực trả theo từng đồng tiền giao dịch.</p>
        <EChartBox option={currencyOption} height={270} />
      </div>

      <div className="lg:col-span-6 card-glass p-4">
        <h3 className="text-sm font-extrabold text-slate-900">Phễu chuyển đổi xuất khẩu (theo phiên)</h3>
        <p className="text-xs text-slate-500 mb-2">Số phiên duy nhất đi qua từng bước từ xem trang đến đặt hàng.</p>
        <EChartBox option={funnelOption} height={270} />
      </div>

      <div className="lg:col-span-12 card-glass p-4">
        <h3 className="text-sm font-extrabold text-slate-900">Heatmap tỷ lệ mở Email theo Giờ địa phương × Múi giờ</h3>
        <p className="text-xs text-slate-500 mb-2">So sánh khung giờ vàng 09:30 / 19:30 địa phương với giờ gửi hàng loạt 02:30 / 03:30.</p>
        <EChartBox option={heatmapOption} height={260} />
      </div>
    </div>
  );
}
