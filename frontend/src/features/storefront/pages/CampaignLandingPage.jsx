import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Tag, Check } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import ProductCard from '../components/ProductCard.jsx';

export default function CampaignLandingPage() {
  const { slug } = useParams();
  const { requireBuyerAuth, lang, t, setCountry, setCurrency, trackEvent, syncSeoHead, showToast } = useStorefront();
  const [campaign, setCampaign] = useState(null);
  const [products, setProducts] = useState(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setCampaign(null);
    setProducts(null);
    setCopied(false);
    setError(false);
    apiRequest('/api/marketing/campaigns', { signal: controller.signal }).then((d) => {
      const found = (d.campaigns || []).find((c) => c.slug === slug);
      if (!found) { setError(true); return; }
      setCampaign(found);
      setCountry(found.country, false);
      setCurrency(found.currency);
      syncSeoHead({
        title: `${lang === 'vi' ? found.headline.vi : found.headline.en} | VietBridge Export`,
        description: lang === 'vi' ? found.subheadline.vi : found.subheadline.en
      });
      trackEvent('page_view', {
        category: found.category,
        country: found.country,
        currency: found.currency,
        utmSource: found.utmSource,
        utmMedium: found.utmMedium,
        utmCampaign: found.utmCampaign
      });
      return apiRequest(`/api/products?category=${found.category}&limit=8`, { signal: controller.signal }).then((p) =>
        setProducts(p.products || [])
      );
    }).catch((err) => { if (err.name !== 'AbortError') setError(true); });
    return () => controller.abort();
  }, [slug, lang, setCountry, setCurrency, syncSeoHead, trackEvent]);

  const copyCode = () => {
    if (!campaign) return;
    if (!requireBuyerAuth('lưu mã ưu đãi cho đơn hàng', 'save promo codes for checkout')) return;
    sessionStorage.setItem('vb_campaign_voucher', campaign.voucherCode);
    navigator.clipboard?.writeText(campaign.voucherCode).catch(() => {});
    setCopied(true);
    showToast(lang === 'vi' ? `Đã lưu mã ${campaign.voucherCode} cho bước thanh toán` : `Saved ${campaign.voucherCode} for checkout`);
  };

  if (!campaign) return <div role={error ? 'alert' : 'status'} className="p-12 text-center text-slate-600">{error ? (lang === 'vi' ? 'Ưu đãi không có sẵn.' : 'This offer is unavailable.') : (lang === 'vi' ? 'Đang tải ưu đãi…' : 'Loading offer…')}</div>;

  return (
    <div className="shop-container space-y-8 py-8">
      <section className="space-y-4 rounded-2xl bg-[#e7ecdf] p-6 sm:p-12">
          <p className="text-sm font-bold">{t.common.shipTo} {campaign.country} · {campaign.currency}</p>
          <h1 className="shop-title max-w-3xl text-4xl sm:text-5xl">
            {lang === 'vi' ? campaign.headline.vi : campaign.headline.en}
          </h1>
          <p className="max-w-2xl text-slate-700">
            {lang === 'vi' ? campaign.subheadline.vi : campaign.subheadline.en}
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              onClick={copyCode}
              className="shop-button"
            >
              {copied ? <Check size={16} /> : <Tag size={16} />}
              {copied ? (lang === 'vi' ? 'Đã lưu' : 'Saved') : (lang === 'vi' ? 'Lưu mã' : 'Save code')} · {campaign.voucherCode}
            </button>
            <Link to={`/${lang}/catalog?category=${campaign.category}`} className="shop-button-outline">{t.nav.catalog}</Link>
          </div>
      </section>

      <section>
        <h2 className="shop-title mb-5 text-3xl">{t.categories[campaign.category]}</h2>
        {error ? <p role="alert">{lang === 'vi' ? 'Chưa tải được danh sách sản phẩm.' : 'Products could not be loaded.'}</p> :
          !products ? <p role="status">{t.common.loading}</p> :
          products.length === 0 && <p>{lang === 'vi' ? 'Chưa có sản phẩm cho ưu đãi này.' : 'No products are available for this offer.'}</p>}
        <div className="shop-product-grid">
          {products?.map((p) => (
            <ProductCard key={p._id} product={p} />
          ))}
        </div>
      </section>
    </div>
  );
}
