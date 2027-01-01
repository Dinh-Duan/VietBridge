import React, { lazy, Suspense, useEffect, useRef, useState, useMemo, useCallback } from 'react';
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
  Eye
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useNotice } from '../../context/NoticeContext.jsx';
import { useDialog } from '../../context/DialogContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import { apiRequest } from '../../utils/api.js';
import ModalDialog from '../../components/ModalDialog.jsx';
import TablePagination, { paginateList } from '../../components/TablePagination.jsx';
import VoucherManagerPanel from './VoucherManagerPanel.jsx';
import AffiliateManagerPanel from './AffiliateManagerPanel.jsx';

const EChartBox = lazy(() => import('./AdminChart.jsx'));
const BiExtraCharts = lazy(() => import('./BiExtraCharts.jsx'));

export default function AdminDashboardPage({ activeTab }) {
  const { user, refreshSession } = useAuth();
  const showToast = useNotice();
  const { confirm } = useDialog();
  const { lang, vi, locale, t } = usePortalLang();
  const tRef = useRef(t);
  tRef.current = t;
  const [fx, setFx] = useState(null);

  const pageTitles = {
    bi: t('Tổng quan kinh doanh', 'Business Intelligence Overview'),
    emails: t('Tiếp thị, Voucher & Affiliate', 'Marketing, Vouchers & Affiliates'),
    seo_ops: t('Cấu hình hệ thống', 'System Settings')
  };

  const countryName = useCallback((row) => (vi ? (row.nameVi || row.name) : (row.name || row.nameVi)), [vi]);
  const cfgCountryName = (c) => (vi ? (c.name?.vi || c.name?.en) : (c.name?.en || c.name?.vi));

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
  const [emailPage, setEmailPage] = useState(1);
  const [usersPage, setUsersPage] = useState(1);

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

  // Configs + Users
  const [usersList, setUsersList] = useState([]);
  const [countriesConfig, setCountriesConfig] = useState([]);
  const [promoteSellerTarget, setPromoteSellerTarget] = useState(null);
  const [promoteForm, setPromoteForm] = useState({ shopName: '', originProvince: 'Ha Noi' });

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
      showToast(
        tRef.current(
          `ĐƠN MỚI: ${payload.orderNumber} → ${payload.destinationCountry} ($${payload.totalUSD})`,
          `NEW ORDER: ${payload.orderNumber} → ${payload.destinationCountry} ($${payload.totalUSD})`
        )
      );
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

  const openDrilldown = async (overrideFilters = filters, label = t('Đơn hàng theo bộ lọc', 'Filtered orders')) => {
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
      showToast(err.message || t('Không tải được danh sách đơn.', 'Failed to load orders.'), 'error');
    }
  };

  const exportBiCsv = () => {
    if (!data) return;
    const fmtNullable = (v, suffix = '') => (v === null || v === undefined ? t('Chưa có mẫu', 'No sample') : `${v}${suffix}`);
    const dayUnit = t(' ngày', ' days');
    const rows = [
      [t('Báo cáo BI VietBridge Export', 'VietBridge Export BI Report')],
      [
        t('Khoảng ngày', 'Date range (days)'),
        data.filters.days,
        t('Quốc gia', 'Country'),
        data.filters.country,
        t('Danh mục', 'Category'),
        data.filters.category,
        t('Nguồn UTM', 'UTM source'),
        data.filters.utmSource,
        t('Cửa sổ bỏ giỏ (phút)', 'Abandonment window (min)'),
        data.filters.abandonWindowMinutes ?? 30
      ],
      [],
      [t('Chỉ số KPI', 'KPI Metric'), t('Giá trị', 'Value'), t('Cỡ mẫu / Ghi chú', 'Sample Size / Notes')],
      [t('Doanh thu xuất khẩu ròng (USD)', 'Net export revenue (USD)'), data.kpis.totalRevenueUSD, t(`${data.kpis.totalOrders} đơn hợp lệ (sau hoàn tiền)`, `${data.kpis.totalOrders} valid orders (after refunds)`)],
      [t('Số đơn xuất khẩu', 'Export orders'), data.kpis.totalOrders, t('Không tính đơn hủy và thất lạc', 'Excludes cancelled and lost orders')],
      [t('Giá trị đơn TB (USD)', 'Avg order value (USD)'), data.kpis.avgOrderValueUSD, t('AOV theo doanh thu ròng', 'AOV based on net revenue')],
      [t('Thông quan thực đo (giờ)', 'Actual customs clearance (hrs)'), fmtNullable(data.kpis.actualCustomsHours, 'h'), t(`n = ${data.kpis.measuredCustomsOrders ?? 0} đơn đủ mốc customs_clearance → cleared`, `n = ${data.kpis.measuredCustomsOrders ?? 0} orders with customs_clearance → cleared timestamps`)],
      [t('Thông quan ước tính báo giá (giờ)', 'Quoted customs estimate (hrs)'), `${data.kpis.estimatedCustomsHours ?? data.kpis.avgCustomsHours}h`, t('Ước tính lúc đặt', 'Estimated at checkout')],
      [t('Vận chuyển thực đo (ngày)', 'Actual transit time (days)'), fmtNullable(data.kpis.actualTransitDays, dayUnit), t(`n = ${data.kpis.measuredTransitOrders ?? 0} đơn đủ mốc in_transit → delivered`, `n = ${data.kpis.measuredTransitOrders ?? 0} orders with in_transit → delivered timestamps`)],
      [t('Vận chuyển ước tính báo giá (ngày)', 'Quoted transit estimate (days)'), `${data.kpis.estimatedTransitDays ?? data.kpis.avgDeliveryDays}${dayUnit}`, t('Ước tính hãng vận chuyển', 'Carrier estimate')],
      [t('Tỷ lệ bỏ giỏ theo phiên (%)', 'Session cart abandonment rate (%)'), fmtNullable(data.kpis.abandonmentRatePct, '%'), t(`n = ${data.kpis.abandonmentSampleSize ?? 0} phiên chốt (loại ${data.kpis.activeCartSessionsExcluded ?? 0} phiên đang hoạt động)`, `n = ${data.kpis.abandonmentSampleSize ?? 0} closed sessions (excluding ${data.kpis.activeCartSessionsExcluded ?? 0} active)`)],
      [t('Tỷ lệ cước/đơn TB trên cùng tập phiên (%)', 'Avg shipping-to-order ratio on same sessions (%)'), fmtNullable(data.kpis.avgShippingRatioPct, '%'), t(`n = ${data.kpis.shippingQuoteSampleSize ?? 0} phiên có báo giá`, `n = ${data.kpis.shippingQuoteSampleSize ?? 0} quoted sessions`)],
      [],
      [
        t('Mã QG', 'Country Code'),
        t('Quốc gia', 'Country'),
        t('Doanh thu (USD)', 'Revenue (USD)'),
        t('Số đơn', 'Orders'),
        t('Thông quan thực đo (h)', 'Actual Customs (h)'),
        t('Thông quan ước tính (h)', 'Estimated Customs (h)'),
        t('Số đơn đủ mốc TQ', 'Measured Customs Orders'),
        t('Tỷ lệ bỏ giỏ (%)', 'Abandonment Rate (%)'),
        t('Cỡ mẫu phiên bỏ giỏ', 'Abandonment Sample Size')
      ],
      ...(data.worldMap || []).map((c) => [
        c.code,
        countryName(c),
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
    showToast(t('Đã xuất báo cáo BI ra file CSV.', 'Exported BI report to CSV.'));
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
          if (!row) return `${params.name}: ${t('Chưa có đơn xuất khẩu', 'No export orders yet')}`;
          const customsText = row.actualCustomsHours !== null && row.actualCustomsHours !== undefined
            ? `<b>${row.actualCustomsHours}h</b> (${t('thực đo', 'actual')}, n=${row.measuredCustomsOrders})`
            : `<b>${row.estimatedCustomsHours ?? row.avgCustomsHours ?? 0}h</b> (${t('ước tính', 'estimated')})`;
          const abandonText = row.abandonmentRatePct === null || row.abandonmentRatePct === undefined
            ? t('Chưa có mẫu', 'No sample')
            : `<b style="color:#fbbf24">${row.abandonmentRatePct}%</b> (n=${row.abandonmentSampleSize || 0})`;
          return `
            <div style="font-weight:bold;margin-bottom:4px">${countryName(row)} (${row.code})</div>
            <div>${t('Doanh thu (USD)', 'Revenue (USD)')}: <b style="color:#34d399">$${Number(row.revenueUSD || 0).toLocaleString(locale)}</b></div>
            <div>${t('Nội tệ', 'Local currency')}: <b>${row.currencySymbol || ''}${Number(row.revenueLocal || 0).toLocaleString(locale)} (${row.currency || ''})</b></div>
            <div>${t('Số đơn', 'Orders')}: <b>${row.orders || 0}</b> | ${t('Thông quan', 'Customs')}: ${customsText}</div>
            <div>${t('Tỷ lệ bỏ giỏ', 'Abandonment rate')}: ${abandonText}</div>
            <div style="margin-top:4px;font-size:11px;color:#94a3b8">${t('Nhấp vào quốc gia để lọc chéo toàn bộ biểu đồ', 'Click a country to cross-filter all charts')}</div>
          `;
        }
      },
      visualMap: {
        min: 0,
        max: maxRev,
        left: 16,
        bottom: 16,
        text: [t('Doanh thu cao', 'High revenue'), t('Thấp', 'Low')],
        calculable: true,
        inRange: { color: ['#d5f1e3', '#45b28b', '#167758', '#0f3f31'] }
      },
      series: [
        {
          name: t('Doanh thu xuất khẩu (USD)', 'Export revenue (USD)'),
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
  }, [data, filters.country, lang, locale, t, countryName]);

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
            ? t('Chưa có báo giá', 'No quote')
            : `<b>${r.avgShippingRatioPct}%</b> (n=${r.shippingQuoteSessions ?? 0} ${t('phiên có báo giá', 'quoted sessions')})`;
          const abTxt = r.abandonmentRatePct === null || r.abandonmentRatePct === undefined
            ? t('Chưa có mẫu', 'No sample')
            : `<b>${r.abandonmentRatePct}%</b> (${r.abandoned}/${r.sampleSize} ${t('phiên chốt', 'closed sessions')})`;
          return `<b>${countryName(r)} (${r.code})</b><br/>${t('Tỷ lệ cước/đơn TB', 'Avg shipping/order ratio')}: ${shipTxt}<br/>${t('Tỷ lệ bỏ giỏ', 'Abandonment rate')} (${t('cửa sổ', 'window')} ${data?.kpis?.abandonmentWindowMinutes ?? 30}${t('p', 'm')}): ${abTxt}`;
        }
      },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 52, right: 52, top: 38, bottom: 52 },
      xAxis: { type: 'category', data: rows.map((r) => r.code) },
      yAxis: [
        {
          type: 'value',
          name: t('Ship/Đơn %', 'Ship/Order %'),
          nameTextStyle: { align: 'left' },
          max: Math.max(60, Math.ceil(Math.max(50, ...rows.map((r) => r.avgShippingRatioPct || 0)) / 10) * 10 + 10),
          axisLabel: { formatter: '{value}%' }
        },
        {
          type: 'value',
          name: t('Bỏ giỏ %', 'Abandon %'),
          nameTextStyle: { align: 'right' },
          max: 100,
          axisLabel: { formatter: '{value}%' }
        }
      ],
      series: [
        {
          name: t('Tỷ lệ cước / đơn TB (%)', 'Avg shipping / order (%)'),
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
          name: t('Tỷ lệ bỏ giỏ theo phiên (%)', 'Session abandonment rate (%)'),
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
  }, [data, filters.country, lang, t, countryName]);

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
          const title = customsMode === 'country' ? `${countryName(r)} (${r.code})` : `${r.carrierName} (${r.carrier})`;
          const actC = r.actualCustomsHours !== null && r.actualCustomsHours !== undefined
            ? `<b>${r.actualCustomsHours}h</b> (n=${r.measuredCustomsOrders} ${t('đơn đủ mốc', 'measured orders')})`
            : t('Chưa có đơn đủ mốc customs_clearance → cleared', 'No orders with customs_clearance → cleared timestamps');
          const actT = r.actualTransitDays !== null && r.actualTransitDays !== undefined
            ? `<b>${r.actualTransitDays} ${t('ngày', 'days')}</b> (n=${r.measuredTransitOrders} ${t('đơn đủ mốc', 'measured orders')})`
            : t('Chưa có đơn đủ mốc in_transit → delivered', 'No orders with in_transit → delivered timestamps');
          return [
            `<b>${title}</b>`,
            `${t('Thông quan thực đo', 'Actual customs')}: ${actC}`,
            `${t('Thông quan ước tính báo giá', 'Quoted customs estimate')}: <b>${r.estimatedCustomsHours}h</b>${customsMode === 'country' ? ` · SLA: <b>${r.slaCustomsHours}h</b>` : ''}`,
            `${t('Vận chuyển thực đo', 'Actual transit')}: ${actT}`,
            `${t('Vận chuyển ước tính', 'Estimated transit')}: <b>${r.estimatedTransitDays} ${t('ngày', 'days')}</b> (${r.orders} ${t('đơn', 'orders')})`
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
        { type: 'value', name: t('Thông quan (giờ)', 'Customs (hrs)'), nameTextStyle: { align: 'left' } },
        { type: 'value', name: t('Vận chuyển (ngày)', 'Transit (days)'), nameTextStyle: { align: 'right' } }
      ],
      series: [
        {
          name: t('Thông quan thực đo (giờ)', 'Actual customs (hrs)'),
          type: 'bar',
          data: rows.map((r) => r.actualCustomsHours),
          itemStyle: { color: '#167758', borderRadius: [5, 5, 0, 0] }
        },
        {
          name: t('Thông quan ước tính (giờ)', 'Estimated customs (hrs)'),
          type: 'bar',
          data: rows.map((r) => r.estimatedCustomsHours),
          itemStyle: { color: '#94a3b8', borderRadius: [5, 5, 0, 0] }
        },
        ...(customsMode === 'country'
          ? [
              {
                name: t('Mục tiêu SLA (giờ)', 'SLA target (hrs)'),
                type: 'line',
                data: rows.map((r) => r.slaCustomsHours ?? 24),
                lineStyle: { width: 2, type: 'dashed', color: '#475569' },
                itemStyle: { color: '#475569' }
              }
            ]
          : []),
        {
          name: t('Vận chuyển thực đo / ước tính (ngày)', 'Actual / est. transit (days)'),
          type: 'line',
          yAxisIndex: 1,
          smooth: true,
          data: rows.map((r) => r.avgTransitDays),
          lineStyle: { width: 2.5, color: '#f59e0b' },
          itemStyle: { color: '#f59e0b' }
        }
      ]
    };
  }, [data, customsMode, lang, t, countryName]);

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
          return `<b>${t('Kỳ', 'Period')} ${r.period}</b><br/>${t('Doanh thu', 'Revenue')}: <b>$${Number(r.revenueUSD || 0).toLocaleString(locale)}</b><br/>${t('Số đơn', 'Orders')}: <b>${r.orders || 0}</b><br/>AOV: <b>$${Number(r.aovUSD || 0).toLocaleString(locale)}</b>`;
        }
      },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 68, right: 52, top: 38, bottom: 48 },
      xAxis: { type: 'category', data: rows.map((r) => r.period) },
      yAxis: [
        { type: 'value', name: t('Doanh thu ($)', 'Revenue ($)'), nameTextStyle: { align: 'left' }, axisLabel: { formatter: '${value}' } },
        { type: 'value', name: t('Số đơn', 'Orders'), nameTextStyle: { align: 'right' } }
      ],
      series: [
        {
          name: t('Doanh thu xuất khẩu (USD)', 'Export revenue (USD)'),
          type: 'line',
          smooth: true,
          areaStyle: { color: 'rgba(22, 119, 88, 0.16)' },
          lineStyle: { width: 3, color: '#167758' },
          itemStyle: { color: '#167758' },
          data: rows.map((r) => r.revenueUSD)
        },
        {
          name: t('Số đơn hàng', 'Orders'),
          type: 'bar',
          yAxisIndex: 1,
          barMaxWidth: 26,
          itemStyle: { color: '#94a3b8', borderRadius: [4, 4, 0, 0] },
          data: rows.map((r) => r.orders)
        }
      ]
    };
  }, [data, lang, locale, t]);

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
          return `<b>${r.source}</b><br/>${t('Doanh thu', 'Revenue')}: <b>$${Number(r.revenueUSD || 0).toLocaleString(locale)}</b><br/>${t('Số đơn', 'Orders')}: <b>${r.orders || 0}</b><br/>${t('Tỷ lệ chuyển đổi', 'Conversion rate')}: <b>${r.conversionRatePct || 0}%</b>`;
        }
      },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 118, right: 25, top: 20, bottom: 42 },
      xAxis: { type: 'value', axisLabel: { formatter: '${value}' } },
      yAxis: { type: 'category', data: rows.map((r) => r.source).reverse() },
      series: [
        {
          name: t('Doanh thu theo UTM (USD)', 'Revenue by UTM (USD)'),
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
  }, [data, filters.utmSource, lang, locale, t]);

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
    if (String(emailForm.campaignName || '').trim().length < 2) {
      showToast(t('Vui lòng nhập tên chiến dịch (tối thiểu 2 ký tự).', 'Please enter a campaign name (at least 2 characters).'), 'error');
      return;
    }
    if (!emailForm.countries.length) {
      showToast(t('Vui lòng chọn ít nhất 1 thị trường mục tiêu.', 'Please select at least 1 target market.'), 'error');
      return;
    }
    try {
      const res = await apiRequest('/api/marketing/emails/schedule', {
        method: 'POST',
        body: emailForm
      });
      showToast(
        t(
          `Đã lên lịch ${res.createdCount} email theo múi giờ địa phương.`,
          `Scheduled ${res.createdCount} timezone-aware emails.`
        )
      );
      loadEmails();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUpdateCountryTax = async (c, field, rawValue, inputEl) => {
    const isVat = field === 'vatRate';
    const currentDisplay = isVat ? Number(((c.vatRate || 0) * 100).toFixed(1)) : Number(c[field] || 0);
    const trimmed = String(rawValue ?? '').trim();
    if (trimmed === '') {
      if (inputEl) inputEl.value = String(currentDisplay);
      showToast(t('Giá trị không được để trống.', 'Value cannot be empty.'), 'error');
      return;
    }
    const parsedDisplay = Number(trimmed);
    if (!Number.isFinite(parsedDisplay)) {
      if (inputEl) inputEl.value = String(currentDisplay);
      showToast(t('Vui lòng nhập số hợp lệ.', 'Please enter a valid number.'), 'error');
      return;
    }
    if (Math.abs(parsedDisplay - currentDisplay) < 1e-6) return;

    const payloadVal = isVat ? parsedDisplay / 100 : parsedDisplay;
    try {
      const { country } = await apiRequest(`/api/pricing/countries/${c.code}`, {
        method: 'PUT',
        body: { [field]: payloadVal }
      });
      showToast(t(`Đã cập nhật cấu hình ${c.code} (${field})`, `Updated ${c.code} configuration (${field})`));
      setCountriesConfig((rows) => rows.map((row) => row.code === country.code ? country : row));
    } catch (err) {
      if (inputEl) inputEl.value = String(currentDisplay);
      showToast(err.message, 'error');
    }
  };

  const refreshFx = async () => {
    try {
      const data = await apiRequest('/api/pricing/exchange-rates?force=true');
      setFx(data);
      if (data.liveFetchFailed) {
        showToast(
          t('Không kết nối được nguồn tỷ giá trực tiếp; đang giữ tỷ giá dự phòng/cũ.', 'Live FX source unreachable; keeping cached rates.'),
          'info'
        );
      } else {
        showToast(t('Đã cập nhật tỷ giá.', 'Exchange rates refreshed.'));
      }
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUnlockOrRole = async (u, payload) => {
    if (payload.role === 'seller' && u.role !== 'seller' && !payload.shopName && !String(u.shopName || '').trim()) {
      setPromoteSellerTarget(u);
      setPromoteForm({ shopName: '', originProvince: u.originProvince || 'Ha Noi' });
      return;
    }
    if (payload.isActive === false) {
      const ok = await confirm({
        tone: 'danger',
        badge: u.email,
        title: t('Khóa tài khoản này?', 'Suspend this account?'),
        message: t(
          `Tài khoản ${u.name} (${u.role}) sẽ bị đăng xuất và không thể truy cập hệ thống cho đến khi được mở lại.`,
          `${u.name} (${u.role}) will be signed out and blocked from accessing the platform until reactivated.`
        ),
        confirmLabel: t('Khóa tài khoản', 'Suspend account'),
        cancelLabel: t('Hủy', 'Cancel')
      });
      if (!ok) return;
    } else if (payload.role && payload.role !== u.role && !payload.shopName) {
      const ok = await confirm({
        tone: 'warning',
        badge: `${u.role} → ${payload.role}`,
        title: t('Xác nhận đổi vai trò tài khoản?', 'Confirm account role change?'),
        message: t(
          `Bạn muốn chuyển quyền của ${u.email} từ "${u.role}" sang "${payload.role}"?`,
          `Change role for ${u.email} from "${u.role}" to "${payload.role}"?`
        ),
        confirmLabel: t('Đổi vai trò', 'Change role'),
        cancelLabel: t('Hủy', 'Cancel')
      });
      if (!ok) return;
    }
    try {
      await apiRequest(`/api/auth/users/${u._id}`, { method: 'PATCH', body: payload });
      showToast(t(`Đã cập nhật ${u.email}`, `Updated ${u.email}`));
      setPromoteSellerTarget(null);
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
            {liveStatus === 'connected' ? t('Dữ liệu trực tiếp', 'Live data') : t('Chờ kết nối trực tiếp', 'Waiting for live connection')}
          </span>
        )}
      </header>

      {/* Live Incoming WebSocket Feed Banner */}
      {activeTab === 'bi' && liveFeed.length > 0 && (
        <div className="p-3 rounded-xl bg-slate-900 text-slate-100 text-xs flex flex-wrap items-center gap-3">
          <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-semibold">{t('Trực tiếp', 'Live')}</span>
          {liveFeed.slice(0, 2).map((ev, i) => (
            <span key={i} className="font-mono text-slate-300">
              {ev.type === 'order'
                ? t(`Đơn mới ${ev.orderNumber} (${ev.destinationCountry}) $${ev.totalUSD}`, `New order ${ev.orderNumber} (${ev.destinationCountry}) $${ev.totalUSD}`)
                : t(`AN TOÀN [${ev.severity}]: ${ev.action} (${ev.actorEmail})`, `SECURITY [${ev.severity}]: ${ev.action} (${ev.actorEmail})`)}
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
              <Filter className="w-4 h-4 text-brand-600" /> {t('Bộ lọc:', 'Filters:')}
            </span>
            <select
              aria-label={t('Khoảng thời gian', 'Date range')}
              value={filters.days}
              onChange={(e) => setFilters({ ...filters, days: Number(e.target.value) })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold bg-white"
            >
              <option value={30}>{t('30 ngày gần nhất', 'Last 30 days')}</option>
              <option value={90}>{t('90 ngày gần nhất', 'Last 90 days')}</option>
              <option value={180}>{t('6 tháng gần nhất', 'Last 6 months')}</option>
            </select>

            <select
              aria-label={t('Lọc theo quốc gia', 'Filter by country')}
              value={filters.country}
              onChange={(e) => setFilters({ ...filters, country: e.target.value })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold bg-white"
            >
              <option value="all">{t(`Tất cả ${data?.worldMap?.length || ''} thị trường`, `All ${data?.worldMap?.length || ''} markets`)}</option>
              {data?.worldMap?.map((c) => (
                <option key={c.code} value={c.code}>{c.code} — {countryName(c)}</option>
              ))}
            </select>

            <select
              aria-label={t('Lọc theo danh mục', 'Filter by category')}
              value={filters.category}
              onChange={(e) => setFilters({ ...filters, category: e.target.value })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold bg-white"
            >
              <option value="all">{t('Tất cả danh mục', 'All categories')}</option>
              <option value="handicrafts">{t('Mây tre & Thủ công', 'Rattan & Handicrafts')}</option>
              <option value="ceramics">{t('Gốm sứ mỹ nghệ', 'Fine Ceramics')}</option>
              <option value="coffee_tea">{t('Cà phê & Trà đặc sản', 'Specialty Coffee & Tea')}</option>
              <option value="silk_textiles">{t('Lụa & Thổ cẩm', 'Silk & Textiles')}</option>
            </select>

            <select
              aria-label={t('Lọc theo kênh UTM', 'Filter by UTM source')}
              value={filters.utmSource}
              onChange={(e) => setFilters({ ...filters, utmSource: e.target.value })}
              className="border border-slate-300 rounded-lg px-2.5 py-1.5 font-semibold bg-white"
            >
              <option value="all">{t('Tất cả kênh UTM', 'All UTM sources')}</option>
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
                <X className="w-3.5 h-3.5" /> {t('Xóa lọc chéo', 'Clear filters')}
              </button>
            )}

            <button
              onClick={exportBiCsv}
              className="ml-auto px-3 py-1.5 rounded-lg border border-slate-300 text-slate-800 hover:bg-slate-50 font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileDown className="w-3.5 h-3.5" /> {t('Xuất CSV', 'Export CSV')}
            </button>
            <button
              onClick={() => {
                const countryLbl = filters.country === 'all' ? t('Tất cả thị trường', 'All markets') : filters.country;
                const catMap = {
                  all: t('Tất cả danh mục', 'All categories'),
                  handicrafts: t('Mây tre & Thủ công', 'Rattan & Handicrafts'),
                  ceramics: t('Gốm sứ mỹ nghệ', 'Fine Ceramics'),
                  coffee_tea: t('Cà phê & Trà đặc sản', 'Specialty Coffee & Tea'),
                  silk_textiles: t('Lụa & Thổ cẩm', 'Silk & Textiles')
                };
                const catLbl = catMap[filters.category] || filters.category;
                const utmLbl = filters.utmSource === 'all' ? t('Tất cả UTM', 'All UTM') : filters.utmSource;
                openDrilldown(
                  filters,
                  t(
                    `Đơn hàng (${countryLbl} · ${catLbl} · ${utmLbl})`,
                    `Orders (${countryLbl} · ${catLbl} · ${utmLbl})`
                  )
                );
              }}
              className="portal-primary !min-h-8 !py-1.5 !px-3.5 !text-xs whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5" /> {t('Xem đơn hàng', 'View orders')}
            </button>
            <button onClick={loadDashboard} aria-label={t('Tải lại dữ liệu BI', 'Reload BI data')} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100">
              <RefreshCw className={`w-4 h-4 text-slate-600 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {data && (
            <Suspense fallback={<p role="status">{t('Đang tải biểu đồ…', 'Loading charts…')}</p>}>
              {/* 6 KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">{t('Doanh thu xuất khẩu', 'Export revenue')}</div>
                  <div className="text-xl font-semibold text-[#1d4d3a] mt-1.5 tabular-nums">
                    ${Number(data.kpis.totalRevenueUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {t('Ròng sau hoàn tiền', 'Net after refunds')}
                  </div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">{t('Đơn xuất khẩu', 'Export orders')}</div>
                  <div className="text-xl font-semibold text-slate-900 mt-1.5 tabular-nums">{data.kpis.totalOrders}</div>
                  <div className="text-xs text-slate-500 mt-1">
                    {t('Không tính đơn hủy & thất lạc', 'Excludes cancelled & lost')}
                  </div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">{t('Giá trị đơn TB (AOV)', 'Avg order value (AOV)')}</div>
                  <div className="text-xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                    ${Number(data.kpis.avgOrderValueUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {t('Tính theo doanh thu ròng', 'Based on net revenue')}
                  </div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">{t('Thông quan TB', 'Avg customs time')}</div>
                  <div className="text-xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                    {data.kpis.actualCustomsHours !== null && data.kpis.actualCustomsHours !== undefined
                      ? `${data.kpis.actualCustomsHours}h`
                      : `${data.kpis.estimatedCustomsHours ?? data.kpis.avgCustomsHours}h`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {data.kpis.measuredCustomsOrders > 0
                      ? t(
                          `Thực đo (n=${data.kpis.measuredCustomsOrders}) · Ước tính ${data.kpis.estimatedCustomsHours}h`,
                          `Actual (n=${data.kpis.measuredCustomsOrders}) · Est. ${data.kpis.estimatedCustomsHours}h`
                        )
                      : t('Ước tính báo giá', 'Quoted estimate')}
                  </div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">{t('Vận chuyển TB', 'Avg transit time')}</div>
                  <div className="text-xl font-semibold text-slate-900 mt-1.5 tabular-nums">
                    {data.kpis.actualTransitDays !== null && data.kpis.actualTransitDays !== undefined
                      ? `${data.kpis.actualTransitDays} ${t('ngày', 'days')}`
                      : `${data.kpis.estimatedTransitDays ?? data.kpis.avgDeliveryDays} ${t('ngày', 'days')}`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {data.kpis.measuredTransitOrders > 0
                      ? t(
                          `Thực đo (n=${data.kpis.measuredTransitOrders}) · Ước tính ${data.kpis.estimatedTransitDays} ngày`,
                          `Actual (n=${data.kpis.measuredTransitOrders}) · Est. ${data.kpis.estimatedTransitDays} days`
                        )
                      : t('Ước tính hãng vận chuyển', 'Carrier estimate')}
                  </div>
                </div>
                <div className="card-glass p-4">
                  <div className="text-xs font-medium text-slate-500">
                    {t(
                      `Tỷ lệ bỏ giỏ (${data.kpis.abandonmentWindowMinutes ?? 30}p)`,
                      `Abandonment (${data.kpis.abandonmentWindowMinutes ?? 30}m)`
                    )}
                  </div>
                  <div className="text-xl font-semibold text-rose-700 mt-1.5 tabular-nums">
                    {data.kpis.abandonmentRatePct === null || data.kpis.abandonmentRatePct === undefined
                      ? t('Chưa có mẫu', 'No sample')
                      : `${data.kpis.abandonmentRatePct}%`}
                  </div>
                  <div className="text-xs text-slate-500 mt-1 tabular-nums">
                    {data.kpis.abandonmentSampleSize ?? 0} {t('phiên', 'sessions')} · {t('Cước/đơn:', 'Ship/order:')}{' '}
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
                      {t('1. Bản đồ doanh thu xuất khẩu theo quốc gia & nội tệ', '1. Export Revenue Map by Country & Local Currency')}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {t(
                        'Di chuột để xem doanh thu USD và nội tệ; nhấp bất kỳ thị trường nào để lọc chéo toàn bộ biểu đồ.',
                        'Hover to view USD and local revenue; click any market to cross-filter all charts.'
                      )}
                    </p>
                  </div>
                  {filters.country !== 'all' && (
                    <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-medium">
                      {t(`Đang lọc thị trường: ${filters.country}`, `Filtered market: ${filters.country}`)}
                    </span>
                  )}
                </div>
                <EChartBox option={worldMapOption} height={360} onChartClick={handleMapClick} />
              </div>

              {/* CHARTS 2 & 3 */}
              <div className="grid lg:grid-cols-2 gap-6 min-w-0">
                <div className="card-glass p-5 min-w-0 overflow-hidden">
                  <h2 className="font-semibold text-slate-900 text-sm mb-1">
                    {t('2. Tác động của phí vận chuyển quốc tế tới tỷ lệ bỏ giỏ theo quốc gia', '2. Shipping Cost Impact on Cart Abandonment by Country')}
                  </h2>
                  <p className="text-xs text-slate-500 mb-3">
                    {t(
                      `Đo theo phiên chốt (cửa sổ ${data.kpis.abandonmentWindowMinutes ?? 30} phút, loại phiên đang hoạt động) — nhấp vào cột để lọc.`,
                      `Measured on closed sessions (${data.kpis.abandonmentWindowMinutes ?? 30}-min window, excluding active carts) — click a bar to filter.`
                    )}
                  </p>
                  <EChartBox option={abandonmentOption} height={300} onChartClick={handleAbandonClick} />
                </div>

                <div className="card-glass p-5 min-w-0 overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
                    <h2 className="font-semibold text-slate-900 text-sm">
                      {t('3. Thời gian thông quan (giờ) & vận chuyển (ngày)', '3. Customs Clearance (hrs) & Transit Time (days)')}
                    </h2>
                    <div className="inline-flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
                      <button
                        onClick={() => setCustomsMode('country')}
                        className={`px-2.5 py-1 rounded-md whitespace-nowrap ${customsMode === 'country' ? 'bg-white shadow-xs text-[#1d4d3a] font-semibold' : 'text-slate-600'}`}
                      >
                        {t('Theo quốc gia', 'By country')}
                      </button>
                      <button
                        onClick={() => setCustomsMode('carrier')}
                        className={`px-2.5 py-1 rounded-md whitespace-nowrap ${customsMode === 'carrier' ? 'bg-white shadow-xs text-[#1d4d3a] font-semibold' : 'text-slate-600'}`}
                      >
                        {t('Theo hãng', 'By carrier')}
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-500 mb-3">
                    {t(
                      'Tách rõ thời gian thực đo từ mốc timeline (thông quan và vận chuyển), ước tính báo giá và mục tiêu SLA.',
                      'Separates actual timeline measurements (customs and transit) from quoted estimates and SLA targets.'
                    )}
                  </p>
                  <EChartBox option={customsOption} height={300} />
                </div>
              </div>

              {/* CHARTS 4 & 5 */}
              <div className="grid lg:grid-cols-2 gap-6 min-w-0">
                <div className="card-glass p-5 min-w-0 overflow-hidden flex flex-col">
                  <h2 className="font-semibold text-slate-900 text-sm mb-1">
                    {t('4. Xu hướng doanh thu & sản lượng đơn xuất khẩu theo thời gian', '4. Export Revenue & Order Volume Trend')}
                  </h2>
                  <p className="text-xs text-slate-500 mb-3">
                    {t('Biến động doanh thu (USD) và số đơn hợp lệ theo kỳ đã chọn.', 'Revenue (USD) and valid order volume across the selected timeframe.')}
                  </p>
                  <div className="my-auto">
                    <EChartBox option={trendOption} height={280} />
                  </div>
                </div>

                <div className="card-glass p-5 min-w-0 overflow-hidden flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="font-semibold text-slate-900 text-sm mb-1">
                      {t('5. Phân bổ kênh tiếp thị UTM & hiệu quả Email theo múi giờ', '5. UTM Channel Attribution & Timezone Email Performance')}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {t('Nhấp vào thanh nguồn UTM để lọc chéo toàn bộ bảng điều khiển theo kênh truy cập.', 'Click any UTM source bar to cross-filter the dashboard by acquisition channel.')}
                    </p>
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
                        <div className="font-semibold leading-snug">
                          {ep.isTimezoneOptimized ? t('Tối ưu múi giờ (09:30)', 'Timezone-optimized (09:30)') : t('Gửi đồng loạt (VN)', 'Batch send (VN time)')}
                        </div>
                        <div className="mt-1 flex justify-between tabular-nums">
                          <span>{t('Tỷ lệ mở:', 'Open rate:')} <strong>{ep.openRatePct}%</strong></span>
                          <span>{t('Tỷ lệ bấm:', 'Click rate:')} <strong>{ep.clickRatePct}%</strong></span>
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
                    {t('Giám sát an toàn vận hành & chống gian lận', 'Security & Anti-Fraud Operations Monitor')}
                  </h2>
                  <span className="text-xs text-slate-500">
                    {t(
                      'Theo dõi bất thường thanh toán, đăng nhập, hủy đơn và truy cập tự động',
                      'Tracks payment anomalies, suspicious logins, unusual cancellations, and automated traffic'
                    )}
                  </span>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
                  <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200/80">
                    <div className="text-xs text-rose-800 font-medium">{t('Cảnh báo thanh toán bất thường', 'Payment integrity alerts')}</div>
                    <div className="text-2xl font-semibold text-rose-900 mt-1 tabular-nums">
                      {data.securityMonitor.paymentTamperAttempts}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80">
                    <div className="text-xs text-amber-900 font-medium">{t('Cảnh báo đăng nhập bất thường', 'Suspicious login alerts')}</div>
                    <div className="text-2xl font-semibold text-amber-950 mt-1 tabular-nums">
                      {data.securityMonitor.authAnomalyAlerts}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-600 font-medium">{t('Click Bot UTM nghi ngờ', 'Suspicious UTM bot clicks')}</div>
                    <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {data.securityMonitor.suspiciousBotClicks}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-600 font-medium">{t('Click ảo Affiliate', 'Affiliate click fraud')}</div>
                    <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {data.securityMonitor.affiliateFraudAttempts || 0}
                    </div>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-xs text-slate-600 font-medium">{t('Tỷ lệ hủy đơn', 'Cancellation rate')}</div>
                    <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">
                      {data.securityMonitor.cancellationRatePct}% ({data.securityMonitor.cancelledOrdersCount})
                    </div>
                  </div>
                </div>

                <div className="w-full overflow-x-auto max-h-72 border border-slate-200 rounded-xl">
                  <table className="w-full min-w-[780px] text-left text-xs">
                    <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-slate-600 font-medium">
                      <tr>
                        <th className="p-2.5">{t('Mức độ', 'Severity')}</th>
                        <th className="p-2.5">{t('Tài khoản', 'Account')}</th>
                        <th className="p-2.5">{t('IP / Quốc gia', 'IP / Country')}</th>
                        <th className="p-2.5">{t('Sự kiện & Chi tiết', 'Event & Summary')}</th>
                        <th className="p-2.5 whitespace-nowrap">{t('Thời gian', 'Timestamp')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.securityMonitor.recentAudits?.map((a, idx) => {
                        const sevMeta =
                          a.severity === 'critical'
                            ? [t('Nghiêm trọng', 'Critical'), 'bg-rose-100 text-rose-800']
                            : a.severity === 'warn'
                            ? [t('Cảnh báo', 'Warning'), 'bg-amber-100 text-amber-800']
                            : [t('Thông tin', 'Info'), 'bg-emerald-100 text-emerald-800'];
                        const d = a.details && typeof a.details === 'object' ? a.details : {};
                        const summaryParts = [];
                        if (a.resource) summaryParts.push(a.resource);
                        const claimedUSD = d.clientClaimedTotalUSD ?? d.clientClaimedUSD;
                        const serverUSD = d.serverAuthoritativeUSD ?? d.serverCalculatedUSD;
                        if (claimedUSD !== undefined && serverUSD !== undefined) {
                          summaryParts.push(
                            `${t('Gửi lên', 'Claimed')} $${Number(claimedUSD).toFixed(2)} ≠ ${t('Hệ thống', 'Server')} $${Number(serverUSD).toFixed(2)}`
                          );
                        }
                        if (d.status) summaryParts.push(`${t('Trạng thái', 'Status')}: ${d.status}`);
                        if (d.role) summaryParts.push(`${t('Vai trò', 'Role')}: ${d.role}`);
                        if (d.actualRole && Array.isArray(d.requiredRoles)) {
                          summaryParts.push(`${d.actualRole} → ${d.requiredRoles.join('/')}`);
                        }
                        if (d.failedAttempts !== undefined) {
                          summaryParts.push(
                            t(
                              `${d.failedAttempts} lần sai${d.lockedMinutes ? `, khóa ${d.lockedMinutes} phút` : ''}`,
                              `${d.failedAttempts} failed attempts${d.lockedMinutes ? `, locked ${d.lockedMinutes}m` : ''}`
                            )
                          );
                        } else if (d.attempt !== undefined) {
                          summaryParts.push(t(`Lần thử #${d.attempt}`, `Attempt #${d.attempt}`));
                        }
                        if (d.clicksIn2Min !== undefined) {
                          summaryParts.push(t(`${d.clicksIn2Min} lượt nhấp/2 phút`, `${d.clicksIn2Min} clicks/2m`));
                        }
                        if (d.partnerCode && d.recentClicks10m !== undefined) {
                          summaryParts.push(`${d.partnerCode}: ${t(`${d.recentClicks10m} nhấp/10 phút`, `${d.recentClicks10m} clicks/10m`)}`);
                        }
                        if (d.amountUSD !== undefined) summaryParts.push(`$${Number(d.amountUSD).toFixed(2)}`);
                        if (d.recentCancels24h !== undefined) {
                          summaryParts.push(t(`${d.recentCancels24h} đơn hủy/24h`, `${d.recentCancels24h} cancels/24h`));
                        }
                        if (d.deMinimisUSD !== undefined) summaryParts.push(`De Minimis $${d.deMinimisUSD}`);
                        if (d.batchCount !== undefined) summaryParts.push(t(`${d.batchCount} chứng từ`, `${d.batchCount} docs`));
                        if (d.reason) summaryParts.push(`${t('Lý do', 'Reason')}: ${d.reason}`);
                        if (d.reviewNote) summaryParts.push(d.reviewNote);
                        else if (d.note) summaryParts.push(d.note);
                        const summaryText = summaryParts.join(' · ') || '—';
                        return (
                          <tr key={a._id || idx} className="hover:bg-slate-50">
                            <td className="p-2.5 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-full font-medium text-xs ${sevMeta[1]}`}>
                                {sevMeta[0]}
                              </span>
                            </td>
                            <td className="p-2.5 text-slate-700 max-w-[190px] truncate" title={`${a.actorEmail || '—'} (${a.actorRole || '—'})`}>
                              <div className="font-medium text-slate-900 truncate">{a.actorEmail || t('Hệ thống', 'System')}</div>
                              <div className="text-[11px] text-slate-500">{a.actorRole || 'system'}</div>
                            </td>
                            <td className="p-2.5 font-mono text-slate-600 whitespace-nowrap">
                              {a.ip || '—'} · {a.country || '—'}
                            </td>
                            <td className="p-2.5 text-slate-600 max-w-[260px]">
                              <div className="font-mono text-[11px] font-semibold text-slate-900 truncate">{a.action}</div>
                              <div className="truncate text-slate-600" title={summaryText}>{summaryText}</div>
                            </td>
                            <td className="p-2.5 text-slate-500 whitespace-nowrap tabular-nums">
                              {new Date(a.createdAt).toLocaleString(locale)}
                            </td>
                          </tr>
                        );
                      })}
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
              <Clock className="w-4 h-4 text-[#1d4d3a]" /> {t('Đồng hồ địa phương các thị trường mục tiêu & khung giờ gửi 09:30 tối ưu', 'Target Market Local Clocks & Optimal 09:30 Send Window')}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {emailData.timezoneClocks?.map((c) => (
                <div key={c.code} className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="font-bold text-slate-900">{c.code} — {cfgCountryName(c)}</div>
                  <div className="text-[11px] text-slate-500">{c.timezone}</div>
                  <div className="font-mono font-bold text-brand-700 mt-1">{c.currentLocalTime}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Schedule New Timezone Campaign */}
          <form onSubmit={handleScheduleEmails} className="card-glass p-5 space-y-4">
            <h2 className="font-semibold text-slate-900 text-sm flex items-center gap-2">
              <Send className="w-4 h-4 text-[#1d4d3a]" /> {t('Lên lịch chiến dịch Email theo múi giờ khách hàng', 'Schedule Timezone-Aware Email Campaign')}
            </h2>
            <div className="grid sm:grid-cols-4 gap-3 text-xs">
              <input
                aria-label={t('Tên chiến dịch', 'Campaign name')}
                required
                minLength={2}
                value={emailForm.campaignName}
                onChange={(e) => setEmailForm({ ...emailForm, campaignName: e.target.value })}
                placeholder={t('Tên chiến dịch', 'Campaign name')}
                className="border border-slate-300 rounded-lg px-3 py-2 sm:col-span-2"
              />
              <select
                aria-label={t('Loại chiến dịch email', 'Email campaign trigger')}
                value={emailForm.triggerType}
                onChange={(e) => setEmailForm({ ...emailForm, triggerType: e.target.value })}
                className="border border-slate-300 rounded-lg px-3 py-2 font-semibold"
              >
                <option value="cart_recovery">{t('Nhắc giỏ hàng bị bỏ quên', 'Abandoned cart recovery')}</option>
                <option value="seasonal_promo">{t('Giới thiệu sản phẩm theo mùa', 'Seasonal product promotion')}</option>
              </select>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white">
                  <span className="text-slate-500">{t('Giờ', 'Hour')}</span>
                  <input
                    type="number"
                    min={0}
                    max={23}
                    value={emailForm.targetLocalHour}
                    onChange={(e) => setEmailForm({ ...emailForm, targetLocalHour: Number(e.target.value) })}
                    className="w-full text-center font-mono outline-none"
                    aria-label={t('Giờ địa phương', 'Local hour')}
                  />
                </label>
                <label className="flex items-center gap-1.5 flex-1 border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white">
                  <span className="text-slate-500">{t('Phút', 'Min')}</span>
                  <input
                    type="number"
                    min={0}
                    max={59}
                    value={emailForm.targetLocalMinute}
                    onChange={(e) => setEmailForm({ ...emailForm, targetLocalMinute: Number(e.target.value) })}
                    className="w-full text-center font-mono outline-none"
                    aria-label={t('Phút địa phương', 'Local minute')}
                  />
                </label>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-medium text-slate-600">{t('Thị trường mục tiêu:', 'Target markets:')}</span>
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
                {t('Lên lịch chiến dịch', 'Schedule campaign')}
              </button>
            </div>
          </form>

          {/* Scheduled & Sent Queue */}
          <div className="card-glass overflow-x-auto">
            <div className="border-b border-slate-100 px-3 py-2 text-[11px] text-slate-500">
              {t(
                'Trạng thái phản ánh tiến độ xử lý của bộ lập lịch nội bộ theo múi giờ người nhận.',
                'Statuses reflect internal timezone scheduler queue state.'
              )}
            </div>
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="p-3">{t('Người nhận / Chiến dịch', 'Recipient / Campaign')}</th>
                  <th className="p-3">{t('Múi giờ khách hàng', 'Recipient timezone')}</th>
                  <th className="p-3">{t('Giờ địa phương → UTC', 'Local time → UTC')}</th>
                  <th className="p-3">{t('Trạng thái lịch gửi', 'Queue status')}</th>
                  <th className="p-3">{t('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginateList(emailData.emails || [], emailPage, 15).items.map((em) => (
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
                          scheduled: [t('Đã lên lịch', 'Scheduled'), 'bg-sky-100 text-sky-800'],
                          sent: [t('Đã xử lý gửi', 'Processed'), 'bg-slate-100 text-slate-800'],
                          opened: [t('Ghi nhận mở', 'Open logged'), 'bg-amber-100 text-amber-800'],
                          clicked: [t('Ghi nhận nhấp', 'Click logged'), 'bg-emerald-100 text-emerald-800'],
                          cancelled: [t('Đã hủy lịch', 'Cancelled'), 'bg-rose-100 text-rose-800']
                        };
                        const [lbl, cls] = emailStatusMap[em.status] || [em.status, 'bg-slate-100 text-slate-700'];
                        return <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${cls}`}>{lbl}</span>;
                      })()}
                    </td>
                    <td className="p-3 space-x-2 whitespace-nowrap">
                      <button type="button" onClick={() => setPreviewEmail(em)} className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 font-semibold">
                        {t('Xem nội dung', 'Preview')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination
              page={emailPage}
              pageSize={15}
              total={(emailData.emails || []).length}
              setPage={setEmailPage}
              unitVi="email"
              unitEn="emails"
              className="border-t border-slate-100 p-3"
            />
          </div>

          <VoucherManagerPanel />
          <AffiliateManagerPanel />
        </div>
      )}

      {/* ==================== TAB 3: TAX/FX & ACCOUNT ROLES ==================== */}
      {activeTab === 'seo_ops' && (
        <div className="space-y-6">
          {/* Live Exchange Rates + Country Duty/De Minimis Table */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 card-glass p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-900 text-sm">{t('Tỷ giá hối đoái', 'Exchange Rates')}</h2>
                <button
                  onClick={refreshFx}
                  className="px-3 py-1 rounded-lg bg-brand-600 text-white text-xs font-bold"
                >
                  {t('Làm mới tỷ giá', 'Refresh rates')}
                </button>
              </div>
              <div className="text-xs text-slate-500">
                {t('Nguồn:', 'Source:')} {fx?.source} • {t('Cập nhật:', 'Updated:')} {fx?.fetchedAt ? new Date(fx.fetchedAt).toLocaleString(locale) : '-'}
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {fx?.rates &&
                  Object.entries(fx.rates).map(([code, rate]) => (
                    <div key={code} className="p-2 rounded-lg bg-slate-50 border border-slate-200 flex justify-between font-mono">
                      <span className="font-bold">{code}</span>
                      <span>{Number(rate).toLocaleString(locale)}</span>
                    </div>
                  ))}
              </div>
            </div>

            <div className="lg:col-span-7 card-glass p-5 space-y-3 overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-slate-900 text-sm">
                  {t(
                    `Cấu hình thuế & ngưỡng De Minimis (${countriesConfig.length} thị trường)`,
                    `Tax & De Minimis Configuration (${countriesConfig.length} markets)`
                  )}
                </h2>
                <span className="text-xs text-slate-500">{t('Tự động lưu khi rời ô nhập', 'Auto-saves on blur')}</span>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b text-slate-500">
                  <tr>
                    <th className="p-2">{t('Quốc gia', 'Country')}</th>
                    <th className="p-2">De Minimis ($)</th>
                    <th className="p-2">VAT/GST (%)</th>
                    <th className="p-2">{t('Miễn phí ship ($)', 'Free shipping ($)')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {countriesConfig.map((c) => (
                    <tr key={c.code}>
                      <td className="p-2 font-bold">{c.code} — {cfgCountryName(c)}</td>
                      <td className="p-2">
                        <input
                          aria-label={`${c.code} De Minimis ($)`}
                          type="number"
                          min="0"
                          max="100000"
                          defaultValue={c.deMinimisUSD}
                          onBlur={(e) => handleUpdateCountryTax(c, 'deMinimisUSD', e.target.value, e.target)}
                          className="w-20 border rounded px-1.5 py-0.5 font-mono"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`${c.code} VAT/GST (%)`}
                          type="number"
                          step="0.5"
                          min="0"
                          max="100"
                          defaultValue={Number(((c.vatRate || 0) * 100).toFixed(1))}
                          onBlur={(e) => handleUpdateCountryTax(c, 'vatRate', e.target.value, e.target)}
                          className="w-16 border rounded px-1.5 py-0.5 font-mono"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          aria-label={`${c.code} ${t('Miễn phí ship ($)', 'Free shipping ($)')}`}
                          type="number"
                          min="0"
                          max="100000"
                          defaultValue={c.freeShippingThresholdUSD}
                          onBlur={(e) => handleUpdateCountryTax(c, 'freeShippingThresholdUSD', e.target.value, e.target)}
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
              <h2 className="font-semibold text-slate-900 text-sm">
                {t(
                  `Quản lý tài khoản & Phân quyền (${usersList.length} tài khoản)`,
                  `Account & Role Management (${usersList.length} accounts)`
                )}
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  aria-label={t('Tìm tài khoản theo tên hoặc email', 'Search account by name or email')}
                  value={userSearch}
                  onChange={(e) => { setUsersPage(1); setUserSearch(e.target.value); }}
                  placeholder={t('Tìm tên hoặc email…', 'Search name or email…')}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                />
                <select
                  aria-label={t('Lọc vai trò', 'Filter by role')}
                  value={userRoleFilter}
                  onChange={(e) => { setUsersPage(1); setUserRoleFilter(e.target.value); }}
                  className="border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold"
                >
                  <option value="all">{t('Mọi vai trò', 'All roles')}</option>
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
                  <th className="p-2.5">{t('Họ tên / Email', 'Name / Email')}</th>
                  <th className="p-2.5">{t('Vai trò', 'Role')}</th>
                  <th className="p-2.5">{t('Quốc gia / Múi giờ', 'Country / Timezone')}</th>
                  <th className="p-2.5">{t('Trạng thái bảo mật', 'Security status')}</th>
                  <th className="p-2.5">{t('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(() => {
                  const filteredUsers = usersList
                    .filter((u) => userRoleFilter === 'all' || u.role === userRoleFilter)
                    .filter((u) => !userSearch.trim() || `${u.name} ${u.email}`.toLowerCase().includes(userSearch.trim().toLowerCase()));
                  return paginateList(filteredUsers, usersPage, 10).items.map((u) => {
                    const isSelf = String(u._id) === String(user?._id || user?.id);
                    return (
                      <tr key={u._id} className={u.isActive === false ? 'bg-rose-50/40' : ''}>
                        <td className="p-2.5">
                          <div className="font-semibold text-slate-900">{u.name} {isSelf && <span className="text-xs text-[#1d4d3a]">{t('(Bạn)', '(You)')}</span>}</div>
                          <div className="text-slate-500 font-mono">{u.email}</div>
                        </td>
                        <td className="p-2.5">
                          <select
                            aria-label={`${t('Vai trò của', 'Role for')} ${u.email}`}
                            disabled={isSelf || u.approvalStatus === 'pending'}
                            title={u.approvalStatus === 'pending' ? t('Hãy duyệt hồ sơ tại Kiểm duyệt', 'Review application in Moderation') : undefined}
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
                            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold">{t('Đã khóa', 'Suspended')}</span>
                          ) : u.approvalStatus === 'pending' ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">{t('Chờ duyệt', 'Pending approval')}</span>
                          ) : u.approvalStatus === 'rejected' ? (
                            <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-bold">{t('Từ chối', 'Rejected')}</span>
                          ) : u.failedLoginAttempts > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleUnlockOrRole(u, { unlock: true })}
                              className="px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-bold"
                            >
                              {t(`Mở khóa (${u.failedLoginAttempts} lỗi)`, `Unlock (${u.failedLoginAttempts} failed)`)}
                            </button>
                          ) : (
                            <span className="text-emerald-700 font-semibold">{t('Bình thường', 'Normal')}</span>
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
                              {u.isActive === false ? t('Mở lại', 'Reactivate') : t('Khóa TK', 'Suspend')}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
            <TablePagination
              page={usersPage}
              pageSize={10}
              total={usersList
                .filter((u) => userRoleFilter === 'all' || u.role === userRoleFilter)
                .filter((u) => !userSearch.trim() || `${u.name} ${u.email}`.toLowerCase().includes(userSearch.trim().toLowerCase())).length}
              setPage={setUsersPage}
              unitVi="tài khoản"
              unitEn="accounts"
              className="pt-2"
            />
          </div>
        </div>
      )}

      {/* DRILL-DOWN MODAL */}
      {drilldown.open && (
        <ModalDialog onClose={() => setDrilldown((value) => ({ ...value, open: false }))}
          aria-labelledby="admin-order-details" className="portal-modal portal-modal-drawer max-w-2xl">
          <div className="space-y-4 p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-xs font-bold text-brand-700 uppercase">{t('Chi tiết đơn hàng (Drill-Down)', 'Order Details (Drill-Down)')}</div>
                <h2 id="admin-order-details" className="text-lg font-semibold text-slate-900">{drilldown.label}</h2>
              </div>
              <button type="button" data-initial-focus onClick={() => setDrilldown((value) => ({ ...value, open: false }))} aria-label={t('Đóng', 'Close')} className="p-2 rounded-lg hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            {drilldown.loading ? (
              <div className="text-slate-500 text-sm">{t('Đang tải danh sách đơn xuất khẩu phù hợp…', 'Loading matching export orders…')}</div>
            ) : drilldown.orders.length === 0 ? (
              <div className="text-slate-500 text-sm">{t('Không có đơn hàng nào trong bộ lọc này.', 'No orders match this filter.')}</div>
            ) : (
              <div className="space-y-2.5">
                {drilldown.orders.map((o) => {
                  const docNum = o.documentNumber || `INV-${o.orderNumber.replace(/^VB-/, '')}`;
                  const localDecimals = ['VND', 'JPY', 'KRW'].includes(o.currency) ? 0 : 2;
                  const localFormatted = Number(o.totalLocal || 0).toLocaleString('en-US', {
                    minimumFractionDigits: localDecimals,
                    maximumFractionDigits: localDecimals
                  });
                  return (
                    <div key={o._id} className="p-3.5 rounded-xl border border-slate-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-slate-900">
                          {o.orderNumber} • {o.destinationCountry} ({o.carrier})
                        </div>
                        <div className="text-slate-500 truncate">
                          {o.buyerName} • UTM: {o.utm?.source} • {t('Thông quan ước tính:', 'Est. customs:')} {o.customsHours}h
                        </div>
                      </div>
                      <div className="sm:text-right shrink-0 space-y-0.5">
                        {Number(o.refundedUSD || 0) > 0 ? (
                          <>
                            <div className="font-semibold text-[#1d4d3a] tabular-nums">
                              {t('Đã thu', 'Collected')} ${Number(o.totalUSD || 0).toFixed(2)} ·{' '}
                              <span className="text-rose-700">{t('Đã hoàn', 'Refunded')} ${Number(o.refundedUSD).toFixed(2)}</span> ·{' '}
                              {t('Còn', 'Net')} ${Number(o.netUSD ?? Math.max(0, o.totalUSD - o.refundedUSD)).toFixed(2)}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              ({localFormatted} {o.currency})
                            </div>
                          </>
                        ) : (
                          <div className="font-semibold text-[#1d4d3a] tabular-nums">
                            {t('Đã thu', 'Collected')} ${Number(o.totalUSD || 0).toFixed(2)} ({localFormatted} {o.currency})
                          </div>
                        )}
                        {o.status !== 'cancelled' && !['failed','pending'].includes(o.postCheckout?.documentStatus) && <a href={`/api/documents/${docNum}/pdf`} className="text-brand-600 font-bold hover:underline inline-flex items-center gap-1">
                          <FileDown className="w-3 h-3" /> {docNum}.pdf
                        </a>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ModalDialog>
      )}

      {/* EMAIL HTML PREVIEW MODAL */}
      {previewEmail && (
        <ModalDialog onClose={() => setPreviewEmail(null)} aria-labelledby="admin-email-preview" className="portal-modal max-w-2xl">
          <div className="space-y-4 p-4 sm:p-6">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <div className="text-xs font-bold text-brand-700">{previewEmail.timezone} • {previewEmail.scheduledLocalDisplay}</div>
                <h2 id="admin-email-preview" className="font-semibold text-slate-900">{previewEmail.subject}</h2>
              </div>
              <button type="button" data-initial-focus aria-label={t('Đóng xem trước email', 'Close email preview')} onClick={() => setPreviewEmail(null)} className="p-1.5 rounded-lg hover:bg-slate-100"><X className="w-5 h-5" aria-hidden="true" /></button>
            </div>
            <div dangerouslySetInnerHTML={{ __html: previewEmail.htmlBody }} />
          </div>
        </ModalDialog>
      )}

      {/* PROMOTE TO SELLER MODAL */}
      {promoteSellerTarget && (
        <ModalDialog onClose={() => setPromoteSellerTarget(null)} aria-labelledby="promote-seller-title" className="portal-modal max-w-md">
          <form
            className="space-y-4 p-4 text-xs sm:p-6"
            onSubmit={(e) => {
              e.preventDefault();
              handleUnlockOrRole(promoteSellerTarget, {
                role: 'seller',
                shopName: promoteForm.shopName.trim(),
                originProvince: promoteForm.originProvince.trim() || 'Vietnam'
              });
            }}
          >
            <div className="space-y-1">
              <h2 id="promote-seller-title" className="text-base font-semibold text-slate-900">
                {t('Nâng cấp tài khoản lên Seller', 'Promote account to Seller')}
              </h2>
              <p className="text-slate-500">{promoteSellerTarget.email}</p>
            </div>
            <label className="block space-y-1 font-semibold">
              <span>{t('Tên xưởng / Hợp tác xã (bắt buộc)', 'Workshop / Co-op name (required)')}</span>
              <input
                required
                minLength={2}
                value={promoteForm.shopName}
                onChange={(e) => setPromoteForm((p) => ({ ...p, shopName: e.target.value }))}
                placeholder={t('VD: Gốm Bát Tràng An Khang', 'e.g. Bat Trang Heritage Kiln')}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"
              />
            </label>
            <label className="block space-y-1 font-semibold">
              <span>{t('Tỉnh / Thành xuất xứ', 'Origin province')}</span>
              <input
                value={promoteForm.originProvince}
                onChange={(e) => setPromoteForm((p) => ({ ...p, originProvince: e.target.value }))}
                placeholder="Ha Noi"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-normal"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPromoteSellerTarget(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold">
                {t('Hủy', 'Cancel')}
              </button>
              <button type="submit" className="portal-primary !min-h-8 !py-1.5 !px-4 !text-xs">
                {t('Xác nhận nâng cấp', 'Confirm promotion')}
              </button>
            </div>
          </form>
        </ModalDialog>
      )}
    </div>
  );
}
