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
            .map((item) => ({ ...item, qty: Math.min(200, Math.floor(Number(item.qty))) }))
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

  // Persist cart
  useEffect(() => {
    localStorage.setItem('vb_cart', JSON.stringify(cart));
  }, [cart]);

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
            i.productId === product._id ? { ...i, stock: product.stock, qty: Math.min(limit, i.qty + added) } : i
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
            qty: added
          }
        ];
      });
      trackEvent('add_to_cart', {
        productId: product._id,
        category: product.category,
        cartValueUSD: unitPrice(product, inCart + added) * added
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

  const clearCart = useCallback(() => setCart([]), []);

  const t = translations[lang] || translations.en;
  const formatPrice = useCallback(
    (amountUSD, overrideCurrency) => formatMoneyFromUSD(amountUSD, overrideCurrency || currency, fx),
    [currency, fx]
  );

  const currentCountryConfig = countries.find((c) => c.code === country) || null;
  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);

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
        cart,
        cartCount,
        addToCart,
        updateCartQty,
        removeFromCart,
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
