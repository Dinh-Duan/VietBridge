import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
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
  const [cart, setCart] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('vb_cart') || '[]');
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
      const saved = JSON.parse(localStorage.getItem('vb_saved_for_later') || '[]');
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

  const setCountry = useCallback(
    (nextCode, syncCurrency = true) => {
      setCountryState(nextCode);
      localStorage.setItem('vb_country', nextCode);
      if (syncCurrency && countries.length) {
        const cfg = countries.find((c) => c.code === nextCode);
        if (cfg) {
          setCurrencyState(cfg.currency);
          localStorage.setItem('vb_currency', cfg.currency);
        }
      }
    },
    [countries]
  );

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

  // Reconcile localStorage cart/wishlist/compare against live active catalog (fixes BUG-07!)
  useEffect(() => {
    apiRequest('/api/products?limit=100')
      .then((data) => {
        const live = data.products || [];
        if (live.length === 0) return;
        const byId = new Map(live.map((p) => [String(p._id), p]));
        const bySlug = new Map(live.map((p) => [p.slug, p]));

        setCart((prev) => {
          const seen = new Map();
          for (const item of prev) {
            const match = byId.get(String(item.productId)) || bySlug.get(item.slug);
            if (!match) continue;
            const key = match.slug;
            const existing = seen.get(key);
            const qty = Math.min(quantityLimit(match.stock), (existing?.qty || 0) + item.qty);
            if (qty <= 0) continue;
            seen.set(key, {
              productId: match._id,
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
              qty,
              selected: existing ? (existing.selected || item.selected !== false) : item.selected !== false
            });
          }
          const next = [...seen.values()];
          localStorage.setItem('vb_cart', JSON.stringify(next));
          return next;
        });

        setSavedForLater((prev) => {
          const seen = new Map();
          for (const item of prev) {
            const match = byId.get(String(item.productId)) || bySlug.get(item.slug);
            if (!match || seen.has(match.slug)) continue;
            seen.set(match.slug, {
              productId: match._id,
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
          localStorage.setItem('vb_saved_for_later', JSON.stringify(next));
          return next;
        });

        setCompareItems((prev) => {
          const seen = new Map();
          for (const item of prev) {
            const match = byId.get(String(item._id)) || bySlug.get(item.slug);
            if (!match || seen.has(match.slug)) continue;
            seen.set(match.slug, {
              _id: match._id,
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
      })
      .catch(() => {});
  }, []);

  // Merge guest wishlist onto server when signing in (fixes BUG-06!)
  useEffect(() => {
    if (!user?.wishlist || !Array.isArray(user.wishlist)) return;
    const serverIds = user.wishlist.map((id) => String(id._id || id));
    let guestIds = [];
    try {
      const raw = JSON.parse(localStorage.getItem('vb_wishlist') || '[]');
      if (Array.isArray(raw)) guestIds = raw.map(String);
    } catch {
      guestIds = [];
    }
    const missingOnServer = guestIds.filter((id) => id && !serverIds.includes(id));
    if (missingOnServer.length === 0) {
      setWishlistIds(serverIds);
      localStorage.setItem('vb_wishlist', JSON.stringify(serverIds));
      return;
    }
    Promise.allSettled(
      missingOnServer.map((id) => apiRequest(`/api/auth/wishlist/${id}`, { method: 'POST' }))
    ).then(() => {
      apiRequest('/api/auth/wishlist')
        .then((res) => {
          const synced = (res.products || []).map((p) => String(p._id));
          setWishlistIds(synced);
          localStorage.setItem('vb_wishlist', JSON.stringify(synced));
        })
        .catch(() => {
          const merged = [...new Set([...serverIds, ...missingOnServer])];
          setWishlistIds(merged);
          localStorage.setItem('vb_wishlist', JSON.stringify(merged));
        });
    });
  }, [user]);

  const toggleWishlist = useCallback(
    async (productId) => {
      const id = String(productId);
      const exists = wishlistIds.includes(id);
      const nextLocal = exists ? wishlistIds.filter((x) => x !== id) : [...wishlistIds, id];
      setWishlistIds(nextLocal);
      localStorage.setItem('vb_wishlist', JSON.stringify(nextLocal));

      if (user) {
        try {
          const data = await apiRequest(`/api/auth/wishlist/${id}`, {
            method: exists ? 'DELETE' : 'POST'
          });
          setWishlistIds(data.wishlist || nextLocal);
          localStorage.setItem('vb_wishlist', JSON.stringify(data.wishlist || nextLocal));
        } catch {
          // keep local state silently if network blip
        }
      }
      showToast(
        exists
          ? (lang === 'vi' ? 'Đã bỏ khỏi danh sách yêu thích' : 'Removed from wishlist')
          : (lang === 'vi' ? 'Đã lưu vào danh sách yêu thích' : 'Saved to wishlist')
      );
    },
    [lang, showToast, user, wishlistIds]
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
        slug: product.slug,
        name: product.name,
        category: product.category,
        priceUSD: product.priceUSD,
        rating: product.rating,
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
    localStorage.setItem('vb_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('vb_saved_for_later', JSON.stringify(savedForLater));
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
    const alternates = [
      { hreflang: 'en-US', href: `${origin}/en${cleanRest}` },
      { hreflang: 'en-GB', href: `${origin}/en${cleanRest}` },
      { hreflang: 'vi-VN', href: `${origin}/vi${cleanRest}` },
      { hreflang: 'x-default', href: `${origin}/en${cleanRest}` }
    ];
    document.querySelectorAll('link[data-vb-hreflang="1"]').forEach((el) => el.remove());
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

  const addToCart = useCallback(
    (product, qty = 1) => {
      const limit = quantityLimit(product.stock);
      const inCart = cart.find((item) => item.productId === product._id)?.qty || 0;
      const added = Math.min(Math.floor(Number(qty) || 0), limit - inCart);
      if (added <= 0) {
        showToast(lang === 'vi' ? 'Đã đạt số lượng có thể mua.' : 'The available quantity is already in your cart.', 'error');
        return false;
      }
      setCart((prev) => {
        const existing = prev.find((i) => i.productId === product._id);
        if (existing) {
          return prev.map((i) =>
            i.productId === product._id
              ? { ...i, stock: product.stock, qty: Math.min(limit, i.qty + added), selected: true }
              : i
          );
        }
        return [
          ...prev,
          {
            productId: product._id,
            slug: product.slug,
            name: product.name,
            priceUSD: product.priceUSD,
            tierPricing: product.tierPricing,
            stock: product.stock,
            weightKg: product.weightKg,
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
        cartValueUSD: unitPrice(product, inCart + added) * added,
        hasShippingQuote: false
      });
      showToast(
        lang === 'vi'
          ? `Đã thêm ${added} × ${product.name.vi} vào giỏ`
          : `Added ${added} × ${product.name.en} to your cart`
      );
      return true;
    },
    [cart, lang, showToast, trackEvent]
  );

  const updateCartQty = useCallback((productId, qty) => {
    if (!Number.isInteger(qty)) return;
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
    } else {
      setCart((prev) => prev.map((i) => (i.productId === productId ? { ...i, qty: Math.max(1, Math.min(qty, quantityLimit(i.stock))) } : i)));
    }
  }, []);

  const removeFromCart = useCallback((productId) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const removeCartItems = useCallback((productIds) => {
    const idSet = new Set((productIds || []).map(String));
    if (idSet.size === 0) return;
    setCart((prev) => prev.filter((i) => !idSet.has(String(i.productId))));
  }, []);

  const toggleCartItemSelected = useCallback((productId) => {
    setCart((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, selected: i.selected === false } : i))
    );
  }, []);

  const toggleSelectAllCart = useCallback((checked) => {
    setCart((prev) => prev.map((i) => ({ ...i, selected: Boolean(checked) })));
  }, []);

  const saveForLater = useCallback(
    (productId) => {
      const target = cart.find((i) => i.productId === productId);
      if (!target) return;
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      setSavedForLater((prev) => {
        const rest = prev.filter((i) => i.productId !== productId);
        return [{ ...target, selected: undefined }, ...rest];
      });
      showToast(lang === 'vi' ? 'Đã chuyển sang mục Lưu mua sau' : 'Moved to Saved for later');
    },
    [cart, lang, showToast]
  );

  const moveSavedToCart = useCallback(
    (productId) => {
      const target = savedForLater.find((i) => i.productId === productId);
      if (!target) return;
      setSavedForLater((prev) => prev.filter((i) => i.productId !== productId));
      setCart((prev) => {
        const existing = prev.find((i) => i.productId === productId);
        const limit = quantityLimit(target.stock);
        if (existing) {
          return prev.map((i) =>
            i.productId === productId
              ? { ...i, qty: Math.min(limit, i.qty + (target.qty || 1)), selected: true }
              : i
          );
        }
        return [...prev, { ...target, qty: Math.min(limit || 1, target.qty || 1), selected: true }];
      });
      showToast(lang === 'vi' ? 'Đã chuyển lại vào giỏ hàng' : 'Moved back to your cart');
    },
    [lang, savedForLater, showToast]
  );

  const removeSavedForLater = useCallback((productId) => {
    setSavedForLater((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const t = translations[lang] || translations.en;
  const formatPrice = useCallback(
    (amountUSD, overrideCurrency) => formatMoneyFromUSD(amountUSD, overrideCurrency || currency, fx),
    [currency, fx]
  );

  const currentCountryConfig = countries.find((c) => c.code === country) || null;
  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const selectedCartItems = cart.filter((i) => i.selected !== false);
  const selectedCartCount = selectedCartItems.reduce((sum, i) => sum + i.qty, 0);

  return (
    <StorefrontContext.Provider
      value={{
        user,
        logout,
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
        wishlistIds,
        toggleWishlist,
        compareItems,
        toggleCompare,
        clearCompare,
        recentlyViewed,
        recordRecentlyViewed,
        cart,
        cartCount,
        selectedCartItems,
        selectedCartCount,
        savedForLater,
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
    </StorefrontContext.Provider>
  );
}

export function useStorefront() {
  return useContext(StorefrontContext);
}
