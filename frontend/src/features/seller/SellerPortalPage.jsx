import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { Plus, Globe } from 'lucide-react';
import { useNotice } from '../../context/NoticeContext.jsx';
import { apiRequest } from '../../utils/api.js';
import EChartBox from '../../components/EChartBox.jsx';

const sectionTitles = {
  overview: 'Tổng quan xưởng',
  products: 'Sản phẩm và tồn kho',
  orders: 'Đơn hàng của xưởng'
};

export default function SellerPortalPage({ section }) {
  const showToast = useNotice();
  const [products, setProducts] = useState([]);
  const [orderData, setOrderData] = useState({ orders: [], summary: { totalOrders: 0, totalSellerRevenueUSD: 0, byCountry: [] } });
  const [showAdd, setShowAdd] = useState(false);

  const [form, setForm] = useState({
    sku: '',
    nameEn: '',
    nameVi: '',
    category: 'handicrafts',
    hsCode: '4602.12',
    priceUSD: 35,
    weightKg: 0.6,
    length: 30,
    width: 24,
    height: 12,
    stock: 40
  });

  const loadData = useCallback(async () => {
    const [catalog, sales] = await Promise.all([
      section !== 'orders' ? apiRequest('/api/products/seller/mine') : null,
      section !== 'products' ? apiRequest('/api/orders/seller') : null
    ]);
    if (catalog) setProducts(catalog.products || []);
    if (sales) setOrderData(sales);
  }, [section]);

  useEffect(() => {
    setShowAdd(false);
    loadData().catch((err) => showToast(err.message, 'error'));
  }, [loadData, showToast]);

  const countryChartOption = useMemo(() => {
    const rows = orderData.summary?.byCountry || [];
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 45, right: 20, top: 20, bottom: 30 },
      xAxis: { type: 'category', data: rows.map((r) => r.country) },
      yAxis: { type: 'value', axisLabel: { formatter: '${value}' } },
      series: [
        {
          name: 'Workshop Export Revenue (USD)',
          type: 'bar',
          data: rows.map((r) => r.revenueUSD),
          itemStyle: { color: '#a6512b', borderRadius: [6, 6, 0, 0] }
        }
      ]
    };
  }, [orderData]);

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    try {
      await apiRequest('/api/products', {
        method: 'POST',
        body: {
          sku: form.sku || undefined,
          name: { en: form.nameEn, vi: form.nameVi || form.nameEn },
          shortDesc: { en: `Export-grade ${form.nameEn} from Vietnam`, vi: `${form.nameVi || form.nameEn} xuất khẩu` },
          description: { en: `Direct workshop export product (${form.hsCode}).`, vi: `Sản phẩm xuất khẩu trực tiếp từ xưởng (${form.hsCode}).` },
          category: form.category,
          hsCode: form.hsCode,
          priceUSD: Number(form.priceUSD),
          weightKg: Number(form.weightKg),
          dimensionsCm: { length: Number(form.length), width: Number(form.width), height: Number(form.height) },
          stock: Number(form.stock)
        }
      });
      showToast('Created new workshop export product!');
      setShowAdd(false);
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

  return (
    <div className="portal-content space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{sectionTitles[section]}</h1>
        {section === 'products' && (
          <button type="button" onClick={() => setShowAdd(!showAdd)} className="portal-primary">
            <Plus size={17} aria-hidden="true" /> Thêm sản phẩm
          </button>
        )}
      </header>

      {/* KPIs + Country Mini Chart */}
      {section === 'overview' && <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-4 grid grid-cols-1 gap-4">
          <div className="card-glass p-5">
            <div className="text-xs text-slate-500">Doanh thu của xưởng</div>
            <div className="text-3xl font-extrabold text-brand-700 mt-1">
              ${orderData.summary.totalSellerRevenueUSD.toLocaleString()}
            </div>
          </div>
          <div className="card-glass p-5 flex justify-between">
            <div>
              <div className="text-xs text-slate-500">Sản phẩm của xưởng</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{products.length}</div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Đơn hàng của xưởng</div>
              <div className="text-2xl font-extrabold text-slate-900 mt-1">{orderData.summary.totalOrders}</div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 card-glass p-4">
          <div className="text-xs font-bold text-slate-700 uppercase mb-1 flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-brand-600" /> Workshop Revenue by Destination Country (USD)
          </div>
          <EChartBox option={countryChartOption} height={190} />
        </div>
      </div>}

      {/* Add Product Form */}
      {section === 'products' && showAdd && (
        <form onSubmit={handleCreateProduct} className="card-glass p-5 bg-brand-50/40 border-brand-200 grid sm:grid-cols-3 gap-3 text-sm">
          <input required value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} placeholder="Product Name (English)" className="border rounded-xl px-3 py-2 bg-white" />
          <input required value={form.nameVi} onChange={(e) => setForm({ ...form, nameVi: e.target.value })} placeholder="Tên sản phẩm (Tiếng Việt)" className="border rounded-xl px-3 py-2 bg-white" />
          <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="border rounded-xl px-3 py-2 bg-white">
            <option value="handicrafts">Handicrafts & Rattan (HS 4602.12)</option>
            <option value="ceramics">Artisan Ceramics (HS 6912.00)</option>
            <option value="coffee_tea">Coffee & Tea (HS 0901.21)</option>
            <option value="silk_textiles">Silk & Brocade (HS 6214.10)</option>
          </select>
          <input value={form.hsCode} onChange={(e) => setForm({ ...form, hsCode: e.target.value })} placeholder="HS Code" className="border rounded-xl px-3 py-2 bg-white font-mono" />
          <input type="number" step="0.5" value={form.priceUSD} onChange={(e) => setForm({ ...form, priceUSD: e.target.value })} placeholder="Price USD" className="border rounded-xl px-3 py-2 bg-white" />
          <input type="number" step="0.05" value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: e.target.value })} placeholder="Weight (kg)" className="border rounded-xl px-3 py-2 bg-white" />
          <input type="number" value={form.length} onChange={(e) => setForm({ ...form, length: e.target.value })} placeholder="Length (cm)" className="border rounded-xl px-3 py-2 bg-white" />
          <input type="number" value={form.width} onChange={(e) => setForm({ ...form, width: e.target.value })} placeholder="Width (cm)" className="border rounded-xl px-3 py-2 bg-white" />
          <input type="number" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} placeholder="Height (cm)" className="border rounded-xl px-3 py-2 bg-white" />
          <div className="sm:col-span-3 flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdd(false)} className="px-4 py-2 rounded-xl bg-slate-200 text-slate-700 font-semibold">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl portal-primary">Lưu sản phẩm</button>
          </div>
        </form>
      )}

      {section === 'products' && (
        <div className="card-glass overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="p-3">SKU / HS</th>
                <th className="p-3">Product</th>
                <th className="p-3">Price (USD)</th>
                <th className="p-3">Weight / Dims</th>
                <th className="p-3">Stock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50">
                  <td className="p-3 font-mono">
                    <div className="font-bold text-slate-900">{p.sku}</div>
                    <div className="text-brand-700">HS {p.hsCode}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{p.name.en}</div>
                    <div className="text-slate-500">{p.name.vi}</div>
                  </td>
                  <td className="p-3 font-bold text-brand-700">${p.priceUSD}</td>
                  <td className="p-3 text-slate-600">
                    {p.weightKg}kg ({p.dimensionsCm.length}×{p.dimensionsCm.width}×{p.dimensionsCm.height}cm)
                  </td>
                  <td className="p-3">
                    <div className="inline-flex items-center gap-2">
                      <button onClick={() => quickUpdateStock(p, -5)} className="px-2 py-0.5 rounded bg-slate-200 font-bold">-5</button>
                      <span className="font-bold w-8 text-center">{p.stock}</span>
                      <button onClick={() => quickUpdateStock(p, 10)} className="px-2 py-0.5 rounded bg-brand-100 text-brand-800 font-bold">+10</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {section === 'orders' && (
        <div className="card-glass overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="p-3">Order #</th>
                <th className="p-3">Destination</th>
                <th className="p-3">Workshop Items</th>
                <th className="p-3">Seller Revenue</th>
                <th className="p-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orderData.orders.map((o) => (
                  <tr key={o._id} className="hover:bg-slate-50">
                    <td className="p-3 font-mono font-bold text-slate-900">{o.orderNumber}</td>
                    <td className="p-3 font-semibold">{o.destinationCountry} ({o.carrierName})</td>
                    <td className="p-3">
                      {o.sellerItems.map((it, idx) => (
                        <div key={idx}>{it.nameEn} × {it.qty}</div>
                      ))}
                    </td>
                    <td className="p-3 font-bold text-brand-700">${o.sellerRevenueUSD.toFixed(2)}</td>
                    <td className="p-3"><span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold uppercase">{o.status}</span></td>
                  </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
