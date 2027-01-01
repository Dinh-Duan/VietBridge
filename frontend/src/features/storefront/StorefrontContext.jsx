import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { LogIn, ShieldAlert, X } from 'lucide-react';
import { apiRequest, formatMoneyFromUSD } from '../../utils/api.js';
import { translations } from '../../i18n/translations.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { useNotice } from '../../context/NoticeContext.jsx';
import { quantityLimit, unitPrice } from './cartPricing.js';

const StorefrontContext = createContext(null);

function getOrCreateSessionId() {
  let id = sessionStorage.getItem('vb_session_id');
  if (!id) {
    id = `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sessionStorage.setItem('vb_session_id', id);
  }
  return id;
}

function captureUtmParams() {
  const params = new URLSearchParams(window.location.search);
  const src = params.get('utm_source');
  if (src) {
    const utm = {
      source: src,
      medium: params.get('utm_medium') || 'campaign',
      campaign: params.get('utm_campaign') || 'intl_promo'
    };
    sessionStorage.setItem('vb_utm', JSON.stringify(utm));
    return utm;
  }
  try {
    const saved = sessionStorage.getItem('vb_utm');
    if (saved) return JSON.parse(saved);
  } catch {
    // ignore
  }
  return { source: 'direct', medium: 'none', campaign: 'organic' };
}

export function StorefrontProvider({ children }) {
  const { user, logout } = useAuth();
  const showToast = useNotice();
  const navigate = useNavigate();
  const location = useLocation();
  const isCustomer = user?.role === 'customer';
  const [authPrompt, setAuthPrompt] = useState(null);
  const [lang, setLangState] = useState(() => {
    const segment = window.location.pathname.split('/')[1];
    if (segment === 'vi' || segment === 'en') return segment;
    return localStorage.getItem('vb_lang') || 'en';
  });
  const [country, setCountryState] = useState(() => localStorage.getItem('vb_country') || 'US');
  const [currency, setCurrencyState] = useState(() => localStorage.getItem('vb_currency') || 'USD');
  const [countries, setCountries] = useState([]);
  const [fx, setFx] = useState(null);
  const [utm, setUtm] = useState(() => captureUtmParams());
  // Provider remounts on account change. Never attach an unowned legacy cart to another buyer.
  const cartKey = 'vb_cart:' + (user?.id || 'guest');
  const savedKey = 'vb_saved_for_later:' + (user?.id || 'guest');
  const [cart, setCart] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(cartKey) || '[]');
      return Array.isArray(saved)
        ? saved.filter((item) => item?.productId && item.name && Number.isFinite(Number(item.priceUSD)) && Number(item.qty) >= 1)
            .map((item) => ({
              ...item,
              qty: Math.min(200, Math.floor(Number(item.qty))),
              selected: item.selected !== false
            }))
        : [];
    } catch {
      return [];
    }
  });
  const [savedForLater, setSavedForLater] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(savedKey) || '[]');
      return Array.isArray(saved)
        ? saved.filter((item) => item?.productId && item.name && Number.isFinite(Number(item.priceUSD)))
        : [];
    } catch {
      return [];
    }
  });

  const setLang = useCallback((nextLang) => {
    setLangState(nextLang);
    localStorage.setItem('vb_lang', nextLang);
    document.documentElement.lang = nextLang;
  }, []);

  const setCountry = useCallback((nextCode, syncCurrency = true) => {
    setCountryState(nextCode);
    localStorage.setItem('vb_country', nextCode);
    if (syncCurrency) {
      setCountries((list) => {
        const cfg = list.find((c) => c.code === nextCode);
        if (cfg) {
          setCurrencyState(cfg.currency);
          localStorage.setItem('vb_currency', cfg.currency);
        }
        return list;
      });
    }
  }, []);

  const setCurrency = useCallback((nextCurr) => {
    setCurrencyState(nextCurr);
    localStorage.setItem('vb_currency', nextCurr);
  }, []);

  const refreshFx = useCallback(async (force = false) => {
    try {
      const data = await apiRequest(`/api/pricing/exchange-rates${force ? '?force=true' : ''}`);
      setFx(data);
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    apiRequest('/api/pricing/countries')
      .then((data) => setCountries(data.countries || []))
      .catch(() => {});
    refreshFx();
  }, [refreshFx]);

  // Wishlist (synced to MongoDB when signed in, localStorage for guests)
  const [wishlistIds, setWishlistIds] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('vb_wishlist') || '[]');
      return Array.isArray(saved) ? saved.map(String) : [];
    } catch {
      return [];
    }
  });

  // Reconcile stored products by ID, or by SKU/slug when the catalog has been reseeded.
  useEffect(() => {
    const ids = new Set(wishlistIds.filter(Boolean).map(String));
    const skus = new Set();
    const slugs = new Set();
    for (const item of [...cart, ...savedForLater, ...compareItems, ...recentlyViewed]) {
      const id = item?.productId || item?._id;
      if (id) ids.add(String(id));
      if (item?.sku) skus.add(item.sku);
      if (item?.slug) slugs.add(item.slug);
    }
    if (!ids.size && !skus.size && !slugs.size) return;

    apiRequest('/api/products/by-ids', {
      method: 'POST',
      body: { ids: [...ids], skus: [...skus], slugs: [...slugs] }
    })
      .then((data) => {
        const live = data.products || [];
        const byId = new Map(live.map((p) => [String(p._id), p]));
        const bySku = new Map(live.filter((p) => p.sku).map((p) => [p.sku, p]));
        const bySlug = new Map(live.map((p) => [p.slug, p]));
        const findMatch = (item) =>
          byId.get(String(item.productId || item._id || '')) ||
          (item.sku ? bySku.get(item.sku) : null) ||
          bySlug.get(item.slug);

        setCart((prev) => {
          const seen = new Map();
          for (const item of prev) {
            const match = findMatch(item);
            if (!match) continue;
            const rawSku = String(item.variantSku || '').toUpperCase();
            const variant = rawSku
              ? (match.variants || []).find((v) => String(v.sku || '').toUpperCase() === rawSku)
              : null;
            if (rawSku && !variant) continue;
            const variantSku = variant ? String(variant.sku).toUpperCase() : '';
            const variantLabel = variant
              ? (lang === 'vi' ? (variant.labelVi || variant.labelEn) : variant.labelEn)
              : '';
            const effectiveStock = variant ? Number(variant.stock) : Number(match.stock);
            const effectivePrice = variant ? Number(variant.priceUSD) : Number(match.priceUSD);
            const effectiveWeight = variant ? Number(variant.weightKg) : Number(match.weightKg);
            const key = `${match.sku || match.slug}::${variantSku}`;
            const existing = seen.get(key);
            const qty = Math.min(quantityLimit(effectiveStock), (existing?.qty || 0) + item.qty);
            if (qty <= 0) continue;
            seen.set(key, {
              productId: match._id,
              sku: match.sku,
              variantSku,
              variantLabel,
              slug: match.slug,
              name: match.name,
              basePriceUSD: match.priceUSD,
              priceUSD: effectivePrice,
              tierPricing: match.tierPricing,
              stock: effectiveStock,
              weightKg: effectiveWeight,
              hsCode: match.hsCode,
              category: match.category,
              sellerName: match.sellerName,
              image: match.images?.[0] || '',
              qty,
              selected: existing ? (existing.selected || item.selected !== false) : item.selected !== false
            });
          }
          const next = [...seen.values()];
          localStorage.setItem(cartKey, JSON.stringify(next));
          return next;
        });

        setSavedForLater((prev) => {
          const seen = new Map();
          for (const item of prev) {
            const match = findMatch(item);
            if (!match) continue;
            const key = match.sku || match.slug;
            if (seen.has(key)) continue;
            seen.set(key, {
              productId: match._id,
              sku: match.sku,
              slug: match.slug,
              name: match.name,
              priceUSD: match.priceUSD,
              tierPricing: match.tierPricing,
              stock: match.stock,
              weightKg: match.weightKg,
              hsCode: match.hsCode,
              category: match.category,
              sellerName: match.sellerName,
              image: match.images?.[0] || '',
              qty: Math.max(1, Math.min(quantityLimit(match.stock) || 1, Number(item.qty) || 1))
            });
          }
          const next = [...seen.values()];
          localStorage.setItem(savedKey, JSON.stringify(next));
          return next;
        });

        setCompareItems((prev) => {
          const seen = new Map();
          for (const item of prev) {
            const match = findMatch(item);
            if (!match) continue;
            const key = match.sku || match.slug;
            if (seen.has(key)) continue;
            seen.set(key, {
              _id: match._id,
              sku: match.sku,
              slug: match.slug,
              name: match.name,
              category: match.category,
              hsCode: match.hsCode,
              priceUSD: match.priceUSD,
              tierPricing: match.tierPricing || [],
              weightKg: match.weightKg,
              dimensionsCm: match.dimensionsCm,
              rating: match.rating,
              reviewCount: match.reviewCount,
              originProvince: match.originProvince,
              sellerName: match.sellerName,
              sellerId: match.sellerId,
              stock: match.stock,
              images: match.images?.slice(0, 1) || []
            });
          }
          const next = [...seen.values()].slice(0, 4);
          localStorage.setItem('vb_compare', JSON.stringify(next));
          return next;
        });

        setWishlistIds((prev) => {
          const valid = [...new Set(prev.map(String).filter((id) => byId.has(id)))];
          localStorage.setItem('vb_wishlist', JSON.stringify(valid));
          return valid;
        });

        setRecentlyViewed((prev) => {
          const seen = new Map();
          for (const item of prev) {
            const match = findMatch(item);
            if (!match) continue;
            const key = match.sku || match.slug;
            if (seen.has(key)) continue;
            seen.set(key, {
              _id: match._id,
              sku: match.sku,
              slug: match.slug,
              name: match.name,
              category: match.category,
              priceUSD: match.priceUSD,
              rating: match.rating,
              reviewCount: match.reviewCount,
              stock: match.stock,
              originProvince: match.originProvince,
              sellerName: match.sellerName,
              sellerId: match.sellerId,
              images: match.images?.slice(0, 1) || []
            });
          }
          const next = [...seen.values()].slice(0, 8);
          localStorage.setItem('vb_recent', JSON.stringify(next));
          return next;
        });
      })
      .catch(() => {});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync wishlist directly with authenticated buyer account (guests cannot persist wishlist)
  useEffect(() => {
    if (!user || user.role !== 'customer') {
      setWishlistIds([]);
      return;
    }
    if (!Array.isArray(user.wishlist)) return;
    const serverIds = user.wishlist.map((id) => String(id._id || id));
    setWishlistIds(serverIds);
    localStorage.setItem('vb_wishlist', JSON.stringify(serverIds));
  }, [user]);

  const requireBuyerAuth = useCallback(
    (actionVi, actionEn, returnToOverride = '') => {
      if (!user) {
        const returnTo = returnToOverride || `${location.pathname}${location.search}`;
        const message =
          lang === 'vi'
            ? `Vui lòng đăng nhập để ${actionVi}.`
            : `Please sign in to ${actionEn}.`;
        setAuthPrompt({
          id: Date.now(),
          title: lang === 'vi' ? 'Yêu cầu đăng nhập' : 'Sign in required',
          message,
          returnTo
        });
        return false;
      }
      if (user.role !== 'customer') {
        showToast(
          lang === 'vi'
            ? 'Tính năng này chỉ dành cho tài khoản khách mua hàng (Buyer).'
            : 'This action is only available for buyer accounts.',
          'error'
        );
        return false;
      }
      return true;
    },
    [lang, location.pathname, location.search, showToast, user]
  );

  useEffect(() => {
    if (user && authPrompt) setAuthPrompt(null);
  }, [user, authPrompt]);

  useEffect(() => {
    if (!authPrompt) return undefined;
    const timer = window.setTimeout(() => setAuthPrompt(null), 6000);
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setAuthPrompt(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [authPrompt]);

  const toggleWishlist = useCallback(
    async (productId) => {
      if (!requireBuyerAuth('lưu sản phẩm yêu thích', 'save items to your wishlist')) return false;
      const id = String(productId);
      const exists = wishlistIds.includes(id);
      const nextLocal = exists ? wishlistIds.filter((x) => x !== id) : [...wishlistIds, id];
      setWishlistIds(nextLocal);
      localStorage.setItem('vb_wishlist', JSON.stringify(nextLocal));

      try {
        const data = await apiRequest(`/api/auth/wishlist/${id}`, {
          method: exists ? 'DELETE' : 'POST'
        });
        setWishlistIds(data.wishlist || nextLocal);
        localStorage.setItem('vb_wishlist', JSON.stringify(data.wishlist || nextLocal));
      } catch {
        // keep local state silently if network blip
      }
      showToast(
        exists
          ? (lang === 'vi' ? 'Đã bỏ khỏi danh sách yêu thích' : 'Removed from wishlist')
          : (lang === 'vi' ? 'Đã lưu vào danh sách yêu thích' : 'Saved to wishlist')
      );
      return true;
    },
    [lang, requireBuyerAuth, showToast, wishlistIds]
  );

  // Side-by-side Product Compare (up to 4 products)
  const [compareItems, setCompareItems] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('vb_compare') || '[]');
      return Array.isArray(saved) ? saved.slice(0, 4) : [];
    } catch {
      return [];
    }
  });

  const toggleCompare = useCallback(
    (product) => {
      setCompareItems((prev) => {
        const exists = prev.some((p) => p._id === product._id);
        if (exists) {
          const next = prev.filter((p) => p._id !== product._id);
          localStorage.setItem('vb_compare', JSON.stringify(next));
          return next;
        }
        if (prev.length >= 4) {
          showToast(lang === 'vi' ? 'Chỉ so sánh tối đa 4 sản phẩm cùng lúc.' : 'Compare up to 4 products at once.', 'error');
          return prev;
        }
        const compact = {
          _id: product._id,
          sku: product.sku,
          slug: product.slug,
          name: product.name,
          category: product.category,
          hsCode: product.hsCode,
          priceUSD: product.priceUSD,
          tierPricing: product.tierPricing || [],
          weightKg: product.weightKg,
          dimensionsCm: product.dimensionsCm,
          rating: product.rating,
          reviewCount: product.reviewCount,
          originProvince: product.originProvince,
          sellerName: product.sellerName,
          sellerId: product.sellerId,
          stock: product.stock,
          images: product.images?.slice(0, 1) || []
        };
        const next = [...prev, compact];
        localStorage.setItem('vb_compare', JSON.stringify(next));
        showToast(lang === 'vi' ? 'Đã thêm vào bảng so sánh' : 'Added to compare');
        return next;
      });
    },
    [lang, showToast]
  );

  const clearCompare = useCallback(() => {
    setCompareItems([]);
    localStorage.removeItem('vb_compare');
  }, []);

  // Recently Viewed Products (max 8)
  const [recentlyViewed, setRecentlyViewed] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('vb_recent') || '[]');
      return Array.isArray(saved) ? saved.slice(0, 8) : [];
    } catch {
      return [];
    }
  });

  const recordRecentlyViewed = useCallback((product) => {
    if (!product?._id) return;
    setRecentlyViewed((prev) => {
      const compact = {
        _id: product._id,
        sku: product.sku,
        slug: product.slug,
        name: product.name,
        category: product.category,
        priceUSD: product.priceUSD,
        rating: product.rating,
        reviewCount: product.reviewCount,
        originProvince: product.originProvince,
        sellerName: product.sellerName,
        sellerId: product.sellerId,
        stock: product.stock,
        images: product.images?.slice(0, 1) || []
      };
      const next = [compact, ...prev.filter((p) => p._id !== product._id)].slice(0, 8);
      localStorage.setItem('vb_recent', JSON.stringify(next));
      return next;
    });
  }, []);

  // Capture Affiliate / KOL referral (?ref=CODE) and report click with anti-fraud check
  const [affiliateCode, setAffiliateCode] = useState(() => sessionStorage.getItem('vb_affiliate_ref') || '');

  // Reset shared browser-scoped storefront state on logout / account switch
  useEffect(() => {
    const onAuthChanged = () => {
      setCompareItems([]);
      setRecentlyViewed([]);
      setWishlistIds([]);
      setAffiliateCode('');
    };
    window.addEventListener('vb:auth-changed', onAuthChanged);
    return () => window.removeEventListener('vb:auth-changed', onAuthChanged);
  }, []);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = (params.get('ref') || '').trim().toUpperCase();
    if (!ref) return;
    sessionStorage.setItem('vb_affiliate_ref', ref);
    setAffiliateCode(ref);
    fetch('/api/affiliates/track', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: ref,
        sessionId: getOrCreateSessionId(),
        landingPath: window.location.pathname + window.location.search
      })
    }).catch(() => {});
  }, []);

  // Persist cart & saved-for-later
  useEffect(() => {
    localStorage.setItem(cartKey, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem(savedKey, JSON.stringify(savedForLater));
  }, [savedForLater]);

  // Dynamic Client-side International SEO (hreflang) sync on navigation
  const syncSeoHead = useCallback(({ title, description, path = window.location.pathname }) => {
    if (title) document.title = title;
    if (description) {
      let meta = document.querySelector('meta[name="description"]');
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'description';
        document.head.appendChild(meta);
      }
      meta.content = description;
    }
    const cleanRest = path.replace(/^\/(vi|en)/, '') || '';
    const origin = window.location.origin;
    const isViPath = path.startsWith('/vi');
    const canonicalHref = `${origin}/${isViPath ? 'vi' : 'en'}${cleanRest}`;
    let canonicalEl = document.querySelector('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.rel = 'canonical';
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.href = canonicalHref;

    const alternates = [
      { hreflang: 'en-US', href: `${origin}/en${cleanRest}` },
      { hreflang: 'en-GB', href: `${origin}/en${cleanRest}` },
      { hreflang: 'vi-VN', href: `${origin}/vi${cleanRest}` },
      { hreflang: 'x-default', href: `${origin}/en${cleanRest}` }
    ];
    document.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove());
    alternates.forEach((a) => {
      const link = document.createElement('link');
      link.rel = 'alternate';
      link.hreflang = a.hreflang;
      link.href = a.href;
      link.setAttribute('data-vb-hreflang', '1');
      document.head.appendChild(link);
    });
  }, []);

  // First-party Event Tracker
  const trackEvent = useCallback(
    async (eventType, extra = {}) => {
      try {
        const currentUtm = captureUtmParams();
        setUtm(currentUtm);
        await fetch('/api/marketing/events', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            sessionId: getOrCreateSessionId(),
            eventType,
            path: window.location.pathname,
            country,
            currency,
            utmSource: currentUtm.source,
            utmMedium: currentUtm.medium,
            utmCampaign: currentUtm.campaign,
            deviceType: window.innerWidth < 768 ? 'mobile' : window.innerWidth < 1024 ? 'tablet' : 'desktop',
            ...extra
          })
        });
      } catch {
        // non-blocking analytics
      }
    },
    [country, currency]
  );

  // Merge guest cart into buyer account cart upon login
  useEffect(() => {
    if (!isCustomer) return;
    try {
      const rawGuest = localStorage.getItem('vb_cart:guest');
      if (!rawGuest) return;
      const guestItems = JSON.parse(rawGuest);
      if (!Array.isArray(guestItems) || guestItems.length === 0) {
        localStorage.removeItem('vb_cart:guest');
        return;
      }
      setCart((prev) => {
        const map = new Map(prev.map((i) => [`${i.productId}::${i.variantSku || ''}`, i]));
        for (const gi of guestItems) {
          if (!gi?.productId || Number(gi.qty) < 1) continue;
          const k = `${gi.productId}::${gi.variantSku || ''}`;
          const lim = quantityLimit(gi.stock);
          if (lim <= 0) continue;
          const existing = map.get(k);
          if (existing) {
            map.set(k, { ...existing, qty: Math.min(lim, existing.qty + gi.qty), selected: true });
          } else {
            map.set(k, { ...gi, qty: Math.min(lim, gi.qty), selected: true });
          }
        }
        const merged = [...map.values()];
        localStorage.setItem(cartKey, JSON.stringify(merged));
        return merged;
      });
      localStorage.removeItem('vb_cart:guest');
    } catch {
      // ignore corrupted guest cart
    }
  }, [isCustomer, cartKey]);

  const addToCart = useCallback(
    (product, qty = 1, opts = {}) => {
      const variant = opts?.variant || null;
      const variantSku = variant ? String(variant.sku || '').toUpperCase() : '';
      const variantLabel = variant ? (lang === 'vi' ? (variant.labelVi || variant.labelEn) : variant.labelEn) : '';
      const effectiveStock = variant ? Number(variant.stock) : Number(product.stock);
      const effectivePrice = variant ? Number(variant.priceUSD) : Number(product.priceUSD);
      const effectiveWeight = variant ? Number(variant.weightKg) : Number(product.weightKg);
      const limit = quantityLimit(effectiveStock);
      if (limit <= 0) {
        if (!opts?.silent) {
          showToast(lang === 'vi' ? 'Sản phẩm hiện đã hết hàng.' : 'This item is currently out of stock.', 'error');
        }
        return false;
      }
      const keyMatch = (item) => String(item.productId) === String(product._id) && String(item.variantSku || '') === variantSku;
      const inCart = cart.find(keyMatch)?.qty || 0;
      const reqQty = Math.floor(Number(qty) || 0);
      const added = Math.min(reqQty, limit - inCart);
      if (added <= 0) {
        if (!opts?.silent) {
          showToast(lang === 'vi' ? 'Đã đạt số lượng tối đa có thể mua.' : 'The available quantity is already in your cart.', 'error');
        }
        return false;
      }
      setCart((prev) => {
        const existing = prev.find(keyMatch);
        if (existing) {
          return prev.map((i) =>
            keyMatch(i)
              ? {
                  ...i,
                  sku: product.sku,
                  slug: product.slug,
                  stock: effectiveStock,
                  name: product.name,
                  basePriceUSD: product.priceUSD,
                  priceUSD: effectivePrice,
                  tierPricing: product.tierPricing,
                  weightKg: effectiveWeight,
                  image: product.images?.[0] || '',
                  qty: Math.min(limit, i.qty + added),
                  selected: true
                }
              : i
          );
        }
        return [
          ...prev,
          {
            productId: product._id,
            sku: product.sku,
            variantSku,
            variantLabel,
            slug: product.slug,
            name: product.name,
            basePriceUSD: product.priceUSD,
            priceUSD: effectivePrice,
            tierPricing: product.tierPricing,
            stock: effectiveStock,
            weightKg: effectiveWeight,
            hsCode: product.hsCode,
            category: product.category,
            sellerName: product.sellerName,
            image: product.images?.[0] || '',
            qty: added,
            selected: true
          }
        ];
      });
      trackEvent('add_to_cart', {
        productId: product._id,
        category: product.category,
        cartValueUSD: unitPrice({ ...product, priceUSD: effectivePrice, basePriceUSD: product.priceUSD, variantSku }, inCart + added) * added,
        hasShippingQuote: false
      });
      if (!opts?.silent) {
        showToast(
          lang === 'vi'
            ? `Đã thêm ${added} × ${product.name.vi}${variantLabel ? ` (${variantLabel})` : ''} vào giỏ`
            : `Added ${added} × ${product.name.en}${variantLabel ? ` (${variantLabel})` : ''} to your cart`
        );
      }
      return true;
    },
    [cart, lang, showToast, trackEvent]
  );

  const updateCartQty = useCallback((productId, qty, variantSku = '') => {
    const match = (i) => String(i.productId) === String(productId) && String(i.variantSku || '') === String(variantSku || '');
    if (!Number.isInteger(qty)) return;
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => !match(i)));
    } else {
      setCart((prev) => prev.map((i) => (match(i) ? { ...i, qty: Math.max(1, Math.min(qty, quantityLimit(i.stock))) } : i)));
    }
  }, []);

  const removeFromCart = useCallback((productId, variantSku = '') => {
    const match = (i) => String(i.productId) === String(productId) && String(i.variantSku || '') === String(variantSku || '');
    setCart((prev) => prev.filter((i) => !match(i)));
  }, []);

  const removeCartItems = useCallback((targets) => {
    const list = Array.isArray(targets) ? targets : [];
    if (list.length === 0) return;
    const keySet = new Set();
    const idSet = new Set();
    for (const entry of list) {
      if (entry && typeof entry === 'object' && entry.productId !== undefined) {
        keySet.add(`${String(entry.productId)}::${String(entry.variantSku || '')}`);
      } else if (entry !== undefined && entry !== null) {
        idSet.add(String(entry));
      }
    }
    setCart((prev) =>
      prev.filter((i) => {
        const key = `${String(i.productId)}::${String(i.variantSku || '')}`;
        if (keySet.has(key)) return false;
        if (idSet.has(String(i.productId))) return false;
        return true;
      })
    );
  }, []);

  const toggleCartItemSelected = useCallback((productId, variantSku = '') => {
    const match = (i) => String(i.productId) === String(productId) && String(i.variantSku || '') === String(variantSku || '');
    setCart((prev) =>
      prev.map((i) => (match(i) ? { ...i, selected: i.selected === false } : i))
    );
  }, []);

  const toggleSelectAllCart = useCallback((checked) => {
    setCart((prev) => prev.map((i) => ({ ...i, selected: Boolean(checked) })));
  }, []);

  const saveForLater = useCallback(
    (productId, variantSku = '') => {
      if (!requireBuyerAuth('quản lý giỏ hàng', 'manage your cart')) return;
      const match = (i) => String(i.productId) === String(productId) && String(i.variantSku || '') === String(variantSku || '');
      const target = cart.find(match);
      if (!target) return;
      setCart((prev) => prev.filter((i) => !match(i)));
      setSavedForLater((prev) => {
        const rest = prev.filter((i) => !match(i));
        return [{ ...target, selected: undefined }, ...rest];
      });
      showToast(lang === 'vi' ? 'Đã chuyển sang mục Lưu mua sau' : 'Moved to Saved for later');
    },
    [cart, lang, requireBuyerAuth, showToast]
  );

  const moveSavedToCart = useCallback(
    (productId, variantSku = '') => {
      if (!requireBuyerAuth('quản lý giỏ hàng', 'manage your cart')) return;
      const match = (i) => String(i.productId) === String(productId) && String(i.variantSku || '') === String(variantSku || '');
      const target = savedForLater.find(match);
      if (!target) return;
      const limit = quantityLimit(target.stock);
      if (limit <= 0) {
        showToast(
          lang === 'vi' ? 'Sản phẩm đã hết hàng, chưa thể chuyển vào giỏ.' : 'This item is out of stock and cannot be moved to your cart.',
          'error'
        );
        return;
      }
      const existing = cart.find(match);
      if (existing && existing.qty >= limit) {
        showToast(
          lang === 'vi' ? 'Giỏ hàng đã có đủ số lượng tồn kho của sản phẩm này.' : 'Your cart already holds the maximum available stock for this item.',
          'error'
        );
        return;
      }
      setSavedForLater((prev) => prev.filter((i) => !match(i)));
      setCart((prev) => {
        if (prev.some(match)) {
          return prev.map((i) =>
            match(i) ? { ...i, qty: Math.min(limit, i.qty + (target.qty || 1)), selected: true } : i
          );
        }
        return [...prev, { ...target, qty: Math.min(limit, Math.max(1, target.qty || 1)), selected: true }];
      });
      showToast(lang === 'vi' ? 'Đã chuyển lại vào giỏ hàng' : 'Moved back to your cart');
    },
    [cart, lang, requireBuyerAuth, savedForLater, showToast]
  );

  const removeSavedForLater = useCallback((productId, variantSku = '') => {
    const match = (i) => String(i.productId) === String(productId) && String(i.variantSku || '') === String(variantSku || '');
    setSavedForLater((prev) => prev.filter((i) => !match(i)));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const t = translations[lang] || translations.en;
  const formatPrice = useCallback(
    (amountUSD, overrideCurrency) => formatMoneyFromUSD(amountUSD, overrideCurrency || currency, fx),
    [currency, fx]
  );

  const currentCountryConfig = countries.find((c) => c.code === country) || null;
  // Guests can browse and manage a persistent guest cart (merged automatically on login)
  const visibleCart = !user || isCustomer ? cart : [];
  const visibleSavedForLater = isCustomer ? savedForLater : [];
  const visibleWishlistIds = isCustomer ? wishlistIds : [];
  const cartCount = visibleCart.reduce((sum, i) => sum + i.qty, 0);
  const selectedCartItems = visibleCart.filter((i) => i.selected !== false);
  const selectedCartCount = selectedCartItems.reduce((sum, i) => sum + i.qty, 0);

  return (
    <StorefrontContext.Provider
      value={{
        user,
        logout,
        requireBuyerAuth,
        lang,
        setLang,
        t,
        country,
        setCountry,
        currentCountryConfig,
        countries,
        currency,
        setCurrency,
        fx,
        refreshFx,
        formatPrice,
        utm,
        setUtm,
        affiliateCode,
        wishlistIds: visibleWishlistIds,
        toggleWishlist,
        compareItems,
        toggleCompare,
        clearCompare,
        recentlyViewed,
        recordRecentlyViewed,
        cart: visibleCart,
        cartCount,
        selectedCartItems,
        selectedCartCount,
        savedForLater: visibleSavedForLater,
        addToCart,
        updateCartQty,
        removeFromCart,
        removeCartItems,
        toggleCartItemSelected,
        toggleSelectAllCart,
        saveForLater,
        moveSavedToCart,
        removeSavedForLater,
        clearCart,
        trackEvent,
        syncSeoHead,
        showToast,
        sessionId: getOrCreateSessionId()
      }}
    >
      {children}
      {authPrompt && (
        <div
          role="alert"
          className="fixed right-4 top-4 z-50 w-[min(23rem,calc(100vw-2rem))] rounded-xl border border-amber-200 bg-white p-3.5 shadow-xl ring-1 ring-slate-900/5"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
              <ShieldAlert size={17} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-extrabold text-[#1F3D2E]">{authPrompt.title}</p>
                <button
                  type="button"
                  aria-label={lang === 'vi' ? 'Đóng' : 'Close'}
                  onClick={() => setAuthPrompt(null)}
                  className="-mr-1 -mt-1 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X size={15} />
                </button>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{authPrompt.message}</p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = authPrompt.returnTo;
                    setAuthPrompt(null);
                    navigate(`/${lang}/auth`, { state: { from: target } });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#234332] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#173b28]"
                >
                  <LogIn size={13} aria-hidden="true" />
                  {lang === 'vi' ? 'Đăng nhập ngay' : 'Sign in now'}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthPrompt(null)}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                >
                  {lang === 'vi' ? 'Để sau' : 'Later'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </StorefrontContext.Provider>
  );
}

export function useStorefront() {
  return useContext(StorefrontContext);
}
