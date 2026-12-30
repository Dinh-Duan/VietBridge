import React, { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import SessionLoading from '../../components/SessionLoading.jsx';
import { BrandMark } from '../../components/BrandLogo.jsx';
import { portals, roleHome } from '../../layouts/portals.js';

export default function AuthPage({ role = 'customer', lang = 'vi', countries = [] }) {
  const { user, authLoading, authenticate } = useAuth();
  const location = useLocation();
  const portal = portals[role];
  const vi = lang === 'vi';
  const [register, setRegister] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [country, setCountry] = useState('US');

  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = { email: form.get('email').trim(), password: form.get('password') };
    if (register) {
      const market = countries.find(({ code }) => code === country);
      Object.assign(fields, {
        name: form.get('name').trim(),
        country,
        timezone: market?.timezone || 'America/New_York',
        preferredCurrency: market?.currency || 'USD',
        preferredLang: lang
      });
    }
    setError('');
    setSubmitting(true);
    try {
      await authenticate(role, fields, register);
    } catch (err) {
      const wrongPortal = vi && err.code === 'FORBIDDEN_ROLE';
      setError(wrongPortal ? 'Tài khoản này không có quyền đăng nhập vào khu vực này.' : err.message);
      setSubmitting(false);
    }
  };

  if (authLoading) return <SessionLoading />;
  if (user) {
    const from = location.state?.from;
    const scope = portal?.home || `/${lang}`;
    const requested = user.role === role && typeof from === 'string' &&
      (from === scope || from.startsWith(`${scope}/`) || from.startsWith(`${scope}?`)) &&
      !from.includes('\\') && !from.startsWith(`${scope}/login`) && !from.startsWith(`${scope}/auth`);
    return <Navigate to={requested ? from : roleHome(user.role, lang)} replace />;
  }

  const Icon = portal?.icon || KeyRound;
  const title = portal?.title || (vi ? 'Tài khoản mua hàng' : 'Buyer account');
  const submitLabel = register ? (vi ? 'Tạo tài khoản' : 'Create account') : (vi ? 'Đăng nhập' : 'Sign in');

  return (
    <section className={portal ? `portal-login portal-${role}` : 'mx-auto max-w-lg px-4 py-12'}>
      <div className={portal ? 'portal-login-panel' : 'card-glass space-y-5 p-6 sm:p-8'}>
        <div>
          {portal ? (
            <span className="portal-mark mb-4">
              <Icon size={22} aria-hidden="true" />
            </span>
          ) : (
            <div className="mb-4 inline-flex items-center gap-2.5">
              <BrandMark size={42} />
            </div>
          )}
          <h1 className="text-2xl font-extrabold">{title}</h1>
          {portal && <p className="mt-2 text-sm text-slate-600">{portal.description}</p>}
        </div>
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {register && (
            <>
              <div className="space-y-1 text-sm">
                <label htmlFor="auth-name" className="block font-semibold">{vi ? 'Họ và tên' : 'Full name'}</label>
                <input id="auth-name" required name="name" autoComplete="name" className="auth-input" />
              </div>
              {countries.length > 0 && (
                <div className="space-y-1 text-sm">
                  <label htmlFor="auth-country" className="block font-semibold">{vi ? 'Quốc gia' : 'Country'}</label>
                  <select id="auth-country" value={country} onChange={(event) => setCountry(event.target.value)} className="auth-input">
                    {countries.map((market) => <option key={market.code} value={market.code}>{market.name[lang]}</option>)}
                  </select>
                </div>
              )}
            </>
          )}
          <div className="space-y-1 text-sm">
            <label htmlFor="auth-email" className="block font-semibold">Email</label>
            <input id="auth-email" required type="email" name="email" autoComplete="username" className="auth-input" />
          </div>
          <div className="space-y-1 text-sm">
            <label htmlFor="auth-password" className="block font-semibold">{vi ? 'Mật khẩu' : 'Password'}</label>
            <input id="auth-password" required type="password" name="password" minLength={register ? 6 : undefined} autoComplete={register ? 'new-password' : 'current-password'} className="auth-input" />
          </div>
          <button type="submit" disabled={submitting} className="auth-submit">
            {submitting ? (vi ? 'Đang xử lý…' : 'Please wait…') : submitLabel}
          </button>
        </form>
        {!portal && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => { setRegister(!register); setError(''); }}
            className="text-sm font-semibold text-brand-700 hover:underline"
          >
            {register ? (vi ? 'Đã có tài khoản? Đăng nhập' : 'Already have an account? Sign in') : (vi ? 'Tạo tài khoản mua hàng' : 'Create a buyer account')}
          </button>
        )}
      </div>
    </section>
  );
}
