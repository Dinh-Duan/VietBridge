import express from 'express';
import fs from 'fs';
import { frontendIndex } from '../config/paths.js';
import Product from '../models/Product.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';

const router = express.Router();

const BASE_URL = () => process.env.CLIENT_URL || process.env.PUBLIC_BASE_URL || 'http://localhost:5173';

router.get('/robots.txt', (_req, res) => {
  res.type('text/plain').send(
`User-agent: *
Allow: /
Disallow: /admin
Disallow: /operator
Disallow: /seller
Disallow: /api/

Sitemap: ${BASE_URL()}/sitemap.xml
`
  );
});

router.get('/sitemap.xml', async (_req, res) => {
  try {
    const products = await Product.find({ isActive: true }).select('slug updatedAt').lean();
    const base = BASE_URL();

    const staticPages = [
      { vi: '/vi', en: '/en', priority: '1.0' },
      { vi: '/vi/catalog', en: '/en/catalog', priority: '0.9' },
      { vi: '/vi/workshops', en: '/en/workshops', priority: '0.8' },
      { vi: '/vi/vouchers', en: '/en/vouchers', priority: '0.7' },
      { vi: '/vi/campaigns/us-handicrafts', en: '/en/campaigns/us-handicrafts', priority: '0.8' },
      { vi: '/vi/campaigns/eu-specialty-coffee', en: '/en/campaigns/eu-specialty-coffee', priority: '0.8' },
      { vi: '/vi/campaigns/jp-artisan-ceramics', en: '/en/campaigns/jp-artisan-ceramics', priority: '0.8' },
      { vi: '/vi/verify', en: '/en/verify', priority: '0.7' }
    ];

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n`;
    xml += `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n`;

    for (const p of staticPages) {
      xml += `  <url>
    <loc>${base}${p.en}</loc>
    <xhtml:link rel="alternate" hreflang="en-US" href="${base}${p.en}" />
    <xhtml:link rel="alternate" hreflang="en-GB" href="${base}${p.en}" />
    <xhtml:link rel="alternate" hreflang="vi-VN" href="${base}${p.vi}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${base}${p.en}" />
    <priority>${p.priority}</priority>
  </url>\n`;
    }

    for (const prod of products) {
      const enUrl = `${base}/en/products/${prod.slug}`;
      const viUrl = `${base}/vi/products/${prod.slug}`;
      const lastmod = (prod.updatedAt || new Date()).toISOString().slice(0, 10);
      xml += `  <url>
    <loc>${enUrl}</loc>
    <lastmod>${lastmod}</lastmod>
    <xhtml:link rel="alternate" hreflang="en-US" href="${enUrl}" />
    <xhtml:link rel="alternate" hreflang="en-GB" href="${enUrl}" />
    <xhtml:link rel="alternate" hreflang="vi-VN" href="${viUrl}" />
    <xhtml:link rel="alternate" hreflang="x-default" href="${enUrl}" />
    <priority>0.8</priority>
  </url>\n`;
    }

    xml += `</urlset>`;
    res.type('application/xml').send(xml);
  } catch (err) {
    res.status(500).send(err.message);
  }
});

export async function buildSeoHeadTags(reqPath, baseOverride = null) {
  const base = (baseOverride || BASE_URL()).replace(/\/$/, '');
  const isVi = reqPath.startsWith('/vi');
  const cleanRest = reqPath.replace(/^\/(vi|en)/, '') || '';
  const enUrl = `${base}/en${cleanRest}`;
  const viUrl = `${base}/vi${cleanRest}`;
  const canonical = isVi ? viUrl : enUrl;

  let title = isVi
    ? 'VietBridge Export — Hàng thủ công và đặc sản Việt Nam'
    : 'VietBridge Export — Vietnamese Crafts & Specialties';
  let description = isVi
    ? 'Mua hàng thủ công và đặc sản từ xưởng Việt Nam với dịch vụ giao hàng quốc tế. Xem phí vận chuyển và thuế nhập khẩu dự kiến trước khi đặt hàng.'
    : 'Shop crafts and specialties from Vietnamese workshops with international delivery. See estimated shipping and import charges before you order.';
  let ogImage = `${base}/images/products/ceramics-teapot.jpg`;

  const schemas = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: 'VietBridge Export Hub',
      url: base,
      description
    }
  ];

  const prodMatch = cleanRest.match(/^\/products\/([^/?#]+)/);
  if (prodMatch) {
    const product = await Product.findOne({ slug: prodMatch[1], isActive: true }).lean();
    if (product) {
      title = `${isVi ? product.name.vi : product.name.en} | VietBridge Export`;
      description = isVi ? product.shortDesc.vi : product.shortDesc.en;
      const toAbsoluteUrl = (u) => (typeof u === 'string' && u.startsWith('/') ? `${base}${u}` : u);
      const absoluteImages = (product.images || []).map(toAbsoluteUrl).filter(Boolean);
      if (absoluteImages[0]) ogImage = absoluteImages[0];

      schemas.push({
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: isVi ? product.name.vi : product.name.en,
        sku: product.sku,
        image: absoluteImages,
        description,
        brand: { '@type': 'Brand', name: product.sellerName },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'USD',
          price: product.priceUSD,
          availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          url: canonical
        },
        aggregateRating: {
          '@type': 'AggregateRating',
          ratingValue: product.rating,
          reviewCount: product.reviewCount
        }
      });

      schemas.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: isVi ? `${base}/vi` : `${base}/en` },
          { '@type': 'ListItem', position: 2, name: product.category, item: `${isVi ? `${base}/vi` : `${base}/en`}/catalog?category=${product.category}` },
          { '@type': 'ListItem', position: 3, name: isVi ? product.name.vi : product.name.en, item: canonical }
        ]
      });
    }
  }

  const isHome = cleanRest === '' || cleanRest === '/';
  const lcpPreload = isHome
    ? '\n    <link rel="preload" as="image" href="/images/products/ceramics-teapot.jpg" fetchpriority="high" />'
    : '';
  const headHtml = `${lcpPreload}
    <link rel="canonical" href="${canonical}" />
    <link rel="alternate" hreflang="en-US" href="${enUrl}" />
    <link rel="alternate" hreflang="en-GB" href="${enUrl}" />
    <link rel="alternate" hreflang="vi-VN" href="${viUrl}" />
    <link rel="alternate" hreflang="x-default" href="${enUrl}" />
    <meta property="og:type" content="${prodMatch ? 'product' : 'website'}" />
    <meta property="og:title" content="${title.replace(/"/g, '&quot;')}" />
    <meta property="og:description" content="${description.replace(/"/g, '&quot;')}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:locale" content="${isVi ? 'vi_VN' : 'en_US'}" />
    <meta property="og:locale:alternate" content="${isVi ? 'en_US' : 'vi_VN'}" />
    <meta name="twitter:card" content="summary_large_image" />
    ${schemas.map((s) => `<script type="application/ld+json">${JSON.stringify(s)}</script>`).join('\n    ')}`;

  return { title, description, canonical, enUrl, viUrl, schemas, headHtml };
}

// Live SEO Inspector API (for Admin & defense verification)
router.get('/api/seo/inspect', requireAuth, requireRoles('admin'), async (req, res) => {
  try {
    const targetPath = String(req.query.path || '/en');
    const data = await buildSeoHeadTags(targetPath);
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Express Dynamic SEO HTML Injector for production / built React bundle
export async function serveSeoInjectedSpa(req, res, next) {
  if (!fs.existsSync(frontendIndex)) return next();

  try {
    let html = fs.readFileSync(frontendIndex, 'utf8');
    if (/^\/(admin|seller|operator)(\/|$)/.test(req.path)) {
      return res.set('X-Robots-Tag', 'noindex').type('html').send(html);
    }
    const reqBase =
      process.env.PUBLIC_BASE_URL ||
      (req.get('host') ? `${req.protocol}://${req.get('host')}` : BASE_URL());
    const seo = await buildSeoHeadTags(req.path, reqBase);
    html = html
      .replace(/<html lang="[^"]*">/, `<html lang="${req.path.startsWith('/vi') ? 'vi' : 'en'}">`)
      .replace(/<title>.*?<\/title>/, `<title>${seo.title}</title>`)
      .replace(
        /<meta name="description" content="[^"]*" \/>/,
        `<meta name="description" content="${seo.description.replace(/"/g, '&quot;')}" />`
      )
      .replace('<!--SEO_HEAD_INJECT-->', seo.headHtml);
    res.type('html').send(html);
  } catch (err) {
    next(err);
  }
}

export default router;
