import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

const STORAGE_KEY = 'vb_portal_lang';
const PortalLangContext = createContext(null);

function readInitialLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'vi') return saved;
  } catch {
    // ignore storage restrictions
  }
  return 'vi';
}

export function PortalLangProvider({ children }) {
  const [lang, setLangState] = useState(readInitialLang);

  const setLang = useCallback((next) => {
    const value = next === 'en' ? 'en' : 'vi';
    setLangState(value);
    try {
      localStorage.setItem(STORAGE_KEY, value);
    } catch {
      // ignore storage restrictions
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'vi' ? 'en' : 'vi');
  }, [lang, setLang]);

  const value = useMemo(() => {
    const vi = lang === 'vi';
    return {
      lang,
      vi,
      locale: vi ? 'vi-VN' : 'en-US',
      setLang,
      toggleLang,
      t: (viText, enText) => (vi ? viText : enText)
    };
  }, [lang, setLang, toggleLang]);

  return <PortalLangContext.Provider value={value}>{children}</PortalLangContext.Provider>;
}

export function usePortalLang() {
  const ctx = useContext(PortalLangContext);
  if (!ctx) {
    return {
      lang: 'vi',
      vi: true,
      locale: 'vi-VN',
      setLang: () => {},
      toggleLang: () => {},
      t: (viText) => viText
    };
  }
  return ctx;
}
