import React, { lazy, Suspense, useCallback, useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Archive, Camera, ExternalLink, Eye, Globe, PackageCheck, Pencil, Plus, Printer, RotateCcw, Search, Users, X } from 'lucide-react';
import { useNotice } from '../../context/NoticeContext.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { apiRequest, uploadImages } from '../../utils/api.js';

const BarChartBox = lazy(() => import('../../components/BarChartBox.jsx'));

const sectionTitles = {
  overview: 'Tổng quan xưởng',
  products: 'Sản phẩm và tồn kho',
  orders: 'Đơn hàng của xưởng'
};

const orderStatusMeta = {
  pending_payment: { label: 'Chờ thanh toán', cls: 'bg-slate-100 text-slate-700' },
  paid: { label: 'Đã thanh toán', cls: 'bg-sky-100 text-sky-800' },
  processing: { label: 'Đang xử lý', cls: 'bg-amber-100 text-amber-800' },
  packed: { label: 'Đã đóng gói', cls: 'bg-indigo-100 text-indigo-800' },
  customs_clearance: { label: 'Đang thông quan', cls: 'bg-violet-100 text-violet-800' },
  cleared: { label: 'Đã thông quan', cls: 'bg-teal-100 text-teal-800' },
  in_transit: { label: 'Đang vận chuyển', cls: 'bg-blue-100 text-blue-800' },
  delivered: { label: 'Đã giao', cls: 'bg-emerald-100 text-emerald-800' },
  cancelled: { label: 'Đã hủy', cls: 'bg-rose-100 text-rose-800' }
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
    () => (orderData.orders || []).filter((o) => o.status !== 'cancelled').length,
    [orderData.orders]
  );
  const cancelledOrdersCount = (orderData.orders || []).length - validOrdersCount;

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
      if (orderStatusFilter !== 'all' && o.status !== orderStatusFilter) return false;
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
          name: 'Doanh thu xưởng (USD)',
          type: 'bar',
          data: rows.map((r) => r.revenueUSD),
          itemStyle: { color: '#a6512b', borderRadius: [6, 6, 0, 0] }
        }
      ]
    };
  }, [orderData]);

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
      showToast('Đã cập nhật hồ sơ & nhận diện xưởng.');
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
      showToast(`Đã tải lên ${urls.length} ảnh thành công.`);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingField('');
    }
  };

  const handleMarkReadyToShip = async (order) => {
    setReadyBusyId(order._id);
    try {
      const res = await apiRequest(`/api/orders/${order._id}/seller-ready`, { method: 'PATCH', body: {} });
      const prog = res?.workshopProgress;
      if (prog && prog.totalWorkshops > 1 && !prog.allReady) {
        showToast(`Đã xác nhận bàn giao cho đơn ${order.orderNumber} (${prog.readyCount}/${prog.totalWorkshops} xưởng đã đóng gói).`);
      } else {
        showToast(`Đơn ${order.orderNumber} đã chuyển sang "Đã đóng gói · Sẵn sàng giao vận".`);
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
      stock: p.stock ?? 0,
      imagesText: (p.images || []).join('\n'),
      isActive: p.isActive !== false
    });
    setShowForm(true);
  };

  const handleSaveProduct = async (e) => {
    e.preventDefault();
    const numericPrice = Number(form.priceUSD);
    const images = form.imagesText
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const hasCustomTier = form.tier5USD !== '' || form.tier15USD !== '';
    const tierPricing = hasCustomTier
      ? [
          { minQty: 5, priceUSD: Number(form.tier5USD || (numericPrice * 0.92).toFixed(2)) },
          { minQty: 15, priceUSD: Number(form.tier15USD || (numericPrice * 0.85).toFixed(2)) }
        ]
      : undefined;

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
      stock: Number(form.stock),
      isActive: Boolean(form.isActive),
      ...(images.length > 0 ? { images } : {})
    };

    try {
      if (editingId) {
        await apiRequest(`/api/products/${editingId}`, {
          method: 'PUT',
          body: payload
        });
        showToast('Đã cập nhật thông tin sản phẩm.');
      } else {
        await apiRequest('/api/products', {
          method: 'POST',
          body: {
            ...payload,
            sku: form.sku.trim() || undefined
          }
        });
        showToast('Đã tạo sản phẩm xuất khẩu mới.');
      }
      setShowForm(false);
      setEditingId(null);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleArchiveProduct = async (prod) => {
    if (!window.confirm(`Bạn muốn ẩn/ngừng bán sản phẩm "${prod.name.vi}"?`)) return;
    try {
      await apiRequest(`/api/products/${prod._id}`, { method: 'DELETE' });
      showToast(`Đã ẩn sản phẩm ${prod.sku}.`);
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
      showToast(`Đã mở bán lại sản phẩm ${prod.sku}.`);
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const quickUpdateStock = async (prod, delta) => {
    try {
      await apiRequest(`/api/products/${prod._id}`, {
        method: 'PUT',
        body: { stock: Math.max(0, prod.stock + delta) }
      });
      await loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const statusBadge = (status) => {
    const meta = orderStatusMeta[status] || { label: status, cls: 'bg-slate-100 text-slate-700' };
    return <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${meta.cls}`}>{meta.label}</span>;
  };

  return (
    <div className="portal-content space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{sectionTitles[section]}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {section === 'overview' && (user?._id || user?.id) && (
            <Link
              to={`/vi/workshops/${user._id || user.id}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
            >
              <ExternalLink size={14} /> Xem trước gian hàng
            </Link>
          )}
          {section === 'products' && (
            <button type="button" onClick={openCreateForm} className="portal-primary">
              <Plus size={17} aria-hidden="true" /> Thêm sản phẩm
            </button>
          )}
        </div>
      </header>

      {section === 'overview' && (
        <div className="space-y-6 min-w-0">
          <div className="grid gap-5 lg:grid-cols-12 min-w-0">
            <div className="lg:col-span-4 grid grid-cols-1 gap-4 min-w-0">
              <div className="card-glass p-5 min-w-0">
                <div className="text-xs text-slate-500">Doanh thu của xưởng (không gồm đơn hủy)</div>
                <div className="text-3xl font-semibold text-[#944320] mt-1.5 tabular-nums">
                  ${Number(orderData.summary.totalSellerRevenueUSD || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
              </div>
              <div className="card-glass p-5 grid grid-cols-3 gap-2 sm:gap-3 min-w-0">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">SP đang bán</div>
                  <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{activeProductsCount}</div>
                  {archivedProductsCount > 0 && (
                    <div className="text-xs text-slate-500 mt-0.5">({archivedProductsCount} ẩn)</div>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Đơn hợp lệ</div>
                  <div className="text-2xl font-semibold text-slate-900 mt-1 tabular-nums">{validOrdersCount}</div>
                  {cancelledOrdersCount > 0 && (
                    <div className="text-xs text-slate-500 mt-0.5">({cancelledOrdersCount} hủy)</div>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-xs text-slate-500 inline-flex items-center gap-1"><Users size={12} /> Theo dõi</div>
                  <div className="text-2xl font-semibold text-[#944320] mt-1 tabular-nums">{followerCount}</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-8 card-glass p-5 min-w-0 overflow-hidden">
              <div className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#944320] shrink-0" /> Doanh thu xưởng theo thị trường xuất khẩu (USD)
              </div>
              <Suspense fallback={<div role="status" style={{ height: 196 }}>Đang tải biểu đồ…</div>}>
                <BarChartBox option={countryChartOption} height={196} />
              </Suspense>
            </div>
          </div>

          <form onSubmit={handleSaveBio} className="card-glass p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">Hồ sơ, nhận diện & Chính sách MOQ của xưởng</h2>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="ws-banner" className="block font-bold text-slate-700 mb-1">Ảnh bìa gian hàng (Banner)</label>
                <div className="flex gap-2">
                  <input id="ws-banner" value={workshopBanner} onChange={(e) => setWorkshopBanner(e.target.value)} placeholder="URL ảnh hoặc tải file lên…" className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2" />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold hover:bg-slate-50">
                    <Camera size={14} /> {uploadingField === 'banner' ? 'Đang tải…' : 'Tải lên'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { handleUploadImageFor('banner', e.target.files); e.target.value = ''; }} />
                  </label>
                </div>
              </div>
              <div>
                <label htmlFor="ws-logo" className="block font-bold text-slate-700 mb-1">Logo xưởng</label>
                <div className="flex gap-2">
                  <input id="ws-logo" value={workshopLogo} onChange={(e) => setWorkshopLogo(e.target.value)} placeholder="URL logo hoặc tải file lên…" className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2" />
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold hover:bg-slate-50">
                    <Camera size={14} /> {uploadingField === 'logo' ? 'Đang tải…' : 'Tải lên'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { handleUploadImageFor('logo', e.target.files); e.target.value = ''; }} />
                  </label>
                </div>
              </div>
              <div>
                <label htmlFor="bio-vi" className="block font-bold text-slate-700 mb-1">Giới thiệu xưởng (Tiếng Việt)</label>
                <textarea
                  id="bio-vi"
                  rows={3}
                  value={bioVi}
                  onChange={(e) => setBioVi(e.target.value)}
                  placeholder="Mô tả lịch sử làng nghề, chất liệu và tiêu chuẩn xuất khẩu…"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="bio-en" className="block font-bold text-slate-700 mb-1">Workshop Bio (English)</label>
                <textarea
                  id="bio-en"
                  rows={3}
                  value={bioEn}
                  onChange={(e) => setBioEn(e.target.value)}
                  placeholder="Describe your craft heritage, materials, and export standards…"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="moq-vi" className="block font-bold text-slate-700 mb-1">Chính sách đặt sỉ / MOQ (Tiếng Việt)</label>
                <input
                  id="moq-vi"
                  value={moqVi}
                  onChange={(e) => setMoqVi(e.target.value)}
                  placeholder="VD: Nhận đơn sỉ từ 5 sp, khắc logo riêng từ 20 sp, giao hàng 7-10 ngày."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="moq-en" className="block font-bold text-slate-700 mb-1">Wholesale & MOQ Policy (English)</label>
                <input
                  id="moq-en"
                  value={moqEn}
                  onChange={(e) => setMoqEn(e.target.value)}
                  placeholder="e.g., MOQ 5 pcs wholesale, custom branding from 20 pcs, 7-10 days lead time."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button type="submit" disabled={bioSaving} className="portal-primary !py-2">
                {bioSaving ? 'Đang lưu…' : 'Lưu hồ sơ xưởng'}
              </button>
            </div>
          </form>
        </div>
      )}

      {section === 'products' && showForm && (
        <form onSubmit={handleSaveProduct} className="card-glass p-5 bg-amber-50/40 border-amber-200 grid sm:grid-cols-3 gap-3 text-xs">
          <div className="sm:col-span-3 flex items-center justify-between border-b border-amber-200 pb-2">
            <h2 className="text-sm font-extrabold text-slate-900">{editingId ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm xuất khẩu mới'}</h2>
            <button type="button" aria-label="Đóng biểu mẫu" onClick={() => { setShowForm(false); setEditingId(null); }} className="p-1 text-slate-500 hover:text-slate-800">
              <X size={18} />
            </button>
          </div>

          <div>
            <label htmlFor="prod-name-en" className="block font-bold text-slate-700 mb-1">Tên sản phẩm (Tiếng Anh) *</label>
            <input id="prod-name-en" required value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} placeholder="VD: Handwoven Bamboo Basket" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-name-vi" className="block font-bold text-slate-700 mb-1">Tên sản phẩm (Tiếng Việt) *</label>
            <input id="prod-name-vi" required value={form.nameVi} onChange={(e) => setForm({ ...form, nameVi: e.target.value })} placeholder="VD: Giỏ mây tre đan tay" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-category" className="block font-bold text-slate-700 mb-1">Danh mục</label>
            <select id="prod-category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm">
              <option value="handicrafts">Mây tre & Thủ công (HS 4602.12)</option>
              <option value="ceramics">Gốm sứ mỹ nghệ (HS 6912.00)</option>
              <option value="coffee_tea">Cà phê & Trà đặc sản (HS 0901.21)</option>
              <option value="silk_textiles">Lụa & Thổ cẩm (HS 6214.10)</option>
            </select>
          </div>

          {!editingId && (
            <div>
              <label htmlFor="prod-sku" className="block font-bold text-slate-700 mb-1">Mã SKU (để trống tự tạo)</label>
              <input id="prod-sku" value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="VB-BAM-001" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white font-mono text-sm" />
            </div>
          )}
          <div>
            <label htmlFor="prod-hs" className="block font-bold text-slate-700 mb-1">Mã HS xuất khẩu</label>
            <input id="prod-hs" value={form.hsCode} onChange={(e) => setForm({ ...form, hsCode: e.target.value })} placeholder="4602.12" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white font-mono text-sm" />
          </div>
          <div>
            <label htmlFor="prod-price" className="block font-bold text-slate-700 mb-1">Giá lẻ (USD) *</label>
            <input id="prod-price" type="number" step="0.5" min="1" required value={form.priceUSD} onChange={(e) => setForm({ ...form, priceUSD: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-stock" className="block font-bold text-slate-700 mb-1">Tồn kho *</label>
            <input id="prod-stock" type="number" min="0" required value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>

          <div>
            <label htmlFor="prod-tier5" className="block font-bold text-slate-700 mb-1">Giá sỉ từ 5 sp (USD, trống = 92%)</label>
            <input id="prod-tier5" type="number" step="0.01" min="0.5" value={form.tier5USD} onChange={(e) => setForm({ ...form, tier5USD: e.target.value })} placeholder={String((Number(form.priceUSD || 0) * 0.92).toFixed(2))} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-tier15" className="block font-bold text-slate-700 mb-1">Giá sỉ từ 15 sp (USD, trống = 85%)</label>
            <input id="prod-tier15" type="number" step="0.01" min="0.5" value={form.tier15USD} onChange={(e) => setForm({ ...form, tier15USD: e.target.value })} placeholder={String((Number(form.priceUSD || 0) * 0.85).toFixed(2))} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-weight" className="block font-bold text-slate-700 mb-1">Cân nặng thực (kg) *</label>
            <input id="prod-weight" type="number" step="0.05" min="0.05" required value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>

          <div>
            <label htmlFor="prod-length" className="block font-bold text-slate-700 mb-1">Dài kiện hàng (cm)</label>
            <input id="prod-length" type="number" min="1" value={form.length} onChange={(e) => setForm({ ...form, length: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-width" className="block font-bold text-slate-700 mb-1">Rộng kiện hàng (cm)</label>
            <input id="prod-width" type="number" min="1" value={form.width} onChange={(e) => setForm({ ...form, width: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>
          <div>
            <label htmlFor="prod-height" className="block font-bold text-slate-700 mb-1">Cao kiện hàng (cm)</label>
            <input id="prod-height" type="number" min="1" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
          </div>

          <div className="sm:col-span-3 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-short-vi" className="block font-bold text-slate-700 mb-1">Mô tả ngắn (Tiếng Việt)</label>
              <input id="prod-short-vi" value={form.shortDescVi} onChange={(e) => setForm({ ...form, shortDescVi: e.target.value })} placeholder="Tóm tắt 1 dòng về sản phẩm…" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
            </div>
            <div>
              <label htmlFor="prod-short-en" className="block font-bold text-slate-700 mb-1">Short Description (English)</label>
              <input id="prod-short-en" value={form.shortDescEn} onChange={(e) => setForm({ ...form, shortDescEn: e.target.value })} placeholder="One-line product summary…" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
            </div>
            <div>
              <label htmlFor="prod-desc-vi" className="block font-bold text-slate-700 mb-1">Mô tả chi tiết & đóng gói (Tiếng Việt)</label>
              <textarea id="prod-desc-vi" rows={2} value={form.descriptionVi} onChange={(e) => setForm({ ...form, descriptionVi: e.target.value })} placeholder="Chất liệu, cách bảo quản, quy cách đóng gói xuất khẩu…" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
            </div>
            <div>
              <label htmlFor="prod-desc-en" className="block font-bold text-slate-700 mb-1">Full Description & Export Packing (English)</label>
              <textarea id="prod-desc-en" rows={2} value={form.descriptionEn} onChange={(e) => setForm({ ...form, descriptionEn: e.target.value })} placeholder="Materials, care, and export packaging specs…" className="w-full border border-slate-300 rounded-xl px-3 py-2 bg-white text-sm" />
            </div>
          </div>

          <div className="sm:col-span-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="prod-images" className="block font-bold text-slate-700">Ảnh sản phẩm (tải ảnh trực tiếp hoặc dán URL, mỗi dòng 1 ảnh)</label>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-bold text-amber-900 hover:bg-amber-50">
                <Camera size={14} /> {uploadingField === 'product' ? 'Đang tải ảnh…' : 'Tải ảnh từ máy (JPG/PNG/WebP)'}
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
                      aria-label="Xóa ảnh"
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
              Đang mở bán trên cửa hàng
            </label>
          )}
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => { setShowForm(false); setEditingId(null); }} className="px-4 py-2 rounded-xl bg-slate-200 text-slate-700 font-semibold text-sm">Hủy</button>
            <button type="submit" className="px-5 py-2 rounded-xl portal-primary text-sm">{editingId ? 'Lưu cập nhật' : 'Lưu sản phẩm'}</button>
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
                placeholder="Tìm theo tên sản phẩm, SKU, mã HS…"
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5"
              />
            </div>
            <select
              aria-label="Lọc trạng thái sản phẩm"
              value={productStatusFilter}
              onChange={(e) => setProductStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
            >
              <option value="all">Tất cả ({products.length})</option>
              <option value="active">Đang bán ({activeProductsCount})</option>
              <option value="archived">Đã ẩn ({archivedProductsCount})</option>
            </select>
          </div>

          <div className="card-glass overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="p-3">SKU / Mã HS</th>
                  <th className="p-3">Sản phẩm</th>
                  <th className="p-3">Giá (USD)</th>
                  <th className="p-3">Cân / Kích thước</th>
                  <th className="p-3">Tồn kho</th>
                  <th className="p-3">Trạng thái</th>
                  <th className="p-3">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr><td colSpan={7} className="p-6 text-center text-slate-500">Không có sản phẩm phù hợp bộ lọc.</td></tr>
                ) : filteredProducts.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono whitespace-nowrap">
                      <div className="font-semibold text-slate-900">{p.sku}</div>
                      <div className="text-[#944320]">HS {p.hsCode}</div>
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        {p.images?.[0] && (
                          <img src={p.images[0]} alt="" className="h-9 w-9 rounded-lg object-cover bg-stone-100 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900">{p.name.vi}</div>
                          <div className="text-slate-500">{p.name.en}</div>
                        </div>
                      </div>
                    </td>
                    <td className="p-3 whitespace-nowrap tabular-nums">
                      <div className="font-semibold text-[#944320]">${Number(p.priceUSD || 0).toFixed(2)}</div>
                      {p.tierPricing?.length > 0 && (
                        <div className="text-xs text-slate-500">
                          {p.tierPricing.map((t) => `${t.minQty}+: $${Number(t.priceUSD || 0).toFixed(2)}`).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-slate-600 whitespace-nowrap tabular-nums">
                      {p.weightKg}kg ({p.dimensionsCm.length}×{p.dimensionsCm.width}×{p.dimensionsCm.height}cm)
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 tabular-nums">
                        <button type="button" onClick={() => quickUpdateStock(p, -5)} className="px-2 py-0.5 rounded bg-slate-200 font-medium">-5</button>
                        <span className="font-semibold w-8 text-center">{p.stock}</span>
                        <button type="button" onClick={() => quickUpdateStock(p, 10)} className="px-2 py-0.5 rounded bg-[#f6e7dc] text-[#944320] font-medium">+10</button>
                      </div>
                    </td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${p.isActive !== false ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                        {p.isActive !== false ? 'Đang bán' : 'Đã ẩn'}
                      </span>
                    </td>
                    <td className="p-3 space-x-1.5 whitespace-nowrap">
                      <Link
                        to={`/vi/products/${p.slug}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-100"
                        title="Xem trước sản phẩm"
                      >
                        <Eye size={12} />
                      </Link>
                      <button type="button" onClick={() => openEditForm(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 font-semibold hover:bg-slate-100">
                        <Pencil size={12} /> Sửa
                      </button>
                      {p.isActive !== false ? (
                        <button type="button" onClick={() => handleArchiveProduct(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50">
                          <Archive size={12} /> Ẩn
                        </button>
                      ) : (
                        <button type="button" onClick={() => handleRestoreProduct(p)} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 text-emerald-700 font-semibold hover:bg-emerald-50">
                          <RotateCcw size={12} /> Hiện lại
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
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
                placeholder="Tìm mã đơn, quốc gia, hãng vận chuyển, tên sản phẩm…"
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5"
              />
            </div>
            <select
              aria-label="Lọc trạng thái đơn hàng"
              value={orderStatusFilter}
              onChange={(e) => { setOrderStatusFilter(e.target.value); setOrderPage(1); }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
            >
              <option value="all">Mọi trạng thái ({orderData.orders.length})</option>
              {Object.entries(orderStatusMeta).map(([key, meta]) => (
                <option key={key} value={key}>{meta.label}</option>
              ))}
            </select>
          </div>

          <div className="card-glass overflow-x-auto">
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-medium">
                <tr>
                  <th className="p-3">Mã đơn</th>
                  <th className="p-3">Thị trường / Hãng</th>
                  <th className="p-3">Sản phẩm của xưởng</th>
                  <th className="p-3">Doanh thu xưởng</th>
                  <th className="p-3">Trạng thái</th>
                  <th className="p-3">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paginatedOrders.length === 0 ? (
                  <tr><td colSpan={6} className="p-6 text-center text-slate-500">Không tìm thấy đơn hàng phù hợp.</td></tr>
                ) : paginatedOrders.map((o) => (
                  <tr key={o._id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      <div>{o.orderNumber}</div>
                      {o.createdAt && <div className="text-xs font-normal text-slate-400">{new Date(o.createdAt).toLocaleDateString('vi-VN')}</div>}
                    </td>
                    <td className="p-3 font-medium whitespace-nowrap">{o.destinationCountry} ({o.carrierName})</td>
                    <td className="p-3">
                      {o.sellerItems.map((it, idx) => (
                        <div key={idx}>{it.nameVi || it.nameEn} × {it.qty}</div>
                      ))}
                    </td>
                    <td className="p-3 font-semibold text-[#944320] whitespace-nowrap tabular-nums">${Number(o.sellerRevenueUSD || 0).toFixed(2)}</td>
                    <td className="p-3">
                      <div className="space-y-1">
                        <div>{statusBadge(o.status)}</div>
                        {o.totalWorkshopsCount > 1 && ['paid', 'processing', 'packed'].includes(o.status) && (
                          <div className="text-xs font-medium text-slate-500">
                            {o.readyWorkshopsCount || 0}/{o.totalWorkshopsCount} xưởng đã đóng gói
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="p-3 whitespace-nowrap space-x-1.5">
                      {['paid', 'processing'].includes(o.status) && (
                        o.sellerReady ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-medium text-emerald-800">
                            <PackageCheck size={12} /> Xưởng đã bàn giao
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={readyBusyId === o._id}
                            onClick={() => handleMarkReadyToShip(o)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#944320] px-2.5 py-1 font-medium text-white hover:bg-[#7b371a] disabled:opacity-50"
                          >
                            <PackageCheck size={12} /> {readyBusyId === o._id ? 'Đang cập nhật…' : 'Sẵn sàng giao'}
                          </button>
                        )
                      )}
                      <button
                        type="button"
                        onClick={() => setPackingOrder(o)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 font-semibold hover:bg-slate-100"
                      >
                        <Printer size={12} /> Phiếu đóng gói
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {totalOrderPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600 px-1">
              <span>Hiển thị {paginatedOrders.length} / {filteredOrders.length} đơn</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeOrderPage <= 1}
                  onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40"
                >
                  ← Trước
                </button>
                <span className="font-bold">Trang {safeOrderPage} / {totalOrderPages}</span>
                <button
                  type="button"
                  disabled={safeOrderPage >= totalOrderPages}
                  onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1 font-semibold disabled:opacity-40"
                >
                  Sau →
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Packing Slip Modal */}
      {packingOrder && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="text-[11px] font-bold uppercase text-brand-700">Phiếu đóng gói xuất khẩu (Packing Slip)</div>
                <h2 className="text-lg font-extrabold font-mono text-slate-900">{packingOrder.orderNumber}</h2>
                <div className="text-slate-500">
                  Xưởng: {user?.shopName || user?.name} · Điểm đến: <strong>{packingOrder.destinationCountry}</strong> ({packingOrder.carrierName})
                </div>
              </div>
              <button type="button" aria-label="Đóng" onClick={() => setPackingOrder(null)} className="p-1 text-slate-500 hover:text-slate-800 print:hidden">
                <X size={18} />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div>Người nhận: <strong>{packingOrder.buyerName || 'Khách quốc tế'}</strong>{packingOrder.shippingCity ? ` · ${packingOrder.shippingCity}` : ''}</div>
                <div>Ngày đặt: <strong>{packingOrder.createdAt ? new Date(packingOrder.createdAt).toLocaleString('vi-VN') : '-'}</strong>{packingOrder.incoterms ? ` · ${packingOrder.incoterms}` : ''}</div>
              </div>
              <span>Trạng thái: {statusBadge(packingOrder.status)}</span>
            </div>

            <table className="w-full border border-slate-200 text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-2">Sản phẩm / Mã HS</th>
                  <th className="p-2 text-center">SL</th>
                  <th className="p-2 text-right">Cân nặng</th>
                  <th className="p-2 text-right">Thành tiền</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {packingOrder.sellerItems.map((it, idx) => (
                  <tr key={idx}>
                    <td className="p-2">
                      <div className="font-bold text-slate-900">{it.nameVi || it.nameEn}</div>
                      <div className="font-mono text-[10px] text-slate-500">HS {it.hsCode} {it.sku ? `· ${it.sku}` : ''}</div>
                    </td>
                    <td className="p-2 text-center font-bold">{it.qty}</td>
                    <td className="p-2 text-right">{((it.weightKg || 0.5) * it.qty).toFixed(2)} kg</td>
                    <td className="p-2 text-right font-bold">${Number(it.lineTotalUSD || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex items-center justify-between border-t border-slate-200 pt-3 font-bold text-sm">
              <span>Tổng doanh thu xưởng:</span>
              <span className="text-brand-700">${Number(packingOrder.sellerRevenueUSD || 0).toFixed(2)}</span>
            </div>

            <div className="flex justify-end gap-2 pt-2 print:hidden">
              <button type="button" onClick={() => setPackingOrder(null)} className="rounded-xl border border-slate-300 px-4 py-2 font-semibold">Đóng</button>
              <button type="button" onClick={() => window.print()} className="portal-primary !py-2">
                <Printer size={14} /> In phiếu đóng gói
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
