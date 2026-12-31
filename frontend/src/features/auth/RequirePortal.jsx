import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import SessionLoading from '../../components/SessionLoading.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import { portals, roleHome } from '../../layouts/portals.js';
import { useAuth } from './AuthContext.jsx';

export default function RequirePortal({ role }) {
  const { user, authLoading, sessionError, refreshSession } = useAuth();
  const { lang } = usePortalLang();
  const location = useLocation();
  if (authLoading) return <SessionLoading lang={lang} />;
  if (!user && sessionError) return <SessionLoading lang={lang} onRetry={refreshSession} />;
  if (!user) return <Navigate to={`${portals[role].home}/login`} replace state={{ from: location.pathname + location.search }} />;
  if (user.role !== role) return <Navigate to={roleHome(user.role, user.preferredLang)} replace />;
  return <Outlet />;
}
