import React, { lazy, Suspense, useCallback, useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Camera, Eye, Globe, PackageCheck, Pencil, Plus, Printer, RotateCcw, Search, Users, X } from 'lucide-react';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { apiRequest, uploadImages } from '../../utils/api.js';
import ModalDialog from '../../components/ModalDialog.jsx';
import SellerShopVouchersPanel from './SellerShopVouchersPanel.jsx';

const BarChartBox = lazy(() => import('../../components/BarChartBox.jsx'));

const sectionTitles = {
  overview: { vi: 'Tổng quan xưởng', en: 'Workshop Overview' },
  products: { vi: 'Sản phẩm và tồn kho', en: 'Products & Inventory' },
  orders: { vi: 'Đơn hàng của xưởng', en: 'Workshop Orders' }
};

const orderStatusMeta = {
  pending_payment: { vi: 'Chờ thanh toán', en: 'Pending payment', cls: 'bg-slate-100 text-slate-700' },
  paid: { vi: 'Đã thanh toán', en: 'Paid', cls: 'bg-sky-100 text-sky-800' },
  processing: { vi: 'Đang xử lý', en: 'Processing', cls: 'bg-amber-100 text-amber-800' },
  packed: { vi: 'Đã đóng gói', en: 'Packed', cls: 'bg-indigo-100 text-indigo-800' },
  customs_clearance: { vi: 'Đang thông quan', en: 'Customs clearance', cls: 'bg-violet-100 text-violet-800' },
  cleared: { vi: 'Đã thông quan', en: 'Cleared', cls: 'bg-teal-100 text-teal-800' },
  in_transit: { vi: 'Đang vận chuyển', en: 'In transit', cls: 'bg-blue-100 text-blue-800' },
  delivered: { vi: 'Đã giao', en: 'Delivered', cls: 'bg-emerald-100 text-emerald-800' },
  lost: { vi: 'Thất lạc', en: 'Lost', cls:'bg-rose-100 text-rose-800' },
  cancelled: { vi: 'Đã hủy', en: 'Cancelled', cls: 'bg-rose-100 text-rose-800' }
};

const emptyForm = {
  sku: '',
  nameEn: '',
  nameVi: '',
  shortDescEn: '',
  shortDescVi: '',
  descriptionEn: '',
  descriptionVi: '',
  category: 'handicrafts',
  hsCode: '4602.12',
  priceUSD: 35,
  tier5USD: '',
  tier15USD: '',
  weightKg: 0.6,
  length: 30,
  width: 24,
  height: 12,
  stock: 40,
  imagesText: '',
  isActive: true
};

const PAGE_SIZE = 15;

