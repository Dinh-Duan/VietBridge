import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../utils/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const revision = useRef(0);

  const refreshSession = useCallback(async () => {
    const current = ++revision.current;
    try {
      const response = await apiRequest('/api/auth/session');
      if (current !== revision.current) return;
      if (response.user) {
        setUser(response.user);
      } else if (response.canRefresh) {
        try {
          const refreshed = await apiRequest('/api/auth/refresh', { method: 'POST' });
          if (current === revision.current) setUser(refreshed.user || null);
        } catch {
          if (current === revision.current) setUser(null);
        }
      } else {
        setUser(null);
      }
    } catch {
      if (current === revision.current) setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
    const clearExpiredSession = () => {
      revision.current += 1;
      setUser(null);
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
    setUser(response.user);
    return response.user;
  };

  const logout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    revision.current += 1;
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, authLoading, authenticate, logout, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
