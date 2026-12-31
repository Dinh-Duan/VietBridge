import React, { lazy, Suspense, useEffect, useState, useMemo, useCallback } from 'react';
import { io } from 'socket.io-client';
import {
  Globe,
  ShieldAlert,
  RefreshCw,
  Filter,
  X,
  FileDown,
  Clock,
  Send,
  Eye,
  SearchCode
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useNotice } from '../../context/NoticeContext.jsx';
import { apiRequest } from '../../utils/api.js';
import VoucherManagerPanel from './VoucherManagerPanel.jsx';
import AffiliateManagerPanel from './AffiliateManagerPanel.jsx';

const EChartBox = lazy(() => import('./AdminChart.jsx'));
const BiExtraCharts = lazy(() => import('./BiExtraCharts.jsx'));

const pageTitles = {
  bi: 'Tổng quan kinh doanh',
  emails: 'Tiếp thị, Voucher & Affiliate',
  seo_ops: 'Cấu hình hệ thống'
};

export default function AdminDashboardPage({ activeTab }) {
  const { user, refreshSession } = useAuth();
  const showToast = useNotice();
  const [fx, setFx] = useState(null);

  const [filters, setFilters] = useState({ days: 180, country: 'all', category: 'all', utmSource: 'all' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [customsMode, setCustomsMode] = useState('country'); // 'country' | 'carrier'
  const [liveStatus, setLiveStatus] = useState('connecting');
  const [liveFeed, setLiveFeed] = useState([]);

  // Drill-down drawer state
  const [drilldown, setDrilldown] = useState({ open: false, loading: false, orders: [], label: '' });
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');

  // Timezone Email Marketing state
  const [emailData, setEmailData] = useState({ emails: [], timezoneClocks: [] });
  const [previewEmail, setPreviewEmail] = useState(null);
  const [emailForm, setEmailForm] = useState({
    campaignName: 'Q4 Cross-Border Morning Offer',
    triggerType: 'cart_recovery',
    countries: ['US', 'DE', 'JP', 'AU'],
    targetLocalHour: 9,
    targetLocalMinute: 30,
    voucherCode: 'FREESHIP120'
  });

  // SEO Inspector + Configs + Users
  const [seoQuery, setSeoQuery] = useState({ path: '/en/products/phu-vinh-handwoven-rattan-pendant-lamp' });
  const [seoInspect, setSeoInspect] = useState(null);
  const [usersList, setUsersList] = useState([]);
  const [countriesConfig, setCountriesConfig] = useState([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        days: String(filters.days),
        country: filters.country,
        category: filters.category,
        utmSource: filters.utmSource
      });
      const res = await apiRequest(`/api/analytics/dashboard?${qs.toString()}`);
      setData(res);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filters, showToast]);

  useEffect(() => {
    if (activeTab === 'bi') loadDashboard();
  }, [activeTab, loadDashboard]);

  // Real-time Socket.IO listener for live Storefront orders & Security Audit alerts!
  useEffect(() => {
    if (activeTab !== 'bi') return;
    const socket = io('/', { withCredentials: true });
    socket.on('connect', () => setLiveStatus('connected'));
    socket.on('disconnect', () => setLiveStatus('disconnected'));
    socket.on('connect_error', () => setLiveStatus('disconnected'));

    socket.on('order:created', (payload) => {
      setLiveFeed((prev) => [{ type: 'order', ...payload }, ...prev.slice(0, 5)]);
      showToast(`ĐƠN MỚI: ${payload.orderNumber} → ${payload.destinationCountry} ($${payload.totalUSD})`);
      loadDashboard();
    });

    socket.on('security:audit', (payload) => {
      if (['warn', 'critical'].includes(payload.severity)) {
        setLiveFeed((prev) => [{ type: 'security', ...payload }, ...prev.slice(0, 5)]);
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              securityMonitor: {
                ...prev.securityMonitor,
                paymentTamperAttempts:
                  payload.action === 'PAYMENT_TAMPER_DETECTED'
                    ? prev.securityMonitor.paymentTamperAttempts + 1
                    : prev.securityMonitor.paymentTamperAttempts,
                recentAudits: [payload, ...(prev.securityMonitor.recentAudits || []).slice(0, 24)]
              }
            }
          : prev
      );
    });

    return () => socket.disconnect();
  }, [activeTab, loadDashboard, showToast]);

  const loadEmails = useCallback(async () => {
    const res = await apiRequest('/api/marketing/emails');
    setEmailData(res);
  }, []);

  const loadUsers = useCallback(async () => {
    const { users } = await apiRequest('/api/auth/users');
    setUsersList(users || []);
  }, []);

  useEffect(() => {
    const reportError = (err) => showToast(err.message, 'error');
    if (activeTab === 'emails') loadEmails().catch(reportError);
    if (activeTab !== 'seo_ops') return;
    loadUsers().catch(reportError);
    apiRequest('/api/pricing/countries').then(({ countries }) => setCountriesConfig(countries || [])).catch(reportError);
    apiRequest('/api/pricing/exchange-rates').then(setFx).catch(reportError);
  }, [activeTab, loadEmails, loadUsers, showToast]);

  useEffect(() => {
    if (activeTab !== 'seo_ops') return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await apiRequest(`/api/seo/inspect?path=${encodeURIComponent(seoQuery.path)}`, {
          signal: controller.signal
        });
        if (!controller.signal.aborted) setSeoInspect(result);
      } catch (err) {
        if (!controller.signal.aborted) showToast(err.message, 'error');
      }
    }, seoQuery.delay ?? 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [activeTab, seoQuery, showToast]);

  const openDrilldown = async (overrideFilters = filters, label = 'Đơn hàng theo bộ lọc') => {
    setDrilldown({ open: true, loading: true, orders: [], label });
    try {
      const qs = new URLSearchParams({
        days: String(overrideFilters.days),
        country: overrideFilters.country,
        category: overrideFilters.category,
        utmSource: overrideFilters.utmSource
      });
      const res = await apiRequest(`/api/analytics/drilldown?${qs.toString()}`);
      setDrilldown({ open: true, loading: false, orders: res.orders || [], label });
    } catch (err) {
      setDrilldown({ open: false, loading: false, orders: [], label: '' });
      showToast(err.message || 'Không tải được danh sách đơn.', 'error');
    }
  };

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setPreviewEmail(null);
        setDrilldown((prev) => ({ ...prev, open: false }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const exportBiCsv = () => {
    if (!data) return;
    const fmtNullable = (v, suffix = '') => (v === null || v === undefined ? 'Chưa có mẫu' : `${v}${suffix}`);
    const rows = [
      ['Báo cáo BI VietBridge Export'],
      ['Khoảng ngày', data.filters.days, 'Quốc gia', data.filters.country, 'Danh mục', data.filters.category, 'Nguồn UTM', data.filters.utmSource, 'Cửa sổ bỏ giỏ (phút)', data.filters.abandonWindowMinutes ?? 30],
      [],
      ['Chỉ số KPI', 'Giá trị', 'Cỡ mẫu / Ghi chú'],
      ['Doanh thu xuất khẩu (USD)', data.kpis.totalRevenueUSD, `${data.kpis.totalOrders} đơn hợp lệ`],
      ['Số đơn xuất khẩu', data.kpis.totalOrders, 'Không tính đơn hủy'],
      ['Giá trị đơn TB (USD)', data.kpis.avgOrderValueUSD, 'AOV'],
      ['Thông quan thực đo (giờ)', fmtNullable(data.kpis.actualCustomsHours, 'h'), `n = ${data.kpis.measuredCustomsOrders ?? 0} đơn đủ mốc customs_clearance → cleared`],
      ['Thông quan ước tính báo giá (giờ)', `${data.kpis.estimatedCustomsHours ?? data.kpis.avgCustomsHours}h`, 'Ước tính lúc đặt'],
      ['Vận chuyển thực đo (ngày)', fmtNullable(data.kpis.actualTransitDays, ' ngày'), `n = ${data.kpis.measuredTransitOrders ?? 0} đơn đủ mốc in_transit → delivered`],
      ['Vận chuyển ước tính báo giá (ngày)', `${data.kpis.estimatedTransitDays ?? data.kpis.avgDeliveryDays} ngày`, 'Ước tính hãng vận chuyển'],
      ['Tỷ lệ bỏ giỏ theo phiên (%)', fmtNullable(data.kpis.abandonmentRatePct, '%'), `n = ${data.kpis.abandonmentSampleSize ?? 0} phiên chốt (loại ${data.kpis.activeCartSessionsExcluded ?? 0} phiên đang hoạt động)`],
      ['Tỷ lệ cước/đơn TB trên cùng tập phiên (%)', fmtNullable(data.kpis.avgShippingRatioPct, '%'), `n = ${data.kpis.shippingQuoteSampleSize ?? 0} phiên có báo giá`],
      [],
      ['Mã QG', 'Quốc gia', 'Doanh thu (USD)', 'Số đơn', 'Thông quan thực đo (h)', 'Thông quan ước tính (h)', 'Số đơn đủ mốc TQ', 'Tỷ lệ bỏ giỏ (%)', 'Cỡ mẫu phiên bỏ giỏ'],
      ...(data.worldMap || []).map((c) => [
        c.code,
        c.nameVi || c.name,
        c.revenueUSD,
        c.orders,
        fmtNullable(c.actualCustomsHours),
        c.estimatedCustomsHours ?? c.avgCustomsHours,
        c.measuredCustomsOrders ?? 0,
        fmtNullable(c.abandonmentRatePct),
        c.abandonmentSampleSize ?? 0
      ])
    ];
    const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vietbridge-bi-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất báo cáo BI ra file CSV.');
  };

  // ==================== 5 APACHE ECHARTS OPTIONS ====================

  // 1. World Choropleth Map (Revenue by Country & Native Currency — Cross-filtering on Click!)
  const worldMapOption = useMemo(() => {
    if (!data?.worldMap) return null;
    const maxRev = Math.max(100, ...data.worldMap.map((c) => c.revenueUSD));
    return {
      tooltip: {
        trigger: 'item',
        backgroundColor: '#0f172a',
        borderColor: '#334155',
        textStyle: { color: '#f8fafc', fontSize: 12 },
        formatter: (params) => {
          const row = params.data;
          if (!row) return `${params.name}: Chưa có đơn xuất khẩu`;
          const customsText = row.actualCustomsHours !== null && row.actualCustomsHours !== undefined
            ? `<b>${row.actualCustomsHours}h</b> (thực đo, n=${row.measuredCustomsOrders})`
            : `<b>${row.estimatedCustomsHours ?? row.avgCustomsHours ?? 0}h</b> (ước tính)`;
          const abandonText = row.abandonmentRatePct === null || row.abandonmentRatePct === undefined
            ? 'Chưa có mẫu'
            : `<b style="color:#fbbf24">${row.abandonmentRatePct}%</b> (n=${row.abandonmentSampleSize || 0})`;
          return `
            <div style="font-weight:bold;margin-bottom:4px">${row.nameVi || row.name} (${row.code})</div>
            <div>Doanh thu (USD): <b style="color:#34d399">$${Number(row.revenueUSD || 0).toLocaleString()}</b></div>
            <div>Nội tệ: <b>${row.currencySymbol || ''}${Number(row.revenueLocal || 0).toLocaleString()} (${row.currency || ''})</b></div>
            <div>Số đơn: <b>${row.orders || 0}</b> | Thông quan: ${customsText}</div>
            <div>Tỷ lệ bỏ giỏ: ${abandonText}</div>
            <div style="margin-top:4px;font-size:11px;color:#94a3b8">Nhấp vào quốc gia để lọc chéo toàn bộ biểu đồ</div>
          `;
        }
      },
      visualMap: {
        min: 0,
        max: maxRev,
        left: 16,
        bottom: 16,
        text: ['Doanh thu cao', 'Thấp'],
        calculable: true,
        inRange: { color: ['#d5f1e3', '#45b28b', '#167758', '#0f3f31'] }
      },
      series: [
        {
          name: 'Doanh thu xuất khẩu (USD)',
          type: 'map',
          map: 'world',
          roam: true,
          emphasis: {
            label: { show: true, color: '#0f172a', fontWeight: 'bold' },
            itemStyle: { areaColor: '#f59e0b' }
          },
          data: data.worldMap.map((c) => ({
            ...c,
            name: c.mapName,
            value: c.revenueUSD,
            selected: filters.country === c.code
          }))
        }
      ]
    };
  }, [data, filters.country]);

  // 2. Shipping Fee Impact vs Cart Abandonment by Country (Combo Bar + Line)
  const abandonmentOption = useMemo(() => {
    if (!data?.abandonmentByCountry) return null;
    const rows = data.abandonmentByCountry;
    return {
      tooltip: {
        trigger: 'axis',
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const r = rows[idx];
          if (!r) return '';
          const shipTxt = r.avgShippingRatioPct === null || r.avgShippingRatioPct === undefined
            ? 'Chưa có báo giá'
            : `<b>${r.avgShippingRatioPct}%</b> (n=${r.shippingQuoteSessions ?? 0} phiên có báo giá)`;
          const abTxt = r.abandonmentRatePct === null || r.abandonmentRatePct === undefined
            ? 'Chưa có mẫu'
            : `<b>${r.abandonmentRatePct}%</b> (${r.abandoned}/${r.sampleSize} phiên chốt)`;
          return `<b>${r.nameVi || r.name} (${r.code})</b><br/>Tỷ lệ cước/đơn TB: ${shipTxt}<br/>Tỷ lệ bỏ giỏ (cửa sổ ${data?.kpis?.abandonmentWindowMinutes ?? 30}p): ${abTxt}`;
        }
      },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 52, right: 52, top: 38, bottom: 52 },
      xAxis: { type: 'category', data: rows.map((r) => r.code) },
      yAxis: [
        {
          type: 'value',
          name: 'Ship/Đơn %',
          max: Math.max(60, Math.ceil(Math.max(50, ...rows.map((r) => r.avgShippingRatioPct || 0)) / 10) * 10 + 10),
          axisLabel: { formatter: '{value}%' }
        },
        { type: 'value', name: 'Bỏ giỏ %', max: 100, axisLabel: { formatter: '{value}%' } }
      ],
      series: [
        {
          name: 'Tỷ lệ cước / đơn TB (%)',
          type: 'bar',
          itemStyle: { color: '#475569', borderRadius: [5, 5, 0, 0] },
          data: rows.map((r) => ({
            value: r.avgShippingRatioPct ?? 0,
            countryCode: r.code,
            itemStyle: {
              color: filters.country === r.code ? '#c88a1e' : '#475569',
              borderRadius: [5, 5, 0, 0]
            }
          }))
        },
        {
          name: 'Tỷ lệ bỏ giỏ theo phiên (%)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          symbolSize: 8,
          data: rows.map((r) => r.abandonmentRatePct),
          lineStyle: { width: 2.5, color: '#be123c' },
          itemStyle: { color: '#be123c' }
        }
      ]
    };
  }, [data, filters.country]);

  // 3. Customs Clearance & Delivery Lead Time (Country vs Carrier Toggle)
  const customsOption = useMemo(() => {
    if (!data) return null;
    const rows = customsMode === 'country' ? data.customsByCountry : data.customsByCarrier;
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const r = rows[idx];
          if (!r) return '';
          const title = customsMode === 'country' ? `${r.nameVi || r.name} (${r.code})` : `${r.carrierName} (${r.carrier})`;
          const actC = r.actualCustomsHours !== null && r.actualCustomsHours !== undefined
            ? `<b>${r.actualCustomsHours}h</b> (n=${r.measuredCustomsOrders} đơn đủ mốc)`
            : 'Chưa có đơn đủ mốc customs_clearance → cleared';
          const actT = r.actualTransitDays !== null && r.actualTransitDays !== undefined
            ? `<b>${r.actualTransitDays} ngày</b> (n=${r.measuredTransitOrders} đơn đủ mốc)`
            : 'Chưa có đơn đủ mốc in_transit → delivered';
          return [
            `<b>${title}</b>`,
            `Thông quan thực đo: ${actC}`,
            `Thông quan ước tính báo giá: <b>${r.estimatedCustomsHours}h</b>${customsMode === 'country' ? ` · SLA: <b>${r.slaCustomsHours}h</b>` : ''}`,
            `Vận chuyển thực đo: ${actT}`,
            `Vận chuyển ước tính: <b>${r.estimatedTransitDays} ngày</b> (${r.orders} đơn)`
          ].join('<br/>');
        }
      },
      legend: { bottom: 0, textStyle: { fontSize: 10.5 } },
      grid: { left: 55, right: 52, top: 38, bottom: 72 },
      xAxis: {
        type: 'category',
        data: rows.map((r) => (customsMode === 'country' ? r.code : r.carrier)),
        axisLabel: { interval: 0, margin: 10 }
      },
      yAxis: [
        { type: 'value', name: 'Thông quan (giờ)' },
        { type: 'value', name: 'Vận chuyển (ngày)' }
      ],
      series: [
        {
          name: 'Thông quan thực đo (giờ)',
          type: 'bar',
          data: rows.map((r) => r.actualCustomsHours),
          itemStyle: { color: '#167758', borderRadius: [5, 5, 0, 0] }
        },
        {
          name: 'Thông quan ước tính (giờ)',
          type: 'bar',
          data: rows.map((r) => r.estimatedCustomsHours),
          itemStyle: { color: '#94a3b8', borderRadius: [5, 5, 0, 0] }
        },
        ...(customsMode === 'country'
          ? [
              {
                name: 'Mục tiêu SLA (giờ)',
                type: 'line',
                data: rows.map((r) => r.slaCustomsHours ?? 24),
                lineStyle: { width: 2, type: 'dashed', color: '#475569' },
                itemStyle: { color: '#475569' }
              }
            ]
          : []),
        {
          name: 'Vận chuyển thực đo / ước tính (ngày)',
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          data: rows.map((r) => r.avgTransitDays),
          lineStyle: { width: 2.5, color: '#f59e0b' },
          itemStyle: { color: '#f59e0b' }
        }
      ]
    };
  }, [data, customsMode]);

  // 4. 6-Month Export Revenue & Orders Trend (Time-series)
  const trendOption = useMemo(() => {
    if (!data?.revenueTrend) return null;
    const rows = data.revenueTrend;
    return {
      tooltip: {
        trigger: 'axis',
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const r = rows[idx];
          if (!r) return '';
          return `<b>Kỳ ${r.period}</b><br/>Doanh thu: <b>$${Number(r.revenueUSD || 0).toLocaleString()}</b><br/>Số đơn: <b>${r.orders || 0}</b><br/>AOV: <b>$${Number(r.aovUSD || 0).toLocaleString()}</b>`;
        }
      },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 68, right: 52, top: 38, bottom: 48 },
      xAxis: { type: 'category', data: rows.map((r) => r.period) },
      yAxis: [
        { type: 'value', name: 'Doanh thu ($)', axisLabel: { formatter: '${value}' } },
        { type: 'value', name: 'Số đơn' }
      ],
      series: [
        {
          name: 'Doanh thu xuất khẩu (USD)',
          type: 'line',
          smooth: true,
          areaStyle: { color: 'rgba(22, 119, 88, 0.16)' },
          lineStyle: { width: 3, color: '#167758' },
          itemStyle: { color: '#167758' },
          data: rows.map((r) => r.revenueUSD)
        },
        {
          name: 'Số đơn hàng',
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: 26,
          itemStyle: { color: '#94a3b8', borderRadius: [4, 4, 0, 0] },
          data: rows.map((r) => r.orders)
        }
      ]
    };
  }, [data]);

  // 5. UTM Attribution & Timezone Email Performance
  const utmOption = useMemo(() => {
    if (!data?.utmAttribution) return null;
    const rows = data.utmAttribution;
    const ordered = [...rows].reverse();
    return {
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (params) => {
          const idx = params?.[0]?.dataIndex ?? 0;
          const r = ordered[idx];
          if (!r) return '';
          return `<b>${r.source}</b><br/>Doanh thu: <b>$${Number(r.revenueUSD || 0).toLocaleString()}</b><br/>Số đơn: <b>${r.orders || 0}</b><br/>Tỷ lệ chuyển đổi: <b>${r.conversionRatePct || 0}%</b>`;
        }
      },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 118, right: 25, top: 20, bottom: 42 },
      xAxis: { type: 'value', axisLabel: { formatter: '${value}' } },
      yAxis: { type: 'category', data: rows.map((r) => r.source).reverse() },
      series: [
        {
          name: 'Doanh thu theo UTM (USD)',
          type: 'bar',
          itemStyle: { color: '#1d4d3a', borderRadius: [0, 5, 5, 0] },
          data: rows
            .map((r) => ({
              value: r.revenueUSD,
              utmSource: r.source,
              itemStyle: {
                color: filters.utmSource === r.source ? '#c88a1e' : '#1d4d3a',
                borderRadius: [0, 5, 5, 0]
              }
            }))
            .reverse()
        }
      ]
    };
  }, [data, filters.utmSource]);

  const handleMapClick = (params) => {
    const code = params.data?.code;
    if (!code) return;
    setFilters((prev) => ({ ...prev, country: prev.country === code ? 'all' : code }));
  };

  const handleAbandonClick = (params) => {
    const code = params.data?.countryCode || params.name;
    if (code) {
      setFilters((prev) => ({ ...prev, country: prev.country === code ? 'all' : code }));
    }
  };

  const handleUtmClick = (params) => {
    const src = params.data?.utmSource || params.name;
    if (src) {
      setFilters((prev) => ({ ...prev, utmSource: prev.utmSource === src ? 'all' : src }));
    }
  };

  const handleScheduleEmails = async (e) => {
    e.preventDefault();
    try {
      const res = await apiRequest('/api/marketing/emails/schedule', {
        method: 'POST',
        body: emailForm
      });
      showToast(`Đã lên lịch ${res.createdCount} email theo múi giờ địa phương.`);
      loadEmails();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleSimulateEmailStep = async (id) => {
    await apiRequest(`/api/marketing/emails/${id}/simulate-send`, { method: 'POST' });
    loadEmails();
  };

  const handleUpdateCountryTax = async (c, field, val) => {
    const { country } = await apiRequest(`/api/pricing/countries/${c.code}`, {
      method: 'PUT',
      body: { [field]: Number(val) }
    });
    showToast(`Đã cập nhật cấu hình ${c.code} (${field})`);
    setCountriesConfig((rows) => rows.map((row) => row.code === country.code ? country : row));
  };

  const refreshFx = async () => {
    try {
      setFx(await apiRequest('/api/pricing/exchange-rates?force=true'));
      showToast('Đã cập nhật tỷ giá.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUnlockOrRole = async (u, payload) => {
    try {
      await apiRequest(`/api/auth/users/${u._id}`, { method: 'PATCH', body: payload });
      showToast(`Đã cập nhật ${u.email}`);
      if (u._id === user._id && (payload.role || payload.isActive !== undefined)) {
        await refreshSession();
      } else {
        await loadUsers();
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="portal-content space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{pageTitles[activeTab]}</h1>
        {activeTab === 'bi' && (
          <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-700">
            <span className={`h-2 w-2 rounded-full ${liveStatus === 'connected' ? 'bg-emerald-500' : 'bg-slate-400'}`} />
            {liveStatus === 'connected' ? 'Dữ liệu trực tiếp' : 'Chờ kết nối trực tiếp'}
          </span>
        )}
      </header>

      {/* Live Incoming WebSocket Feed Banner */}
      {activeTab === 'bi' && liveFeed.length > 0 && (
        <div className="p-3 rounded-xl bg-slate-900 text-slate-100 text-xs flex flex-wrap items-center gap-3">
          <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-semibold">Trực tiếp</span>
          {liveFeed.slice(0, 2).map((ev, i) => (
            <span key={i} className="font-mono text-slate-300">
              {ev.type === 'order'
                ? `Đơn mới ${ev.orderNumber} (${ev.destinationCountry}) $${ev.totalUSD}`
                : `AN TOÀN [${ev.severity}]: ${ev.action} (${ev.actorEmail})`}
            </span>
          ))}
        </div>
      )}

      {/* ==================== TAB 1: INTERACTIVE BI DASHBOARD ==================== */}
      {activeTab === 'bi' && (
        <div className="space-y-6">
          {/* Dynamic Global Filter Bar */}
          <div className="card-glass p-4 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-bold text-slate-700 inline-flex items-center gap-1">
              <Filter className="w-4 h-4 text-brand-600" /> Bộ lọc:
            </span>
            <select
              aria-label="Khoảng thời gian"
              value={filters.days}
              onChange={(e) => setFilters({ ...filters, days: Number(e.target.value) })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold bg-white"
            >
              <option value={30}>30 ngày gần nhất</option>
              <option value={90}>90 ngày gần nhất</option>
              <option value={180}>6 tháng gần nhất</option>
            </select>

            <select
              aria-label="Lọc theo quốc gia"
              value={filters.country}
              onChange={(e) => setFilters({ ...filters, country: e.target.value })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold bg-white"
            >
              <option value="all">Tất cả 12 thị trường</option>
              {data?.worldMap?.map((c) => (
                <option key={c.code} value={c.code}>{c.code} — {c.nameVi || c.name}</option>
              ))}
            </select>

            <select
              aria-label="Lọc theo danh mục"
              value={filters.category}
              onChange={(e) => setFilters({ ...filters, category: e.target.value })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold bg-white"
            >
              <option value="all">Tất cả danh mục</option>
              <option value="handicrafts">Mây tre & Thủ công</option>
              <option value="ceramics">Gốm sứ mỹ nghệ</option>
              <option value="coffee_tea">Cà phê & Trà đặc sản</option>
              <option value="silk_textiles">Lụa & Thổ cẩm</option>
            </select>

            <select
              aria-label="Lọc theo kênh UTM"
              value={filters.utmSource}
              onChange={(e) => setFilters({ ...filters, utmSource: e.target.value })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold bg-white"
            >
              <option value="all">Tất cả kênh UTM</option>
              <option value="google_ads">google_ads</option>
              <option value="organic_seo">organic_seo</option>
              <option value="email_timezone">email_timezone</option>
              <option value="meta_intl">meta_intl</option>
              <option value="pinterest">pinterest</option>
              <option value="direct">direct</option>
            </select>

            {(filters.country !== 'all' || filters.category !== 'all' || filters.utmSource !== 'all') && (
              <button
                onClick={() => setFilters({ days: filters.days, country: 'all', category: 'all', utmSource: 'all' })}
                className="px-2.5 py-1.5 rounded-lg bg-amber-100 text-amber-900 font-bold inline-flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" /> Xóa lọc chéo
              </button>
            )}

            <button
              onClick={exportBiCsv}
              className="ml-auto px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" /> Xuất CSV
            </button>
            <button
              onClick={() => openDrilldown(filters, `Đơn hàng (${filters.country} / ${filters.category} / ${filters.utmSource})`)}
              className="portal-primary !min-h-8 !py-1.5 !px-3.5 !text-xs whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" /> Xem đơn hàng
            </button>
            <button onClick={loadDashboard} aria-label="Tải lại dữ liệu BI" className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100">
              <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {data && (
            <Suspense fallback={<p role="status">Đang tải biểu đồ…</p>}>
              {/* 6 KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">Doanh thu xuất khẩu</div>
                  <div className="text-xl font-semibold text-[#1d4d3a] mt-1.5 tabular-nums">
                    ${Number(data.kpis.totalRevenueUSD || 0).toLocaleString()}
                  </div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">Đơn xuất khẩu</div>
                  <div className="text-xl font-semibold text-slate-900 mt-1.5 tabular-nums">{data.kpis.totalOrders}</div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">Giá trị đơn TB (AOV)</div>
                  <div className="text-xl font-semibold text-slate-900 mt-1.5 tabular-nums">${data.kpis.avgOrderValueUSD}</div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">Thông quan TB</div>
                  <div className="text-xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                    {data.kpis.actualCustomsHours !== null && data.kpis.actualCustomsHours !== undefined
                      ? `${data.kpis.actualCustomsHours}h`
                      : `${data.kpis.estimatedCustomsHours ?? data.kpis.avgCustomsHours}h`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {data.kpis.measuredCustomsOrders > 0
                      ? `Thực đo (n=${data.kpis.measuredCustomsOrders}) · Ước tính ${data.kpis.estimatedCustomsHours}h`
                      : 'Ước tính báo giá'}
                  </div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">Vận chuyển TB</div>
                  <div className="text-xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                    {data.kpis.actualTransitDays !== null && data.kpis.actualTransitDays !== undefined
                      ? `${data.kpis.actualTransitDays} ngày`
                      : `${data.kpis.estimatedTransitDays ?? data.kpis.avgDeliveryDays} ngày`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {data.kpis.measuredTransitOrders > 0
                      ? `Thực đo (n=${data.kpis.measuredTransitOrders}) · Ước tính ${data.kpis.estimatedTransitDays} ngày`
                      : 'Ước tính hãng vận chuyển'}
                  </div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">Tỷ lệ bỏ giỏ ({data.kpis.abandonmentWindowMinutes ?? 30}p)</div>
                  <div className="text-xl font-semibold text-rose-700 mt-1.5 tabular-nums">
                    {data.kpis.abandonmentRatePct === null || data.kpis.abandonmentRatePct === undefined
                      ? 'Chưa có mẫu'
                      : `${data.kpis.abandonmentRatePct}%`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {data.kpis.abandonmentSampleSize ?? 0} phiên · Cước/đơn:{' '}
                    {data.kpis.avgShippingRatioPct === null || data.kpis.avgShippingRatioPct === undefined
                      ? '—'
                      : `${data.kpis.avgShippingRatioPct}%${
                          data.kpis.shippingQuoteSampleSize !== data.kpis.abandonmentSampleSize
                            ? ` (n=${data.kpis.shippingQuoteSampleSize ?? 0})`
                            : ''
                        }`}
                  </div>
                </div>
              </div>

              {/* CHART 1: WORLD CHOROPLETH MAP */}
              <div className="card-glass p-5 min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#1d4d3a] shrink-0" />
                      1. Bản đồ doanh thu xuất khẩu theo quốc gia & nội tệ
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Di chuột để xem doanh thu USD và nội tệ; nhấp bất kỳ thị trường nào để lọc chéo toàn bộ biểu đồ.
                    </p>
                  </div>
                  {filters.country !== 'all' && (
                    <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-medium">
                      Đang lọc thị trường: {filters.country}
                    </span>
                  )}
                </div>
                <EChartBox option={worldMapOption} height={360} onChartClick={handleMapClick} />
              </div>

              {/* CHARTS 2 & 3 */}
              <div className="grid lg:grid-cols-2 gap-6 min-w-0">
                <div className="card-glass p-5 min-w-0 overflow-hidden">
                  <h2 className="font-semibold text-slate-900 text-sm mb-1">
                    2. Tác động của phí vận chuyển quốc tế tới tỷ lệ bỏ giỏ theo quốc gia
                  </h2>
                  <p className="text-xs text-slate-500 mb-3">
                    Đo theo phiên chốt (cửa sổ {data.kpis.abandonmentWindowMinutes ?? 30} phút, loại phiên đang hoạt động) — nhấp vào cột để lọc.
                  </p>
                  <EChartBox option={abandonmentOption} height={300} onChartClick={handleAbandonClick} />
                </div>

                <div className="card-glass p-5 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
                    <h2 className="font-semibold text-slate-900 text-sm">
                      3. Thời gian thông quan (giờ) & vận chuyển (ngày)
                    </h2>
                    <div className="inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
                      <button
                        onClick={() => setCustomsMode('country')}
                        className={`px-2.5 py-1 rounded-md whitespace-nowrap ${customsMode === 'country' ? 'bg-white shadow-xs text-[#1d4d3a] font-semibold' : 'text-slate-600'}`}
                      >
                        Theo quốc gia
                      </button>
                      <button
                        onClick={() => setCustomsMode('carrier')}
                        className={`px-2.5 py-1 rounded-md whitespace-nowrap ${customsMode === 'carrier' ? 'bg-white shadow-xs text-[#1d4d3a] font-semibold' : 'text-slate-600'}`}
                      >
                        Theo hãng
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 mb-3">
                    Tách rõ thời gian thực đo từ mốc timeline (thông quan và vận chuyển), ước tính báo giá và mục tiêu SLA.
                  </p>
                  <EChartBox option={customsOption} height={300} />
                </div>
              </div>

              {/* CHARTS 4 & 5 */}
              <div className="grid lg:grid-cols-2 gap-6 min-w-0">
                <div className="card-glass p-5 min-w-0 overflow-hidden flex flex-col">
                  <h2 className="font-semibold text-slate-900 text-sm mb-1">
                    4. Xu hướng doanh thu & sản lượng đơn xuất khẩu theo thời gian
                  </h2>
                  <p className="text-xs text-slate-500 mb-3">Biến động doanh thu (USD) và số đơn hợp lệ theo kỳ đã chọn.</p>
                  <div className="my-auto">
                    <EChartBox option={trendOption} height={280} />
                  </div>
                </div>

                <div className="card-glass p-5 min-w-0 overflow-hidden flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="font-semibold text-slate-900 text-sm mb-1">
                      5. Phân bổ kênh tiếp thị UTM & hiệu quả Email theo múi giờ
                    </h2>
                    <p className="text-xs text-slate-500">Nhấp vào thanh nguồn UTM để lọc chéo toàn bộ bảng điều khiển theo kênh truy cập.</p>
                  </div>
                  <EChartBox option={utmOption} height={215} onChartClick={handleUtmClick} />
                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                    {data.emailTimezonePerformance?.map((ep) => (
                      <div
                        key={ep.segment}
                        className={`p-3 rounded-xl border text-xs ${
                          ep.isTimezoneOptimized
                            ? 'bg-[#eef4f0] border-[#cce0d4] text-[#15251e]'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="font-semibold leading-snug">{ep.isTimezoneOptimized ? 'Tối ưu múi giờ (09:30)' : 'Gửi đồng loạt (VN)'}</div>
                        <div className="mt-1 flex justify-between tabular-nums">
                          <span>Tỷ lệ mở: <strong>{ep.openRatePct}%</strong></span>
                          <span>Tỷ lệ bấm: <strong>{ep.clickRatePct}%</strong></span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* CHARTS 6, 7 & 8: CURRENCY MIX, FUNNEL, TIMEZONE EMAIL HEATMAP */}
              <BiExtraCharts data={data} />

              {/* SECURITY & OPERATIONAL SAFETY MONITOR */}
              <div className="card-glass p-5 border-slate-200 space-y-4 min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    Giám sát an toàn vận hành & chống gian lận
                  </h2>
                  <span className="text-xs text-slate-500">
                    Theo dõi giả mạo thanh toán HMAC, khóa brute-force, hủy đơn bất thường & click bot
                  </span>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200/80">
                    <div className="text-xs text-rose-800 font-medium">Chặn giả mạo HMAC</div>
                    <div className="text-2xl font-semibold text-rose-900 mt-1 tabular-nums">
                      {data.securityMonitor.paymentTamperAttempts}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                    <div className="text-xs text-amber-900 font-medium">Cảnh báo Auth / Brute-Force</div>
                    <div className="text-2xl font-semibold text-amber-950 mt-1 tabular-nums">
                      {data.securityMonitor.authAnomalyAlerts}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-600 font-medium">Click Bot UTM nghi ngờ</div>
                    <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {data.securityMonitor.suspiciousBotClicks}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-600 font-medium">Click ảo Affiliate</div>
                    <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {data.securityMonitor.affiliateFraudAttempts || 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-600 font-medium">Tỷ lệ hủy đơn</div>
                    <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {data.securityMonitor.cancellationRatePct}% ({data.securityMonitor.cancelledOrdersCount})
                    </div>
                  </div>
                </div>

                <div className="w-full overflow-x-auto max-h-72 border border-slate-200 rounded-xl">
                  <table className="w-full min-w-[760px] text-left text-xs">
                    <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-600 font-medium">
                      <tr>
                        <th className="p-2.5">Mức độ</th>
                        <th className="p-2.5">Hành động</th>
                        <th className="p-2.5">Tác nhân</th>
                        <th className="p-2.5">IP / Quốc gia</th>
                        <th className="p-2.5">Tài nguyên & Chi tiết</th>
                        <th className="p-2.5 whitespace-nowrap">Thời gian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.securityMonitor.recentAudits?.map((a, idx) => (
                        <tr key={a._id || idx} className="hover:bg-slate-50">
                          <td className="p-2.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-full font-medium text-xs ${
                                a.severity === 'critical'
                                  ? 'bg-rose-100 text-rose-800'
                                  : a.severity === 'warn'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                            >
                              {a.severity}
                            </span>
                          </td>
                          <td className="p-2.5 font-mono font-medium text-slate-900 whitespace-nowrap">{a.action}</td>
                          <td className="p-2.5 text-slate-600 max-w-[160px] truncate">{a.actorEmail} ({a.actorRole})</td>
                          <td className="p-2.5 font-mono text-slate-500 whitespace-nowrap">{a.ip} / {a.country}</td>
                          <td className="p-2.5 text-slate-600 max-w-[200px] truncate" title={`${a.resource} — ${JSON.stringify(a.details)}`}>
                            {a.resource} — {JSON.stringify(a.details)}
                          </td>
                          <td className="p-2.5 text-slate-500 whitespace-nowrap tabular-nums">
                            {new Date(a.createdAt).toLocaleString('vi-VN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </Suspense>
          )}
        </div>
      )}

      {/* ==================== TAB 2: TIMEZONE-AWARE EMAIL MARKETING ==================== */}
      {activeTab === 'emails' && (
        <div className="space-y-6">
          {/* Live World Timezone Clocks */}
          <div className="card-glass p-5 space-y-3">
            <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#1d4d3a]" /> Đồng hồ địa phương các thị trường mục tiêu & khung giờ gửi 09:30 tối ưu
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {emailData.timezoneClocks?.map((c) => (
                <div key={c.code} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="font-bold text-slate-900">{c.code} — {c.name.vi || c.name.en}</div>
                  <div className="text-[11px] text-slate-500">{c.timezone}</div>
                  <div className="font-mono font-bold text-brand-700 mt-1">{c.currentLocalTime}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Schedule New Timezone Campaign */}
          <form onSubmit={handleScheduleEmails} className="card-glass p-5 space-y-4">
            <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <Send className="w-4 h-4 text-[#1d4d3a]" /> Lên lịch chiến dịch Email theo múi giờ khách hàng (mô phỏng DB)
            </h2>
            <div className="grid sm:grid-cols-4 gap-3 text-xs">
              <input
                value={emailForm.campaignName}
                onChange={(e) => setEmailForm({ ...emailForm, campaignName: e.target.value })}
                placeholder="Tên chiến dịch"
                className="border border-slate-300 rounded-xl px-3 py-2 sm:col-span-2"
              />
              <select
                aria-label="Loại chiến dịch email"
                value={emailForm.triggerType}
                onChange={(e) => setEmailForm({ ...emailForm, triggerType: e.target.value })}
                className="border border-slate-300 rounded-xl px-3 py-2 font-semibold"
              >
                <option value="cart_recovery">Nhắc giỏ hàng bị bỏ quên</option>
                <option value="seasonal_promo">Giới thiệu sản phẩm theo mùa</option>
              </select>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white">
                  <span className="text-slate-500">Giờ</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={emailForm.targetLocalHour}
                    onChange={(e) => setEmailForm({ ...emailForm, targetLocalHour: Number(e.target.value) })}
                    className="w-full text-center font-mono outline-none"
                    aria-label="Giờ địa phương"
                  />
                </label>
                <label className="flex items-center gap-1.5 flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white">
                  <span className="text-slate-500">Phút</span>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={emailForm.targetLocalMinute}
                    onChange={(e) => setEmailForm({ ...emailForm, targetLocalMinute: Number(e.target.value) })}
                    className="w-full text-center font-mono outline-none"
                    aria-label="Phút địa phương"
                  />
                </label>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-slate-600">Thị trường mục tiêu:</span>
              {['US', 'GB', 'DE', 'FR', 'JP', 'AU', 'CA', 'SG'].map((code) => {
                const active = emailForm.countries.includes(code);
                return (
                  <button
                    type="button"
                    key={code}
                    onClick={() =>
                      setEmailForm((prev) => ({
                        ...prev,
                        countries: active ? prev.countries.filter((x) => x !== code) : [...prev.countries, code]
                      }))
                    }
                    className={`px-2.5 py-1 rounded-lg font-medium ${
                      active ? 'bg-[#1d4d3a] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
              <button type="submit" className="ml-auto portal-primary !min-h-8 !py-1.5 !px-4 !text-xs">
                Quy đổi giờ địa phương → UTC & Lên lịch
              </button>
            </div>
          </form>

          {/* Scheduled & Sent Queue */}
          <div className="card-glass overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="p-3">Người nhận / Chiến dịch</th>
                  <th className="p-3">Múi giờ khách hàng</th>
                  <th className="p-3">Giờ địa phương → UTC</th>
                  <th className="p-3">Trạng thái</th>
                  <th className="p-3">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {emailData.emails?.slice(0, 25).map((em) => (
                  <tr key={em._id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-bold text-slate-900">{em.recipientEmail}</div>
                      <div className="text-slate-500">{em.campaignName}</div>
                    </td>
                    <td className="p-3 font-mono">{em.country} • {em.timezone}</td>
                    <td className="p-3">
                      <div className="font-semibold text-brand-700">{em.scheduledLocalDisplay}</div>
                      <div className="text-[11px] text-slate-400">UTC: {new Date(em.scheduledUtcAt).toISOString()}</div>
                    </td>
                    <td className="p-3">
                      {(() => {
                        const emailStatusMap = {
                          scheduled: ['Đã lên lịch', 'bg-sky-100 text-sky-800'],
                          sent: ['Đã gửi', 'bg-slate-100 text-slate-800'],
                          opened: ['Đã mở', 'bg-amber-100 text-amber-800'],
                          clicked: ['Đã bấm', 'bg-emerald-100 text-emerald-800'],
                          cancelled: ['Đã hủy', 'bg-rose-100 text-rose-800']
                        };
                        const [lbl, cls] = emailStatusMap[em.status] || [em.status, 'bg-slate-100 text-slate-700'];
                        return <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${cls}`}>{lbl}</span>;
                      })()}
                    </td>
                    <td className="p-3 space-x-2 whitespace-nowrap">
                      <button type="button" onClick={() => setPreviewEmail(em)} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold">
                        Xem HTML
                      </button>
                      <button
                        type="button"
                        disabled={em.status === 'clicked' || em.status === 'cancelled'}
                        onClick={() => handleSimulateEmailStep(em._id)}
                        className="px-2.5 py-1 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        {em.status === 'cancelled' ? 'Đã hủy' : em.status === 'clicked' ? 'Hoàn tất' : 'Chuyển bước →'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <VoucherManagerPanel />
          <AffiliateManagerPanel />
        </div>
      )}

      {/* ==================== TAB 3: SEO INSPECTOR, TAX/FX & RBAC ==================== */}
      {activeTab === 'seo_ops' && (
        <div className="space-y-6">
          {/* International SEO (hreflang + JSON-LD) Inspector */}
          <div className="card-glass p-5 space-y-3">
            <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <SearchCode className="w-4 h-4 text-[#1d4d3a]" /> Kiểm tra SEO quốc tế (hreflang, Open Graph, Schema JSON-LD)
            </h2>
            <div className="flex flex-wrap gap-2 text-xs">
              <input
                aria-label="Đường dẫn kiểm tra SEO"
                value={seoQuery.path}
                onChange={(e) => setSeoQuery({ path: e.target.value, delay: 350 })}
                className="flex-1 border border-slate-300 rounded-xl px-3 py-2 font-mono"
              />
              <button onClick={() => setSeoQuery({ path: seoQuery.path })} className="px-4 py-2 rounded-xl bg-brand-600 text-white font-bold">Kiểm tra tuyến</button>
              <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="px-3 py-2 rounded-xl bg-slate-100 font-semibold">Mở sitemap.xml</a>
              <a href="/robots.txt" target="_blank" rel="noreferrer" className="px-3 py-2 rounded-xl bg-slate-100 font-semibold">Mở robots.txt</a>
            </div>
            {seoInspect && (
              <pre className="bg-slate-900 text-emerald-300 p-4 rounded-xl text-[11px] overflow-x-auto leading-relaxed">
                {seoInspect.headHtml.trim()}
              </pre>
            )}
          </div>

          {/* Live Exchange Rates + Country Duty/De Minimis Table */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 card-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900 text-sm">Tỷ giá hối đoái (FX API)</h2>
                <button
                  onClick={refreshFx}
                  className="px-3 py-1 rounded-lg bg-brand-600 text-white text-xs font-bold"
                >
                  Làm mới tỷ giá
                </button>
              </div>
              <div className="text-xs text-slate-500">Nguồn: {fx?.source} • Cập nhật: {fx?.fetchedAt ? new Date(fx.fetchedAt).toLocaleString('vi-VN') : '-'}</div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {fx?.rates &&
                  Object.entries(fx.rates).map(([code, rate]) => (
                    <div key={code} className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex justify-between font-mono">
                      <span className="font-bold">{code}</span>
                      <span>{Number(rate).toLocaleString()}</span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="lg:col-span-7 card-glass p-5 space-y-3 overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900 text-sm">Cấu hình thuế & ngưỡng De Minimis (12 thị trường)</h2>
                <span className="text-xs text-slate-500">Tự động lưu khi rời ô nhập</span>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b text-slate-500">
                  <tr>
                    <th className="p-2">Quốc gia</th>
                    <th className="p-2">De Minimis ($)</th>
                    <th className="p-2">VAT/GST (%)</th>
                    <th className="p-2">Miễn phí ship ($)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {countriesConfig.map((c) => (
                    <tr key={c.code}>
                      <td className="p-2 font-bold">{c.code} — {c.name.vi || c.name.en}</td>
                      <td className="p-2">
                        <input
                          type="number"
                          defaultValue={c.deMinimisUSD}
                          onBlur={(e) => handleUpdateCountryTax(c, 'deMinimisUSD', e.target.value)}
                          className="w-20 border rounded px-1.5 py-0.5 font-mono"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="50"
                          defaultValue={Number(((c.vatRate || 0) * 100).toFixed(1))}
                          onBlur={(e) => handleUpdateCountryTax(c, 'vatRate', Number(e.target.value) / 100)}
                          className="w-16 border rounded px-1.5 py-0.5 font-mono"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          defaultValue={c.freeShippingThresholdUSD}
                          onBlur={(e) => handleUpdateCountryTax(c, 'freeShippingThresholdUSD', e.target.value)}
                          className="w-20 border rounded px-1.5 py-0.5 font-mono"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* RBAC User Management */}
          <div className="card-glass p-5 overflow-x-auto space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold text-slate-900 text-sm">Quản lý tài khoản & Phân quyền RBAC ({usersList.length} tài khoản)</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Tìm tên hoặc email…"
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
                <select
                  aria-label="Lọc vai trò"
                  value={userRoleFilter}
                  onChange={(e) => setUserRoleFilter(e.target.value)}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                >
                  <option value="all">Mọi vai trò</option>
                  <option value="admin">admin</option>
                  <option value="operator">operator</option>
                  <option value="seller">seller</option>
                  <option value="customer">customer</option>
                </select>
              </div>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b text-slate-500 uppercase">
                <tr>
                  <th className="p-2.5">Họ tên / Email</th>
                  <th className="p-2.5">Vai trò</th>
                  <th className="p-2.5">Quốc gia / Múi giờ</th>
                  <th className="p-2.5">Trạng thái bảo mật</th>
                  <th className="p-2.5">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {usersList
                  .filter((u) => userRoleFilter === 'all' || u.role === userRoleFilter)
                  .filter((u) => !userSearch.trim() || `${u.name} ${u.email}`.toLowerCase().includes(userSearch.trim().toLowerCase()))
                  .map((u) => {
                    const isSelf = String(u._id) === String(user?._id || user?.id);
                    return (
                      <tr key={u._id} className={u.isActive === false ? 'bg-rose-50/40' : ''}>
                        <td className="p-2.5">
                          <div className="font-semibold text-slate-900">{u.name} {isSelf && <span className="text-xs text-[#1d4d3a]">(Bạn)</span>}</div>
                          <div className="text-slate-500 font-mono">{u.email}</div>
                        </td>
                        <td className="p-2.5">
                          <select
                            disabled={isSelf}
                            value={u.role}
                            onChange={(e) => handleUnlockOrRole(u, { role: e.target.value })}
                            className="border rounded-lg px-2 py-1 font-bold disabled:opacity-60"
                          >
                            <option value="customer">customer</option>
                            <option value="seller">seller</option>
                            <option value="operator">operator</option>
                            <option value="admin">admin</option>
                          </select>
                        </td>
                        <td className="p-2.5 font-mono text-slate-600">{u.country} • {u.timezone}</td>
                        <td className="p-2.5">
                          {u.isActive === false ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">Đã khóa</span>
                          ) : u.failedLoginAttempts > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleUnlockOrRole(u, { unlock: true })}
                              className="px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-bold"
                            >
                              Mở khóa ({u.failedLoginAttempts} lỗi)
                            </button>
                          ) : (
                            <span className="text-emerald-700 font-semibold">Bình thường</span>
                          )}
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          {!isSelf && (
                            <button
                              type="button"
                              onClick={() => handleUnlockOrRole(u, { isActive: u.isActive === false })}
                              className={`px-2.5 py-1 rounded-lg font-bold border ${
                                u.isActive === false
                                  ? 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                                  : 'border-rose-300 text-rose-700 hover:bg-rose-50'
                              }`}
                            >
                              {u.isActive === false ? 'Mở lại' : 'Khóa TK'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DRILL-DOWN MODAL */}
      {drilldown.open && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-2xl h-full overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-xs font-bold text-brand-700 uppercase">Chi tiết đơn hàng (Drill-Down)</div>
                <h3 className="text-lg font-semibold text-slate-900">{drilldown.label}</h3>
              </div>
              <button onClick={() => setDrilldown({ ...drilldown, open: false })} aria-label="Đóng" className="p-2 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            {drilldown.loading ? (
              <div className="text-slate-500 text-sm">Đang tải danh sách đơn xuất khẩu phù hợp…</div>
            ) : (
              <div className="space-y-2.5">
                {drilldown.orders.map((o) => {
                  const docNum = o.documentNumber || `INV-${o.orderNumber.replace(/^VB-/, '')}`;
                  return (
                    <div key={o._id} className="p-3.5 rounded-xl border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-mono font-bold text-slate-900">
                          {o.orderNumber} • {o.destinationCountry} ({o.carrier})
                        </div>
                        <div className="text-slate-500">
                          {o.buyerName} • UTM: {o.utm?.source} • Thông quan ước tính: {o.customsHours}h
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-semibold text-[#1d4d3a]">
                          ${o.totalUSD.toFixed(2)} ({o.totalLocal.toLocaleString()} {o.currency})
                        </div>
                        <a href={`/api/documents/${docNum}/pdf`} className="text-brand-600 font-bold hover:underline inline-flex items-center gap-1">
                          <FileDown className="w-3 h-3" /> {docNum}.pdf
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* EMAIL HTML PREVIEW MODAL */}
      {previewEmail && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <div className="text-xs font-bold text-brand-700">{previewEmail.timezone} • {previewEmail.scheduledLocalDisplay}</div>
                <div className="font-semibold text-slate-900">{previewEmail.subject}</div>
              </div>
              <button onClick={() => setPreviewEmail(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" /></button>
            </div>
            <div dangerouslySetInnerHTML={{ __html: previewEmail.htmlBody }} />
          </div>
        </div>
      )}
    </div>
  );
}