export default function SellerPortalPage({ section }) {
  const showToast = useNotice();
  const { lang, locale, t } = usePortalLang();
  const { user, refreshSession } = useAuth();
  const [products, setProducts] = useState([]);
  const [orderData, setOrderData] = useState({ orders: [], summary: { totalOrders: 0, totalSellerRevenueUSD: 0, byCountry: [] } });
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyForm);

  // Filters & Pagination
  const [productSearch, setProductSearch] = useState('');
  const [productStatusFilter, setProductStatusFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [orderStatusFilter, setOrderStatusFilter] = useState('all');
  const [orderPage, setOrderPage] = useState(1);
  const [packingOrder, setPackingOrder] = useState(null);

  // Workshop branding editor
  const [bioVi, setBioVi] = useState('');
  const [bioEn, setBioEn] = useState('');
  const [moqVi, setMoqVi] = useState('');
  const [moqEn, setMoqEn] = useState('');
  const [workshopBanner, setWorkshopBanner] = useState('');
  const [workshopLogo, setWorkshopLogo] = useState('');
  const [followerCount, setFollowerCount] = useState(0);
  const [bioSaving, setBioSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState('');
  const [readyBusyId, setReadyBusyId] = useState('');

  useEffect(() => {
    setBioVi(user?.workshopBio?.vi || '');
    setBioEn(user?.workshopBio?.en || '');
    setMoqVi(user?.moqPolicy?.vi || '');
    setMoqEn(user?.moqPolicy?.en || '');
    setWorkshopBanner(user?.workshopBanner || '');
    setWorkshopLogo(user?.workshopLogo || '');
  }, [user?.workshopBio?.vi, user?.workshopBio?.en, user?.moqPolicy?.vi, user?.moqPolicy?.en, user?.workshopBanner, user?.workshopLogo]);

  const loadData = useCallback(async () => {
    const sellerId = user?._id || user?.id;
    const [catalog, sales, wsDetail] = await Promise.all([
      section !== 'orders' ? apiRequest('/api/products/seller/mine') : null,
      section !== 'products' ? apiRequest('/api/orders/seller') : null,
      section === 'overview' && sellerId ? apiRequest(`/api/workshops/${sellerId}`).catch(() => null) : null
    ]);
    if (catalog) setProducts(catalog.products || []);
    if (sales) setOrderData(sales);
    if (wsDetail?.workshop) setFollowerCount(wsDetail.workshop.followerCount || 0);
  }, [section, user?._id, user?.id]);

  useEffect(() => {
    setShowForm(false);
    setEditingId(null);
    setOrderPage(1);
    loadData().catch((err) => showToast(err.message, 'error'));
  }, [loadData, showToast]);

  const activeProductsCount = useMemo(() => products.filter((p) => p.isActive !== false).length, [products]);
  const archivedProductsCount = products.length - activeProductsCount;

  const validOrdersCount = useMemo(
    () => (orderData.orders || []).filter((o) => o.status !== 'cancelled' && o.status !== 'lost').length,
    [orderData.orders]
  );
  const cancelledOrdersCount = (orderData.orders || []).filter((o) => o.status === 'cancelled').length;

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (productStatusFilter === 'active' && p.isActive === false) return false;
      if (productStatusFilter === 'archived' && p.isActive !== false) return false;
      if (!q) return true;
      return `${p.sku} ${p.hsCode} ${p.name?.vi || ''} ${p.name?.en || ''}`.toLowerCase().includes(q);
    });
  }, [products, productSearch, productStatusFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return (orderData.orders || []).filter((o) => {
      if (orderStatusFilter === 'cancel_requested') {
        if (!o.cancellationPending) return false;
      } else if (orderStatusFilter === 'open_return') {
        if (!o.hasOpenReturn) return false;
      } else if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) {
        return false;
      }
      if (!q) return true;
      const itemText = (o.sellerItems || []).map((it) => `${it.nameVi} ${it.nameEn} ${it.sku || ''}`).join(' ');
      return `${o.orderNumber} ${o.destinationCountry} ${o.carrierName} ${itemText}`.toLowerCase().includes(q);
    });
  }, [orderData.orders, orderSearch, orderStatusFilter]);

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const safeOrderPage = Math.min(orderPage, totalOrderPages);
  const paginatedOrders = useMemo(
    () => filteredOrders.slice((safeOrderPage - 1) * PAGE_SIZE, safeOrderPage * PAGE_SIZE),
    [filteredOrders, safeOrderPage]
  );

  const countryChartOption = useMemo(() => {
    const rows = orderData.summary?.byCountry || [];
    return {
      tooltip: { trigger: 'axis', valueFormatter: (val) => `$${Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
      grid: { left: 55, right: 20, top: 20, bottom: 30 },
      xAxis: { type: 'category', data: rows.map((r) => r.country) },
      yAxis: { type: 'value', axisLabel: { formatter: '${value}' } },
      series: [
        {
          name: t('Doanh thu xưởng (USD)', 'Workshop Revenue (USD)'),
          type: 'bar',
          data: rows.map((r) => r.revenueUSD),
          itemStyle: { color: '#a6512b', borderRadius: [6, 6, 0, 0] }
        }
      ]
    };
  }, [orderData, t]);

  const handleSaveBio = async (e) => {
    e.preventDefault();
    setBioSaving(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: {
          workshopBio: { vi: bioVi.trim(), en: bioEn.trim() },
          moqPolicy: { vi: moqVi.trim(), en: moqEn.trim() },
          workshopBanner: workshopBanner.trim(),
          workshopLogo: workshopLogo.trim()
        }
      });
      await refreshSession();
      showToast(t('Đã cập nhật hồ sơ & nhận diện xưởng.', 'Workshop profile and branding updated.'));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBioSaving(false);
    }
  };

  const handleUploadImageFor = async (target, files) => {
    if (!files?.length) return;
    setUploadingField(target);
    try {
      const urls = await uploadImages(files);
      if (target === 'banner' && urls[0]) setWorkshopBanner(urls[0]);
      if (target === 'logo' && urls[0]) setWorkshopLogo(urls[0]);
      if (target === 'product' && urls.length > 0) {
        setForm((prev) => {
          const existing = prev.imagesText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
          return { ...prev, imagesText: [...existing, ...urls].join('\n') };
        });
      }
      showToast(
        t(
          `Đã tải lên ${urls.length} ảnh thành công.`,
          `Uploaded ${urls.length} ${urls.length === 1 ? 'image' : 'images'}.`
        )
      );
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingField('');
    }
  };

  const respondToRecall = async (order, canRecall) => {
    setReadyBusyId(order._id);
    try {
      await apiRequest('/api/orders/' + order._id + '/recall', {
        method: 'PATCH', body: { canRecall, requestedAt: order.recallRequestedAt }
      });
      showToast(t('Đã gửi phản hồi cho vận hành.', 'Response sent to operations.'));
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setReadyBusyId('');
    }
  };

  const handleMarkReadyToShip = async (order) => {
    setReadyBusyId(order._id);
    try {
      const res = await apiRequest(`/api/orders/${order._id}/seller-ready`, { method: 'PATCH', body: {} });
      const prog = res?.workshopProgress;
      if (prog && prog.totalWorkshops > 1 && !prog.allReady) {
        showToast(
          t(
            `Đã xác nhận bàn giao cho đơn ${order.orderNumber} (${prog.readyCount}/${prog.totalWorkshops} xưởng đã đóng gói).`,
            `Handover confirmed for order ${order.orderNumber} (${prog.readyCount}/${prog.totalWorkshops} workshops packed).`
          )
        );
      } else {
        showToast(
          t(
            `Đơn ${order.orderNumber} đã chuyển sang "Đã đóng gói · Sẵn sàng giao vận".`,
            `Order ${order.orderNumber} updated to "Packed · Ready to ship".`
          )
        );
      }
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setReadyBusyId('');
    }
  };

  const openCreateForm = () => {
    setEditingId(null);
    setForm(emptyForm);
    setShowForm(true);
  };

  const openEditForm = (p) => {
    const tier5 = (p.tierPricing || []).find((t) => t.minQty === 5);
    const tier15 = (p.tierPricing || []).find((t) => t.minQty === 15);
    setEditingId(p._id);
    setForm({
      sku: p.sku || '',
      nameEn: p.name?.en || '',
      nameVi: p.name?.vi || '',
      shortDescEn: p.shortDesc?.en || '',
      shortDescVi: p.shortDesc?.vi || '',
      descriptionEn: p.description?.en || '',
      descriptionVi: p.description?.vi || '',
      category: p.category || 'handicrafts',
      hsCode: p.hsCode || '4602.12',
      priceUSD: p.priceUSD ?? 35,
      tier5USD: tier5 ? String(tier5.priceUSD) : '',
      tier15USD: tier15 ? String(tier15.priceUSD) : '',
      weightKg: p.weightKg ?? 0.5,
      length: p.dimensionsCm?.length ?? 25,
      width: p.dimensionsCm?.width ?? 20,
      height: p.dimensionsCm?.height ?? 12,
      stock: p.stock ?? 0, originalStock:p.stock, stockVersion:p.__v ?? 0,
      imagesText: (p.images || []).join('\n'),
      isActive: p.isActive !== false
    });
    setShowForm(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    const numericPrice = Number(form.priceUSD);
    if (!Number.isFinite(numericPrice) || numericPrice < 1) {
      showToast(t('Giá lẻ phải từ $1.00 USD trở lên.', 'Retail price must be at least $1.00 USD.'), 'error');
      return;
    }
    const weightVal = Number(form.weightKg);
    if (!Number.isFinite(weightVal) || weightVal < 0.01) {
      showToast(t('Cân nặng thực phải từ 0.01 kg trở lên.', 'Net weight must be at least 0.01 kg.'), 'error');
      return;
    }

    const hasCustomTier = form.tier5USD !== '' || form.tier15USD !== '';
    let tierPricing;
    if (hasCustomTier) {
      const t5 = Number(form.tier5USD !== '' ? form.tier5USD : (numericPrice * 0.92).toFixed(2));
      const t15 = Number(form.tier15USD !== '' ? form.tier15USD : (numericPrice * 0.85).toFixed(2));
      if (!Number.isFinite(t5) || t5 <= 0 || t5 > numericPrice) {
        showToast(t('Giá sỉ từ 5 sp phải > $0 và không cao hơn giá lẻ.', 'Wholesale 5+ price must be > $0 and not exceed retail price.'), 'error');
        return;
      }
      if (!Number.isFinite(t15) || t15 <= 0 || t15 > t5) {
        showToast(t('Giá sỉ từ 15 sp phải > $0 và không cao hơn giá sỉ 5+.', 'Wholesale 15+ price must be > $0 and not exceed the 5+ tier price.'), 'error');
        return;
      }
      tierPricing = [
        { minQty: 5, priceUSD: Number(t5.toFixed(2)) },
        { minQty: 15, priceUSD: Number(t15.toFixed(2)) }
      ];
    }

    const images = form.imagesText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const payload = {
      name: { en: form.nameEn.trim(), vi: (form.nameVi || form.nameEn).trim() },
      shortDesc: {
        en: form.shortDescEn.trim() || `Export-grade ${form.nameEn.trim()} from Vietnam`,
        vi: form.shortDescVi.trim() || `${(form.nameVi || form.nameEn).trim()} xuất khẩu`
      },
      description: {
        en: form.descriptionEn.trim() || `Direct workshop export product (${form.hsCode}).`,
        vi: form.descriptionVi.trim() || `Sản phẩm xuất khẩu trực tiếp từ xưởng (${form.hsCode}).`
      },
      category: form.category,
      hsCode: form.hsCode.trim(),
      priceUSD: numericPrice,
      ...(tierPricing ? { tierPricing } : {}),
      weightKg: Number(form.weightKg),
      dimensionsCm: { length: Number(form.length), width: Number(form.width), height: Number(form.height) },
      ...(!editingId || Number(form.stock) !== form.originalStock
        ? {stock:Number(form.stock), ...(editingId && {stockVersion:form.stockVersion})} : {}),
      isActive: Boolean(form.isActive),
      ...(images.length > 0 ? { images } : {})
    };

    try {
      if (editingId) {
        await apiRequest(`/api/products/${editingId}`, {
          method: 'PUT',
          body: payload
        });
        showToast(t('Đã cập nhật thông tin sản phẩm.', 'Product details updated.'));
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: {
            ...payload,
            sku: form.sku.trim() || undefined
          }
        });
        showToast(t('Đã tạo sản phẩm xuất khẩu mới.', 'New export product created.'));
      }
      setShowForm(false);
      setEditingId(null);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleArchiveProduct = async (prod) => {
    const prodLabel = prod.name?.[lang] || prod.name?.vi || prod.name?.en || prod.sku;
    if (!window.confirm(t(`Bạn muốn ẩn/ngừng bán sản phẩm "${prodLabel}"?`, `Archive and unlist "${prodLabel}"?`))) return;
    try {
      await apiRequest(`/api/products/${prod._id}`, { method: 'DELETE' });
      showToast(t(`Đã ẩn sản phẩm ${prod.sku}.`, `Archived product ${prod.sku}.`));
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRestoreProduct = async (prod) => {
    try {
      await apiRequest(`/api/products/${prod._id}`, {
        method: 'PUT',
        body: { isActive: true }
      });
      showToast(t(`Đã mở bán lại sản phẩm ${prod.sku}.`, `Restored product ${prod.sku} to active catalog.`));
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const quickUpdateStock = async (prod, delta) => {
    try {
      await apiRequest(`/api/products/${prod._id}`, {
        method: 'PUT',
        body: { stockDelta: delta }
      });
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
      await loadData().catch(() => {});
    }
  };

  const statusBadge = (status) => {
    const meta = orderStatusMeta[status];
    const label = meta ? meta[lang] : status;
    const cls = meta ? meta.cls : 'bg-slate-100 text-slate-700';
    return <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${cls}`}>{label}</span>;
  };

  const itemDisplayName = (it) => (lang === 'vi' ? (it.nameVi || it.nameEn) : (it.nameEn || it.nameVi));

  return (
    <div className="portal-content space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          {sectionTitles[section]?.[lang] || sectionTitles[section]?.vi}
        </h1>
        {section === 'products' && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={openCreateForm} className="portal-primary">
              <Plus size={17} aria-hidden="true" /> {t('Thêm sản phẩm', 'Add Product')}
            </button>
          </div>
        )}
      </header>

      {section === 'overview' && (
        <div className="space-y-6 min-w-0">
          <div className="grid gap-5 lg:grid-cols-12 min-w-0">
            <div className="lg:col-span-4 grid grid-cols-1 gap-4 min-w-0">
              <div className="card-glass p-5 min-w-0">
                <div className="text-xs text-slate-500">{t('Doanh thu của xưởng (không gồm đơn hủy)', 'Workshop Revenue (excl. cancelled)')}</div>
                <div className="text-3xl font-semibold text-[#944320] mt-1.5 tabular-nums">
                  ${Number(orderData.summary.totalSellerRevenueUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="card-glass p-5 grid grid-cols-3 gap-2 sm:gap-3 min-w-0">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">{t('SP đang bán', 'Active Products')}</div>
                  <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{activeProductsCount}</div>
                  {archivedProductsCount > 0 && (
                    <div className="text-xs text-slate-500 mt-0.5">({archivedProductsCount} {t('ẩn', 'archived')})</div>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">{t('Đơn hợp lệ', 'Valid Orders')}</div>
                  <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{validOrdersCount}</div>
                  {cancelledOrdersCount > 0 && (
                    <div className="text-xs text-slate-500 mt-0.5">({cancelledOrdersCount} {t('hủy', 'cancelled')})</div>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-slate-500 inline-flex items-center gap-1"><Users size={12} /> {t('Theo dõi', 'Followers')}</div>
                  <div className="text-2xl font-semibold text-[#944320] mt-1 tabular-nums">{followerCount}</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-8 card-glass p-5 min-w-0 overflow-hidden">
              <div className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#944320] shrink-0" /> {t('Doanh thu xưởng theo thị trường xuất khẩu (USD)', 'Workshop Revenue by Export Market (USD)')}
              </div>
              <Suspense fallback={<div role="status" style={{ height: 196 }}>{t('Đang tải biểu đồ…', 'Loading chart…')}</div>}>
                <BarChartBox option={countryChartOption} height={196} />
              </Suspense>
            </div>
          </div>

          <form onSubmit={handleSaveBio} className="card-glass p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">{t('Hồ sơ, nhận diện & Chính sách MOQ của xưởng', 'Workshop Profile, Branding & MOQ Policy')}</h2>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="ws-banner" className="block font-bold text-slate-700 mb-1">{t('Ảnh bìa gian hàng (Banner)', 'Storefront Banner')}</label>
                <div className="flex gap-2">
                  <input id="ws-banner" value={workshopBanner} onChange={(e) => setWorkshopBanner(e.target.value)} placeholder={t('URL ảnh hoặc tải file lên…', 'Image URL or upload file…')} className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2" />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold hover:bg-slate-50">
                    <Camera size={14} /> {uploadingField === 'banner' ? t('Đang tải…', 'Uploading…') : t('Tải lên', 'Upload')}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { handleUploadImageFor('banner', e.target.files); e.target.value = ''; }} />
                  </label>
                </div>
              </div>
              <div>
                <label htmlFor="ws-logo" className="block font-bold text-slate-700 mb-1">{t('Logo xưởng', 'Workshop Logo')}</label>
                <div className="flex gap-2">
                  <input id="ws-logo" value={workshopLogo} onChange={(e) => setWorkshopLogo(e.target.value)} placeholder={t('URL logo hoặc tải file lên…', 'Logo URL or upload file…')} className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2" />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold hover:bg-slate-50">
                    <Camera size={14} /> {uploadingField === 'logo' ? t('Đang tải…', 'Uploading…') : t('Tải lên', 'Upload')}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { handleUploadImageFor('logo', e.target.files); e.target.value = ''; }} />
                  </label>
                </div>
              </div>
              <div>
                <label htmlFor="bio-vi" className="block font-bold text-slate-700 mb-1">{t('Giới thiệu xưởng (Tiếng Việt)', 'Workshop Bio (Vietnamese)')}</label>
                <textarea
                  id="bio-vi"
                  rows={3}
                  value={bioVi}
                  onChange={(e) => setBioVi(e.target.value)}
                  placeholder={t('Mô tả lịch sử làng nghề, chất liệu và tiêu chuẩn xuất khẩu…', 'Describe craft heritage, materials, and export standards in Vietnamese…')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="bio-en" className="block font-bold text-slate-700 mb-1">{t('Giới thiệu xưởng (Tiếng Anh)', 'Workshop Bio (English)')}</label>
                <textarea
                  id="bio-en"
                  rows={3}
                  value={bioEn}
                  onChange={(e) => setBioEn(e.target.value)}
                  placeholder={t('Mô tả lịch sử làng nghề, chất liệu và tiêu chuẩn xuất khẩu bằng tiếng Anh…', 'Describe your craft heritage, materials, and export standards…')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="moq-vi" className="block font-bold text-slate-700 mb-1">{t('Chính sách đặt sỉ / MOQ (Tiếng Việt)', 'Wholesale & MOQ Policy (Vietnamese)')}</label>
                <input
                  id="moq-vi"
                  value={moqVi}
                  onChange={(e) => setMoqVi(e.target.value)}
                  placeholder={t('VD: Nhận đơn sỉ từ 5 sp, khắc logo riêng từ 20 sp, giao hàng 7-10 ngày.', 'e.g., MOQ 5 pcs wholesale, custom branding from 20 pcs, 7-10 days lead time (Vietnamese).')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="moq-en" className="block font-bold text-slate-700 mb-1">{t('Chính sách đặt sỉ / MOQ (Tiếng Anh)', 'Wholesale & MOQ Policy (English)')}</label>
                <input
                  id="moq-en"
                  value={moqEn}
                  onChange={(e) => setMoqEn(e.target.value)}
                  placeholder={t('VD: MOQ 5 pcs wholesale, custom branding from 20 pcs, 7-10 days lead time.', 'e.g., MOQ 5 pcs wholesale, custom branding from 20 pcs, 7-10 days lead time.')}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={bioSaving} className="portal-primary !py-2">
                {bioSaving ? t('Đang lưu…', 'Saving…') : t('Lưu hồ sơ xưởng', 'Save Workshop Profile')}
              </button>
            </div>
          </form>

          <SellerShopVouchersPanel />
        </div>
      )}

      {section === 'products' && showForm && (
        <form onSubmit={handleSaveProduct} className="card-glass p-5 bg-amber-50/40 border-amber-200 grid sm:grid-cols-3 gap-3 text-xs">
          <div className="sm:col-span-3 flex items-center justify-between border-b border-amber-200 pb-2">
            <h2 className="text-sm font-extrabold text-slate-900">
              {editingId ? t('Chỉnh sửa sản phẩm', 'Edit Product') : t('Thêm sản phẩm xuất khẩu mới', 'Add New Export Product')}
            </h2>
            <button type="button" aria-label={t('Đóng biểu mẫu', 'Close form')} onClick={() => { setShowForm(false); setEditingId(null); }} className="p-1 text-slate-500 hover:text-slate-800">
              <X size={18} />
            </button>
          </div>

          <div>
            <label htmlFor="prod-name-en" className="block font-bold text-slate-700 mb-1">{t('Tên sản phẩm (Tiếng Anh) *', 'Product Name (English) *')}</label>
            <input id="prod-name-en" required value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} placeholder={t('VD: Handwoven Bamboo Basket', 'e.g., Handwoven Bamboo Basket')} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-name-vi" className="block font-bold text-slate-700 mb-1">{t('Tên sản phẩm (Tiếng Việt) *', 'Product Name (Vietnamese) *')}</label>
            <input id="prod-name-vi" required value={form.nameVi} onChange={(e) => setForm({ ...form, nameVi: e.target.value })} placeholder={t('VD: Giỏ mây tre đan tay', 'e.g., Giỏ mây tre đan tay')} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-category" className="block font-bold text-slate-700 mb-1">{t('Danh mục', 'Category')}</label>
            <select id="prod-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm">
              <option value="handicrafts">{t('Mây tre & Thủ công (HS 4602.12)', 'Bamboo & Handicrafts (HS 4602.12)')}</option>
              <option value="ceramics">{t('Gốm sứ mỹ nghệ (HS 6912.00)', 'Artisan Ceramics (HS 6912.00)')}</option>
              <option value="coffee_tea">{t('Cà phê & Trà đặc sản (HS 0901.21)', 'Specialty Coffee & Tea (HS 0901.21)')}</option>
              <option value="silk_textiles">{t('Lụa & Thổ cẩm (HS 6214.10)', 'Silk & Textiles (HS 6214.10)')}</option>
            </select>
          </div>

          {!editingId && (
            <div>
              <label htmlFor="prod-sku" className="block font-bold text-slate-700 mb-1">{t('Mã SKU (để trống tự tạo)', 'SKU (blank to auto-generate)')}</label>
              <input id="prod-sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="VB-BAM-001" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white font-mono text-sm" />
            </div>
          )}
          <div>
            <label htmlFor="prod-hs" className="block font-bold text-slate-700 mb-1">{t('Mã HS xuất khẩu', 'Export HS Code')}</label>
            <input id="prod-hs" value={form.hsCode} onChange={(e) => setForm({ ...form, hsCode: e.target.value })} placeholder="4602.12" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white font-mono text-sm" />
          </div>
          <div>
            <label htmlFor="prod-price" className="block font-bold text-slate-700 mb-1">{t('Giá lẻ (USD) *', 'Retail Price (USD) *')}</label>
            <input id="prod-price" type="number" step="0.5" min="1" required value={form.priceUSD} onChange={(e) => setForm({ ...form, priceUSD: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-stock" className="block font-bold text-slate-700 mb-1">{t('Tồn kho *', 'Stock *')}</label>
            <input id="prod-stock" type="number" min="0" required value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>

          <div>
            <label htmlFor="prod-tier5" className="block font-bold text-slate-700 mb-1">{t('Giá sỉ từ 5 sp (USD, trống = 92%)', 'Wholesale 5+ pcs (USD, blank = 92%)')}</label>
            <input id="prod-tier5" type="number" step="0.01" min="0.5" value={form.tier5USD} onChange={(e) => setForm({ ...form, tier5USD: e.target.value })} placeholder={String((Number(form.priceUSD || 0) * 0.92).toFixed(2))} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-tier15" className="block font-bold text-slate-700 mb-1">{t('Giá sỉ từ 15 sp (USD, trống = 85%)', 'Wholesale 15+ pcs (USD, blank = 85%)')}</label>
            <input id="prod-tier15" type="number" step="0.01" min="0.5" value={form.tier15USD} onChange={(e) => setForm({ ...form, tier15USD: e.target.value })} placeholder={String((Number(form.priceUSD || 0) * 0.85).toFixed(2))} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-weight" className="block font-bold text-slate-700 mb-1">{t('Cân nặng thực (kg) *', 'Net Weight (kg) *')}</label>
            <input id="prod-weight" type="number" step="0.01" min="0.01" required value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>

          <div>
            <label htmlFor="prod-length" className="block font-bold text-slate-700 mb-1">{t('Dài kiện hàng (cm)', 'Package Length (cm)')}</label>
            <input id="prod-length" type="number" min="1" value={form.length} onChange={(e) => setForm({ ...form, length: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-width" className="block font-bold text-slate-700 mb-1">{t('Rộng kiện hàng (cm)', 'Package Width (cm)')}</label>
            <input id="prod-width" type="number" min="1" value={form.width} onChange={(e) => setForm({ ...form, width: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-height" className="block font-bold text-slate-700 mb-1">{t('Cao kiện hàng (cm)', 'Package Height (cm)')}</label>
            <input id="prod-height" type="number" min="1" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>

          <div className="sm:col-span-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-short-vi" className="block font-bold text-slate-700 mb-1">{t('Mô tả ngắn (Tiếng Việt)', 'Short Description (Vietnamese)')}</label>
              <input id="prod-short-vi" value={form.shortDescVi} onChange={(e) => setForm({ ...form, shortDescVi: e.target.value })} placeholder={t('Tóm tắt 1 dòng về sản phẩm…', 'One-line product summary in Vietnamese…')} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
            </div>
            <div>
              <label htmlFor="prod-short-en" className="block font-bold text-slate-700 mb-1">{t('Mô tả ngắn (Tiếng Anh)', 'Short Description (English)')}</label>
              <input id="prod-short-en" value={form.shortDescEn} onChange={(e) => setForm({ ...form, shortDescEn: e.target.value })} placeholder={t('Tóm tắt 1 dòng về sản phẩm bằng tiếng Anh…', 'One-line product summary…')} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
            </div>
            <div>
              <label htmlFor="prod-desc-vi" className="block font-bold text-slate-700 mb-1">{t('Mô tả chi tiết & đóng gói (Tiếng Việt)', 'Full Description & Export Packing (Vietnamese)')}</label>
              <textarea id="prod-desc-vi" rows={2} value={form.descriptionVi} onChange={(e) => setForm({ ...form, descriptionVi: e.target.value })} placeholder={t('Chất liệu, cách bảo quản, quy cách đóng gói xuất khẩu…', 'Materials, care, and export packaging specs in Vietnamese…')} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
            </div>
            <div>
              <label htmlFor="prod-desc-en" className="block font-bold text-slate-700 mb-1">{t('Mô tả chi tiết & đóng gói (Tiếng Anh)', 'Full Description & Export Packing (English)')}</label>
              <textarea id="prod-desc-en" rows={2} value={form.descriptionEn} onChange={(e) => setForm({ ...form, descriptionEn: e.target.value })} placeholder={t('Chất liệu, cách bảo quản, quy cách đóng gói xuất khẩu bằng tiếng Anh…', 'Materials, care, and export packaging specs…')} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
            </div>
          </div>

          <div className="sm:col-span-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="prod-images" className="block font-bold text-slate-700">
                {t('Ảnh sản phẩm (tải ảnh trực tiếp hoặc dán URL, mỗi dòng 1 ảnh)', 'Product Images (upload directly or paste URLs, one per line)')}
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-50">
                <Camera size={14} /> {uploadingField === 'product' ? t('Đang tải ảnh…', 'Uploading images…') : t('Tải ảnh từ máy (JPG/PNG/WebP)', 'Upload from device (JPG/PNG/WebP)')}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  disabled={uploadingField === 'product'}
                  onChange={(e) => { handleUploadImageFor('product', e.target.files); e.target.value = ''; }}
                  className="sr-only"
                />
              </label>
            </div>
            <textarea id="prod-images" rows={2} value={form.imagesText} onChange={(e) => setForm({ ...form, imagesText: e.target.value })} placeholder="https://images.unsplash.com/..." className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white font-mono text-xs" />
            {form.imagesText.trim() && (
              <div className="flex flex-wrap gap-2">
                {form.imagesText.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean).map((url, idx, arr) => (
                  <div key={`${url}-${idx}`} className="relative h-14 w-14 overflow-hidden rounded-lg border border-slate-300 bg-white">
                    <img src={url} alt="" className="h-full w-full object-cover" />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, imagesText: arr.filter((_, i) => i !== idx).join('\n') })}
                      className="absolute right-0.5 top-0.5 rounded-full bg-black/70 p-0.5 text-white"
                      aria-label={t('Xóa ảnh', 'Remove image')}
                    >
                      <X size={10} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {editingId && (
            <label className="sm:col-span-3 flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
              {t('Đang mở bán trên cửa hàng', 'Active on storefront')}
            </label>
          )}
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => { setShowForm(false); setEditingId(null); }} className="px-4 py-2 rounded-xl bg-slate-200 text-slate-700 font-semibold text-sm">{t('Hủy', 'Cancel')}</button>
            <button type="submit" className="px-5 py-2 rounded-xl portal-primary text-sm">{editingId ? t('Lưu cập nhật', 'Save Changes') : t('Lưu sản phẩm', 'Save Product')}</button>
          </div>
        </form>
      )}

      {section === 'products' && (
        <div className="space-y-3">
          <div className="card-glass p-3 flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder={t('Tìm theo tên sản phẩm, SKU, mã HS…', 'Search by product name, SKU, HS code…')}
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5"
              />
            </div>
            <select
              aria-label={t('Lọc trạng thái sản phẩm', 'Filter product status')}
              value={productStatusFilter}
              onChange={(e) => setProductStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
            >
              <option value="all">{t(`Tất cả (${products.length})`, `All (${products.length})`)}</option>
              <option value="active">{t(`Đang bán (${activeProductsCount})`, `Active (${activeProductsCount})`)}</option>
              <option value="archived">{t(`Đã ẩn (${archivedProductsCount})`, `Archived (${archivedProductsCount})`)}</option>
            </select>
          </div>

          <div className="card-glass overflow-x-auto">
            <table role="table" className="portal-responsive-table w-full text-left text-xs lg:min-w-[740px]">
              <thead className="sr-only border-b border-slate-200 bg-slate-50 font-medium text-slate-600 lg:not-sr-only">
                <tr>
                  <th className="p-3 whitespace-nowrap">{t('SKU / Mã HS', 'SKU / HS Code')}</th>
                  <th className="p-3">{t('Sản phẩm', 'Product')}</th>
                  <th className="p-3">{t('Giá (USD)', 'Price (USD)')}</th>
                  <th className="p-3">{t('Cân / Kích thước', 'Weight / Dimensions')}</th>
                  <th className="p-3">{t('Tồn kho', 'Stock')}</th>
                  <th className="p-3">{t('Trạng thái', 'Status')}</th>
                  <th className="p-3">{t('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr><td colSpan={7} className="p-6 text-center text-slate-500">{t('Không có sản phẩm phù hợp bộ lọc.', 'No products match the current filter.')}</td></tr>
                ) : filteredProducts.map((p) => {
                  const primaryName = p.name?.[lang] || p.name?.vi || p.name?.en;
                  const secondaryName = lang === 'vi' ? p.name?.en : p.name?.vi;
                  return (
                  <tr key={p._id} role="row" className="portal-record hover:bg-slate-50">
                    <td role="cell" className="p-3 font-mono lg:whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{p.sku}</div>
                      <div className="text-[#944320]">HS {p.hsCode}</div>
                    </td>
                    <td role="cell" className="portal-record-primary p-3">
                      <div className="flex items-center gap-2.5">
                        {p.images?.[0] && (
                          <img src={p.images[0]} alt="" className="h-9 w-9 rounded-lg object-cover bg-stone-100 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">{primaryName}</div>
                          {secondaryName && secondaryName !== primaryName && (
                            <div className="text-slate-500">{secondaryName}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td role="cell" className="p-3 tabular-nums lg:whitespace-nowrap">
                      <span className="portal-record-label">{t('Giá (USD)', 'Price (USD)')}</span>
                      <div className="font-semibold text-[#944320]">${Number(p.priceUSD || 0).toFixed(2)}</div>
                      {p.tierPricing?.length > 0 && (
                        <div className="text-xs text-slate-500">
                          {p.tierPricing.map((tier) => `${tier.minQty}+: $${Number(tier.priceUSD || 0).toFixed(2)}`).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td role="cell" className="p-3 text-slate-600 tabular-nums lg:whitespace-nowrap">
                      <span className="portal-record-label">{t('Cân / Kích thước', 'Weight / Dimensions')}</span>
                      {p.weightKg}kg ({p.dimensionsCm.length}×{p.dimensionsCm.width}×{p.dimensionsCm.height}cm)
                    </td>
                    <td role="cell" className="p-3">
                      <span className="portal-record-label">{t('Tồn kho', 'Stock')}</span>
                      <div className="inline-flex items-center gap-1 tabular-nums lg:gap-2">
                        <button type="button" aria-label={t(`Giảm 5 đơn vị tồn kho của ${primaryName}`, `Decrease stock of ${primaryName} by 5`)} onClick={() => quickUpdateStock(p, -5)} className="min-h-8 shrink-0 rounded bg-slate-200 px-1.5 font-medium">−5</button>
                        <span className="min-w-5 text-center font-semibold">{p.stock}</span>
                        <button type="button" aria-label={t(`Tăng 10 đơn vị tồn kho của ${primaryName}`, `Increase stock of ${primaryName} by 10`)} onClick={() => quickUpdateStock(p, 10)} className="min-h-8 shrink-0 rounded bg-[#f6e7dc] px-1.5 font-medium text-[#944320]">+10</button>
                      </div>
                    </td>
                    <td role="cell" className="portal-record-status p-3">
                      <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${p.isActive !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                        {p.isActive !== false ? t('Đang bán', 'Active') : t('Đã ẩn', 'Archived')}
                      </span>
                    </td>
                    <td role="cell" className="portal-record-actions p-3">
                      <div className="flex flex-wrap gap-1.5 lg:flex-nowrap lg:whitespace-nowrap">
                      <Link
                        to={`/${lang}/products/${p.slug}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100"
                        title={t('Xem trước sản phẩm', 'Preview product')}
                      >
                        <Eye size={12} aria-hidden="true" /> <span className="lg:sr-only">{t('Xem trước', 'Preview')}</span>
                      </Link>
                      <button type="button" onClick={() => openEditForm(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 font-semibold hover:bg-slate-100">
                        <Pencil size={12} /> {t('Sửa', 'Edit')}
                      </button>
                      {p.isActive !== false ? (
                        <button type="button" onClick={() => handleArchiveProduct(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50">
                          <Archive size={12} /> {t('Ẩn', 'Archive')}
                        </button>
                      ) : (
                        <button type="button" onClick={() => handleRestoreProduct(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 text-emerald-700 font-semibold hover:bg-emerald-50">
                          <RotateCcw size={12} /> {t('Hiện lại', 'Restore')}
                        </button>
                      )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'orders' && (
        <div className="space-y-3">
          <div className="card-glass p-3 flex flex-wrap items-center gap-2 text-xs">
            <div className="relative flex-1 min-w-[200px]">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={orderSearch}
                onChange={(e) => { setOrderSearch(e.target.value); setOrderPage(1); }}
                placeholder={t('Tìm mã đơn, quốc gia, hãng vận chuyển, tên sản phẩm…', 'Search order number, country, carrier, product…')}
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5"
              />
            </div>
            <select
              aria-label={t('Lọc trạng thái đơn hàng', 'Filter order status')}
              value={orderStatusFilter}
              onChange={(e) => { setOrderStatusFilter(e.target.value); setOrderPage(1); }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
            >
              <option value="all">{t(`Mọi trạng thái (${orderData.orders.length})`, `All statuses (${orderData.orders.length})`)}</option>
              <option value="cancel_requested">{t('Chờ duyệt hủy', 'Cancellation requested')}</option>
              <option value="open_return">{t('Có khiếu nại mở', 'Has open return')}</option>
              {Object.entries(orderStatusMeta).map(([key, meta]) => (
                <option key={key} value={key}>{meta[lang]}</option>
              ))}
            </select>
          </div>

          <div className="card-glass overflow-x-auto">
            <table role="table" className="portal-responsive-table w-full text-left text-xs lg:min-w-[740px]">
              <thead className="sr-only border-b border-slate-200 bg-slate-50 font-medium text-slate-600 lg:not-sr-only">
                <tr>
                  <th className="p-3">{t('Mã đơn', 'Order #')}</th>
                  <th className="p-3">{t('Thị trường / Hãng', 'Market / Carrier')}</th>
                  <th className="p-3">{t('Sản phẩm của xưởng', 'Workshop Items')}</th>
                  <th className="p-3">{t('Doanh thu xưởng', 'Workshop Revenue')}</th>
                  <th className="p-3">{t('Trạng thái', 'Status')}</th>
                  <th className="p-3">{t('Thao tác', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedOrders.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">{t('Không tìm thấy đơn hàng phù hợp.', 'No matching orders found.')}</td></tr>
                ) : paginatedOrders.map((o) => (
                  <tr key={o._id} role="row" className="portal-record hover:bg-slate-50">
                    <td role="cell" className="portal-record-primary p-3 font-mono font-semibold text-slate-900 lg:whitespace-nowrap">
                      <div>{o.orderNumber}</div>
                      {o.createdAt && <div className="text-xs font-normal text-slate-400">{new Date(o.createdAt).toLocaleDateString(locale)}</div>}
                    </td>
                    <td role="cell" className="p-3 font-medium lg:whitespace-nowrap">
                      <span className="portal-record-label">{t('Thị trường / Hãng', 'Market / Carrier')}</span>
                      {o.destinationCountry} ({o.carrierName})
                    </td>
                    <td role="cell" className="p-3">
                      <span className="portal-record-label">{t('Sản phẩm của xưởng', 'Workshop Items')}</span>
                      {o.sellerItems.map((it, idx) => (
                        <div key={idx}>{itemDisplayName(it)}{it.variantLabel ? ` (${it.variantLabel})` : ''} × {it.qty}</div>
                      ))}
                      {o.giftWrap && (
                        <div className="mt-1 inline-block rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                          {t('Gói quà', 'Gift wrap')}{o.giftMessage ? ` · “${o.giftMessage}”` : ''}
                        </div>
                      )}
                      {o.orderNote && <div className="mt-0.5 text-[11px] italic text-slate-600">{t('Ghi chú của khách', 'Buyer note')}: {o.orderNote}</div>}
                    </td>
                    <td role="cell" className="p-3 font-semibold text-[#944320] tabular-nums">
                      <span className="portal-record-label">{t('Doanh thu xưởng', 'Workshop Revenue')}</span>
                      <div>${Number(o.sellerRevenueUSD || 0).toFixed(2)}</div>
                      {Number(o.refundedDeductionUSD || 0) > 0 && (
                        <div className="text-[10px] font-medium text-rose-700">
                          {t('Trừ hoàn', 'Refund')}: -${Number(o.refundedDeductionUSD).toFixed(2)}
                        </div>
                      )}
                    </td>
                    <td role="cell" className="portal-record-status p-3">
                      <div className="space-y-1">
                        <div>{statusBadge(o.status)}</div>
                        {o.hasOpenReturn && (
                          <Link
                            to="/seller/returns"
                            className="inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-200"
                          >
                            {t(`Khiếu nại (${o.openReturnCount})`, `Dispute (${o.openReturnCount})`)}
                          </Link>
                        )}
                        {o.totalWorkshopsCount > 1 && ['paid', 'processing', 'packed'].includes(o.status) && (
                          <div className="text-xs font-medium text-slate-500">
                            {o.readyWorkshopsCount || 0}/{o.totalWorkshopsCount} {t('xưởng đã đóng gói', 'workshops packed')}
                          </div>
                        )}
                      </div>
                    </td>
                    <td role="cell" className="portal-record-actions p-3">
                      <div className="flex flex-wrap gap-1.5">
                      {o.cancellationPending && o.sellerReady && (
                        <div className="flex flex-wrap gap-1.5">
                          {[true, false].map(value => (
                            <button key={String(value)} type="button" aria-pressed={o.canRecall === value}
                              className="rounded-lg border px-2 py-1 aria-pressed:bg-emerald-900 aria-pressed:text-white"
                              disabled={o.canRecall === value || readyBusyId === o._id}
                              onClick={() => respondToRecall(o, value)}>
                              {value ? t('Có thể thu hồi', 'Can recall') : t('Không thể thu hồi', 'Cannot recall')}
                            </button>
                          ))}
                        </div>
                      )}
                      {o.cancellationPending && <span className="font-semibold text-amber-800">{t('Dừng đóng gói · Chờ duyệt hủy', 'On hold · Cancellation requested')}</span>}
                      {!o.cancellationPending && ['paid', 'processing'].includes(o.status) && (
                        o.sellerReady ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-medium text-emerald-800">
                            <PackageCheck size={12} /> {t('Xưởng đã bàn giao', 'Handed over')}
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={readyBusyId === o._id}
                            onClick={() => handleMarkReadyToShip(o)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#944320] px-2.5 py-1 font-medium text-white hover:bg-[#7b371a] disabled:opacity-50"
                          >
                            <PackageCheck size={12} /> {readyBusyId === o._id ? t('Đang cập nhật…', 'Updating…') : t('Sẵn sàng giao', 'Ready to ship')}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        disabled={o.cancellationPending || ['lost','cancelled'].includes(o.status)} onClick={() => setPackingOrder(o)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold hover:bg-slate-100"
                      >
                        <Printer size={12} /> {t('Phiếu đóng gói', 'Packing Slip')}
                      </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalOrderPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600">
              <span>
                {t('Hiển thị', 'Showing')} {(safeOrderPage - 1) * PAGE_SIZE + 1}–{(safeOrderPage - 1) * PAGE_SIZE + paginatedOrders.length} / {filteredOrders.length} {t('đơn', 'orders')}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeOrderPage <= 1}
                  onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40"
                >
                  ← {t('Trước', 'Prev')}
                </button>
                <span className="font-bold">{t('Trang', 'Page')} {safeOrderPage} / {totalOrderPages}</span>
                <button
                  type="button"
                  disabled={safeOrderPage >= totalOrderPages}
                  onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40"
                >
                  {t('Sau', 'Next')} →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Packing Slip Modal */}
      {packingOrder && (
        <ModalDialog onClose={() => setPackingOrder(null)} aria-label={t('Phiếu đóng gói xuất khẩu', 'Export Packing Slip')} className="portal-modal max-w-lg">
          <div className="space-y-4 p-4 text-xs sm:p-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase text-brand-700">{t('Phiếu đóng gói xuất khẩu (Packing Slip)', 'Export Packing Slip')}</div>
                <h2 className="text-lg font-extrabold font-mono text-slate-900">{packingOrder.orderNumber}</h2>
                <div className="text-slate-500">
                  {t('Xưởng', 'Workshop')}: {user?.shopName || user?.name} · {t('Điểm đến', 'Destination')}: <strong>{packingOrder.destinationCountry}</strong> ({packingOrder.carrierName})
                </div>
              </div>
              <button type="button" data-initial-focus aria-label={t('Đóng', 'Close')} onClick={() => setPackingOrder(null)} className="rounded-lg p-2 text-slate-500 hover:text-slate-800 print:hidden">
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div>{t('Người nhận', 'Recipient')}: <strong>{packingOrder.buyerName || t('Khách quốc tế', 'International Buyer')}</strong>{packingOrder.shippingCity ? ` · ${packingOrder.shippingCity}` : ''}</div>
                <div>{t('Ngày đặt', 'Order Date')}: <strong>{packingOrder.createdAt ? new Date(packingOrder.createdAt).toLocaleString(locale) : '-'}</strong>{packingOrder.incoterms ? ` · ${packingOrder.incoterms}` : ''}</div>
              </div>
              <span>{t('Trạng thái', 'Status')}: {statusBadge(packingOrder.status)}</span>
            </div>

            <table className="w-full border border-slate-200 text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-2">{t('Sản phẩm / Mã HS', 'Product / HS Code')}</th>
                  <th className="p-2 text-center">{t('SL', 'Qty')}</th>
                  <th className="p-2 text-right">{t('Cân nặng', 'Weight')}</th>
                  <th className="p-2 text-right">{t('Thành tiền', 'Amount')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {packingOrder.sellerItems.map((it, idx) => (
                  <tr key={idx}>
                    <td className="p-2">
                      <div className="font-bold text-slate-900">{itemDisplayName(it)}{it.variantLabel ? ` · ${it.variantLabel}` : ''}</div>
                      <div className="font-mono text-[10px] text-slate-500">HS {it.hsCode} {it.variantSku ? `· ${it.variantSku}` : it.sku ? `· ${it.sku}` : ''}</div>
                    </td>
                    <td className="p-2 text-center font-bold">{it.qty}</td>
                    <td className="p-2 text-right">{((it.weightKg || 0.5) * it.qty).toFixed(2)} kg</td>
                    <td className="p-2 text-right font-bold">${Number(it.lineTotalUSD || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            {(packingOrder.giftWrap || packingOrder.orderNote) && (
              <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-2.5 text-rose-900 space-y-0.5">
                {packingOrder.giftWrap && <div className="font-bold">{t('Yêu cầu gói quà', 'Gift wrap requested')}{packingOrder.giftMessage ? ` — “${packingOrder.giftMessage}”` : ''}</div>}
                {packingOrder.orderNote && <div>{t('Ghi chú của khách', 'Buyer note')}: {packingOrder.orderNote}</div>}
              </div>
            )}

            <div className="border-t border-slate-200 pt-3 space-y-1 text-xs">
              {Number(packingOrder.refundedDeductionUSD || 0) > 0 && (
                <>
                  <div className="flex items-center justify-between text-slate-600 tabular-nums">
                    <span>{t('Tổng giá trị hàng gốc:', 'Gross items subtotal:')}</span>
                    <span>${Number(packingOrder.grossRevenueUSD || 0).toFixed(2)}</span>
                  </div>
                  <div className="flex items-center justify-between text-rose-700 tabular-nums">
                    <span>{t('Khấu trừ hoàn tiền:', 'Refund deduction:')}</span>
                    <span>-${Number(packingOrder.refundedDeductionUSD).toFixed(2)}</span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between font-bold text-sm tabular-nums">
                <span>{t('Tổng doanh thu xưởng:', 'Total Workshop Revenue:')}</span>
                <span className="text-brand-700">${Number(packingOrder.sellerRevenueUSD || 0).toFixed(2)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button type="button" onClick={() => setPackingOrder(null)} className="rounded-xl border border-slate-300 px-4 py-2 font-semibold">{t('Đóng', 'Close')}</button>
              <button type="button" onClick={() => window.print()} className="portal-primary !py-2">
                <Printer size={14} /> {t('In phiếu đóng gói', 'Print Packing Slip')}
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
    </div>
  );
}
