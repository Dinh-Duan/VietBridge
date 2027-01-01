import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest, refreshSessionToken } from '../../utils/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [sessionError, setSessionError] = useState(false);
  const revision = useRef(0);
  const sessionKnown = useRef(false);

  const refreshSession = useCallback(async () => {
    const current = ++revision.current;
    try {
      const response = await apiRequest('/api/auth/session');
      if (current !== revision.current) return;
      const session = !response.user && response.canRefresh ? await refreshSessionToken() : response;
      if (current !== revision.current) return;
      sessionKnown.current = true;
      setUser(session.user || null);
      setSessionError(false);
    } catch (err) {
      if (current === revision.current) {
        if (err.status === 401) {
          sessionKnown.current = true;
          setUser(null);
          setSessionError(false);
        } else {
          setSessionError(!sessionKnown.current);
        }
      }
    } finally {
      if (current === revision.current) setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
    const clearExpiredSession = () => {
      revision.current += 1;
      sessionKnown.current = true;
      setUser(null);
      setSessionError(false);
      setAuthLoading(false);
    };
    window.addEventListener('focus', refreshSession);
    window.addEventListener('vb:session-expired', clearExpiredSession);
    return () => {
      revision.current += 1;
      window.removeEventListener('focus', refreshSession);
      window.removeEventListener('vb:session-expired', clearExpiredSession);
    };
  }, [refreshSession]);

  const authenticate = async (portal, fields, register = false) => {
    const path = register ? '/api/auth/register' : `/api/auth/login/${portal}`;
    const response = await apiRequest(path, { method: 'POST', body: fields });
    revision.current += 1;
    sessionKnown.current = true;
    setUser(response.user);
    setSessionError(false);
    return response.user;
  };

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    revision.current += 1;
    sessionKnown.current = true;
    try {
      localStorage.removeItem('vb_compare');
      localStorage.removeItem('vb_recent');
      localStorage.removeItem('vb_wishlist');
      sessionStorage.removeItem('vb_checkout_preferences');
      sessionStorage.removeItem('vb_campaign_voucher');
      sessionStorage.removeItem('vb_affiliate_ref');
      window.dispatchEvent(new Event('vb:auth-changed'));
    } catch {
      // Ignore storage failures in restricted contexts
    }
    setUser(null);
    setSessionError(false);
  };

  return (
    <AuthContext.Provider value={{ user, authLoading, sessionError, authenticate, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
