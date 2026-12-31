import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileCheck2, PackageCheck, Truck } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import ProductCard from '../components/ProductCard.jsx';

const categoryImages = {
  handicrafts: 'https://images.unsplash.com/photo-1616486029423-aaa4789e8c9a?auto=format&fit=crop&w=600&q=80',
  ceramics: 'https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261?auto=format&fit=crop&w=600&q=80',
  coffee_tea: 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?auto=format&fit=crop&w=600&q=80',
  silk_textiles: 'https://images.unsplash.com/photo-1528459801416-a9e53bbf4e17?auto=format&fit=crop&w=600&q=80'
};

export default function HomePage() {
  const { lang, t, trackEvent, syncSeoHead, recentlyViewed } = useStorefront();
  const [featured, setFeatured] = useState([]);
  const [featuredStatus, setFeaturedStatus] = useState('loading');
  const [campaigns, setCampaigns] = useState([]);
  const vi = lang === 'vi';
  const prefix = `/${lang}`;

  useEffect(() => {
    syncSeoHead({
      title:
        lang === 'vi'
          ? 'VietBridge Export — Nền tảng TMĐT Xuất khẩu vi mô xuyên biên giới'
          : 'VietBridge Export — Cross-Border Micro-Export Marketplace',
      description: t.hero.subtitle
    });
    trackEvent('page_view');
    const controller = new AbortController();
    apiRequest('/api/products?featured=true&limit=4', { signal: controller.signal })
      .then((d) => {
        setFeatured(d.products || []);
        setFeaturedStatus('ready');
      })
      .catch((err) => {
        if (err.name !== 'AbortError') setFeaturedStatus('error');
      });
    apiRequest('/api/marketing/campaigns', { signal: controller.signal })
      .then((d) => setCampaigns(d.campaigns || []))
      .catch(() => {});
    return () => controller.abort();
  }, [lang, syncSeoHead, t.hero.subtitle, trackEvent]);

  const perks = [
    [PackageCheck, vi ? 'Từ xưởng Việt Nam' : 'Made in Vietnam', vi ? 'Thủ công và đặc sản theo từng vùng' : 'Crafts and specialties from local workshops'],
    [Truck, vi ? 'Ước tính phí giao hàng' : 'Estimate shipping', vi ? 'Xem phí vận chuyển và thuế theo nơi nhận' : 'See freight and estimated duties by destination'],
    [FileCheck2, vi ? 'Chứng từ theo đơn' : 'Documents for your order', vi ? 'Tải hóa đơn và packing list sau khi đặt hàng' : 'Download your invoice and packing list after checkout']
  ];

  return (
    <div className="space-y-12 sm:space-y-16">
      <section className="shop-container pt-5 sm:pt-8">
        <div className="grid overflow-hidden rounded-2xl bg-[#e7ecdf] md:grid-cols-[1fr_1.05fr]">
          <div className="flex flex-col items-start justify-center px-6 py-10 sm:p-12 lg:p-16">
            <h1 className="shop-title max-w-xl text-[clamp(2.25rem,4.3vw,4.25rem)]">
              {vi ? 'Chọn hàng Việt từ làng nghề' : 'Vietnamese craft, made to travel'}
            </h1>
            <p className="mt-5 max-w-md text-sm leading-relaxed text-[#465548] sm:text-base">
              {vi ? 'Khám phá đồ mây tre, gốm, lụa và đặc sản Việt. Xem trước chi phí giao hàng đến quốc gia của bạn.' : 'Explore Vietnamese rattan, ceramics, silk and specialty foods. Check delivery costs to your country before you order.'}
            </p>
            <Link to={`${prefix}/catalog`} className="shop-button mt-7">
              {vi ? 'Khám phá sản phẩm' : 'Shop the collection'} <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </div>
          <Link to={`${prefix}/catalog?category=ceramics`} className="group relative block min-h-56 overflow-hidden bg-[#bd9d82] md:min-h-[27rem]">
            <img
              src="https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?auto=format&fit=crop&w=1200&q=80"
              alt={vi ? 'Gốm sứ thủ công Bát Tràng xuất khẩu' : 'Vietnamese artisan ceramics for export'}
              onError={(e) => {
                e.currentTarget.onerror = null;
                e.currentTarget.src = categoryImages.handicrafts;
              }}
              className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105"
            />
            <span className="absolute bottom-4 right-4 inline-flex items-center gap-2 rounded-md bg-white px-3 py-2 text-xs font-bold">
              {t.categories.ceramics} <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>
        </div>
        <div className="mt-5 grid gap-4 px-1 sm:grid-cols-3 sm:gap-6">
          {perks.map(([Icon, title, desc]) => (
            <div key={title} className="flex items-start gap-3 border-b border-[#dedfd3] pb-4">
              <Icon size={21} className="mt-0.5 shrink-0 text-brand-700" aria-hidden="true" />
              <div><h2 className="text-sm font-bold">{title}</h2><p className="mt-1 text-xs text-slate-600">{desc}</p></div>
            </div>
          ))}
        </div>
      </section>

      <section className="shop-container">
        <h2 className="shop-title mb-5 text-3xl sm:text-4xl">{vi ? 'Mua theo danh mục' : 'Shop by category'}</h2>
        <div className="shop-product-grid !grid-cols-2 lg:!grid-cols-4">
          {Object.entries(categoryImages).map(([category, image]) => (
            <Link key={category} to={`${prefix}/catalog?category=${category}`} className="shop-panel group overflow-hidden">
              <div className="aspect-[5/4] overflow-hidden bg-[#e9e5d9]">
                <img src={image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-3 text-sm font-bold sm:p-4">
                <span>{t.categories[category]}</span><ArrowRight size={16} className="shrink-0 text-brand-700" aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      <section className="shop-container">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <h2 className="shop-title text-3xl sm:text-4xl">{vi ? 'Sản phẩm nổi bật' : 'Featured products'}</h2>
          <Link to={`${prefix}/catalog`} className="inline-flex items-center gap-2 text-sm font-bold text-brand-800 hover:underline">
            {vi ? 'Xem tất cả' : 'Shop all'} <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
        {featuredStatus === 'loading' && <p role="status" className="shop-panel p-6 text-sm">{t.common.loading}</p>}
        {featuredStatus === 'error' && <p role="alert" className="shop-panel p-6 text-sm">{vi ? 'Chưa tải được sản phẩm nổi bật.' : 'Featured products could not be loaded.'}</p>}
        {featuredStatus === 'ready' && featured.length === 0 && <p className="shop-panel p-6 text-sm">{vi ? 'Chưa có sản phẩm nổi bật.' : 'No featured products yet.'}</p>}
        <div className="shop-product-grid">
          {featured.map((product) => <ProductCard key={product._id} product={product} />)}
        </div>
      </section>

      {recentlyViewed?.length > 0 && (
        <section className="shop-container">
          <h2 className="shop-title mb-5 text-3xl sm:text-4xl">{vi ? 'Sản phẩm bạn vừa xem' : 'Recently viewed'}</h2>
          <div className="shop-product-grid">
            {recentlyViewed.slice(0, 4).map((product) => <ProductCard key={product._id} product={product} />)}
          </div>
        </section>
      )}

      {campaigns.length > 0 && (
        <section className="shop-container">
          <h2 className="shop-title mb-5 text-3xl sm:text-4xl">{vi ? 'Ưu đãi theo thị trường' : 'Offers by destination'}</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {campaigns.map((campaign) => {
              const params = new URLSearchParams({
                utm_source: campaign.utmSource, utm_medium: campaign.utmMedium, utm_campaign: campaign.utmCampaign
              });
              return (
                <Link key={campaign.slug} to={`${prefix}/campaigns/${campaign.slug}?${params}`} className="shop-panel flex items-center justify-between gap-3 p-4 hover:border-brand-500">
                  <div>
                    <p className="text-xs text-brand-800">{campaign.country} · {campaign.currency}</p>
                    <h3 className="mt-1 font-bold">{t.categories[campaign.category]}</h3>
                    <p className="mt-1 text-xs text-slate-600">{campaign.voucherCode}</p>
                  </div>
                  <ArrowRight size={18} className="shrink-0" aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
