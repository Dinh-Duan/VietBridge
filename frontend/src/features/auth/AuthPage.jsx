import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import SessionLoading from '../../components/SessionLoading.jsx';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import { portals, roleHome } from '../../layouts/portals.js';

export default function AuthPage({ role = 'customer', lang = 'vi', countries = [] }) {
  const { user, authLoading, authenticate } = useAuth();
  const location = useLocation();
  const portal = portals[role];
  const vi = portal ? true : lang === 'vi';
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [country, setCountry] = useState('US');

  const title = portal?.title || (vi ? 'Tài khoản mua hàng' : 'Buyer account');

  useEffect(() => {
    document.title = `${title} · VietBridge Export`;
  }, [title]);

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

  const submitLabel = register ? (vi ? 'Tạo tài khoản' : 'Create account') : (vi ? 'Đăng nhập' : 'Sign in');

  return (
    <section className={portal ? `portal-login portal-${role}` : 'mx-auto max-w-md px-4 py-12'}>
      <div className={portal ? 'portal-login-panel' : 'shop-panel space-y-5 p-6 sm:p-8'}>
        <div>
          <div className="mb-5 flex items-center justify-between gap-3">
            <BrandLogo size={34} />
            {portal && (
              <Link
                to="/vi"
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
              >
                <ArrowLeft size={14} aria-hidden="true" /> Cửa hàng
              </Link>
            )}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {portal && <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{portal.description}</p>}
        </div>
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {register && (
            <>
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-sm font-medium text-slate-700">{vi ? 'Họ và tên' : 'Full name'}</label>
                <input
                  id="auth-name"
                  required
                  name="name"
                  autoComplete="name"
                  placeholder={vi ? 'Nguyễn Văn A' : 'Alex Morgan'}
                  className="auth-input"
                />
              </div>
              {countries.length > 0 && (
                <div className="space-y-1.5">
                  <label htmlFor="auth-country" className="block text-sm font-medium text-slate-700">{vi ? 'Quốc gia' : 'Country'}</label>
                  <select id="auth-country" value={country} onChange={(event) => setCountry(event.target.value)} className="auth-input">
                    {countries.map((market) => <option key={market.code} value={market.code}>{market.name[lang]}</option>)}
                  </select>
                </div>
              )}
            </>
          )}
          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="block text-sm font-medium text-slate-700">Email</label>
            <input
              id="auth-email"
              required
              type="email"
              name="email"
              autoComplete="username"
              placeholder={portal ? 'name@vietbridge.vn' : 'you@example.com'}
              className="auth-input"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="block text-sm font-medium text-slate-700">{vi ? 'Mật khẩu' : 'Password'}</label>
            <div className="relative">
              <input
                id="auth-password"
                required
                type={showPassword ? 'text' : 'password'}
                name="password"
                minLength={register ? 6 : undefined}
                autoComplete={register ? 'new-password' : 'current-password'}
                placeholder="••••••••"
                className="auth-input pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? (vi ? 'Ẩn mật khẩu' : 'Hide password') : (vi ? 'Hiện mật khẩu' : 'Show password')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-slate-700"
              >
                {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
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
            className="text-sm font-medium text-[#234c38] hover:underline"
          >
            {register ? (vi ? 'Đã có tài khoản? Đăng nhập' : 'Already have an account? Sign in') : (vi ? 'Tạo tài khoản mua hàng' : 'Create a buyer account')}
          </button>
        )}
      </div>
    </section>
  );
}
