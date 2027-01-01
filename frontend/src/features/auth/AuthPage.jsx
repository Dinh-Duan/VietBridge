import React, { useEffect, useState } from 'react';
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import SessionLoading from '../../components/SessionLoading.jsx';
import { BrandLogo } from '../../components/BrandLogo.jsx';
import { portals, portalText, roleHome } from '../../layouts/portals.js';
import { apiRequest } from '../../utils/api.js';

export default function AuthPage({ role = 'customer', lang = 'vi', countries = [] }) {
  const { user, authLoading, sessionError, refreshSession, authenticate } = useAuth();
  const portalLang = usePortalLang();
  const location = useLocation();
  const portal = portals[role];
  const effectiveLang = portal ? portalLang.lang : lang;
  const vi = effectiveLang === 'vi';
  const [register, setRegister] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [country, setCountry] = useState('US');
  // Password recovery: 'request' (enter email) -> 'reset' (enter 6-digit code + new password).
  const [recovery, setRecovery] = useState(null);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryPassword, setRecoveryPassword] = useState('');
  const [demoCode, setDemoCode] = useState('');
  const [notice, setNotice] = useState('');
  const canApplyRole = role === 'seller' || role === 'operator';

  const title = portal ? portalText(portal.title, effectiveLang) : (vi ? 'Tài khoản mua hàng' : 'Buyer account');

  useEffect(() => {
    document.documentElement.lang = effectiveLang;
    document.title = `${title} · VietBridge Export`;
  }, [title, effectiveLang]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = { email: form.get('email').trim(), password: form.get('password') };
    if (register && !portal) {
      const market = countries.find(({ code }) => code === country);
      Object.assign(fields, {
        name: form.get('name').trim(),
        country,
        timezone: market?.timezone || 'America/New_York',
        preferredCurrency: market?.currency || 'USD',
        preferredLang: effectiveLang
      });
    }
    setError('');
    setSubmitting(true);
    try {
      await authenticate(role, fields, register);
    } catch (err) {
      const wrongPortal = err.code === 'FORBIDDEN_ROLE';
      setError(
        wrongPortal
          ? (vi ? 'Tài khoản này không có quyền đăng nhập vào khu vực này.' : 'This account does not have permission to sign in to this portal.')
          : err.message
      );
      setSubmitting(false);
    }
  };

  const openRecovery = () => {
    setRecovery('request');
    setError('');
    setNotice('');
    setDemoCode('');
    setRecoveryCode('');
    setRecoveryPassword('');
  };

  const closeRecovery = () => {
    setRecovery(null);
    setError('');
    setDemoCode('');
  };

  const handleRequestCode = async (event) => {
    event.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      const data = await apiRequest('/api/auth/forgot-password', { method: 'POST', body: { email: recoveryEmail.trim() } });
      setDemoCode(data.demoResetCode || '');
      setNotice(vi
        ? 'Nếu email tồn tại, mã xác nhận 6 số đã được tạo (hiệu lực 15 phút).'
        : 'If the account exists, a 6-digit code has been issued (valid for 15 minutes).');
      setRecovery('reset');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: { email: recoveryEmail.trim(), code: recoveryCode.trim(), newPassword: recoveryPassword }
      });
      setRecovery(null);
      setDemoCode('');
      setNotice(vi ? 'Đã đặt lại mật khẩu. Vui lòng đăng nhập bằng mật khẩu mới.' : 'Password reset. Please sign in with your new password.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (authLoading) return <SessionLoading lang={effectiveLang} />;
  if (!user && sessionError) return <SessionLoading lang={effectiveLang} onRetry={refreshSession} />;
  if (user) {
    const from = location.state?.from;
    const scope = portal?.home || `/${effectiveLang}`;
    const requested = user.role === role && typeof from === 'string' &&
      (from === scope || from.startsWith(`${scope}/`) || from.startsWith(`${scope}?`)) &&
      !from.includes('\\') && !from.startsWith(`${scope}/login`) && !from.startsWith(`${scope}/auth`);
    return <Navigate to={requested ? from : roleHome(user.role, effectiveLang)} replace />;
  }

  const submitLabel = register && !portal ? (vi ? 'Tạo tài khoản' : 'Create account') : (vi ? 'Đăng nhập' : 'Sign in');

  return (
    <section className={portal ? `portal-login portal-${role}` : 'mx-auto max-w-md px-4 py-12'}>
      <div className={portal ? 'portal-login-panel' : 'shop-panel space-y-5 p-6 sm:p-8'}>
        <div>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <BrandLogo size={34} />
            {portal && (
              <div className="flex items-center gap-2.5">
                <div
                  role="group"
                  aria-label={vi ? 'Chọn ngôn ngữ' : 'Language'}
                  className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold"
                >
                  {['vi', 'en'].map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => portalLang.setLang(code)}
                      aria-pressed={effectiveLang === code}
                      className={`rounded-md px-2 py-0.5 uppercase transition ${
                        effectiveLang === code ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {code}
                    </button>
                  ))}
                </div>
                <Link
                  to={`/${effectiveLang}`}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900"
                >
                  <ArrowLeft size={14} aria-hidden="true" /> {vi ? 'Cửa hàng' : 'Storefront'}
                </Link>
              </div>
            )}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          {portal && <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{portalText(portal.description, effectiveLang)}</p>}
        </div>
        {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}
        {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        {recovery ? (
          <form key="recovery-form" onSubmit={recovery === 'request' ? handleRequestCode : handleResetPassword} className="space-y-4 text-sm">
            <h2 className="text-base font-semibold text-slate-900">{vi ? 'Khôi phục mật khẩu' : 'Reset your password'}</h2>
            <div className="space-y-1.5">
              <label htmlFor="recovery-email" className="block text-sm font-medium text-slate-700">Email</label>
              <input
                id="recovery-email"
                required
                type="email"
                autoComplete="username"
                readOnly={recovery === 'reset'}
                value={recoveryEmail}
                onChange={(event) => setRecoveryEmail(event.target.value)}
                className="auth-input"
              />
            </div>
            {recovery === 'reset' && (
              <>
                {demoCode && (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                    {vi ? 'Môi trường demo (không gửi email) · Mã của bạn: ' : 'Demo environment (no email sent) · Your code: '}
                    <strong className="font-mono text-sm tracking-widest">{demoCode}</strong>
                  </p>
                )}
                <div className="space-y-1.5">
                  <label htmlFor="recovery-code" className="block text-sm font-medium text-slate-700">{vi ? 'Mã xác nhận 6 số' : '6-digit code'}</label>
                  <input
                    id="recovery-code"
                    required
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    autoComplete="one-time-code"
                    value={recoveryCode}
                    onChange={(event) => setRecoveryCode(event.target.value.replace(/\D/g, ''))}
                    className="auth-input font-mono tracking-widest"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="recovery-password" className="block text-sm font-medium text-slate-700">{vi ? 'Mật khẩu mới' : 'New password'}</label>
                  <input
                    id="recovery-password"
                    required
                    type="password"
                    minLength={6}
                    autoComplete="new-password"
                    value={recoveryPassword}
                    onChange={(event) => setRecoveryPassword(event.target.value)}
                    className="auth-input"
                  />
                </div>
              </>
            )}
            <button type="submit" disabled={submitting} className="auth-submit">
              {submitting
                ? (vi ? 'Đang xử lý…' : 'Please wait…')
                : recovery === 'request' ? (vi ? 'Gửi mã xác nhận' : 'Send reset code') : (vi ? 'Đặt lại mật khẩu' : 'Reset password')}
            </button>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              {recovery === 'reset' && (
                <button type="button" disabled={submitting} onClick={() => setRecovery('request')} className="font-medium text-slate-600 hover:underline">
                  {vi ? 'Gửi lại mã' : 'Resend code'}
                </button>
              )}
              <button type="button" disabled={submitting} onClick={closeRecovery} className="font-medium text-[#234c38] hover:underline">
                {vi ? 'Quay lại đăng nhập' : 'Back to sign in'}
              </button>
            </div>
          </form>
        ) : (
        <form key="auth-form" onSubmit={handleSubmit} className="space-y-4 text-sm">
          {register && !portal && (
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
                minLength={register ? (canApplyRole ? 8 : 6) : undefined}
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
          {!register && (
            <div className="text-right">
              <button type="button" onClick={openRecovery} className="text-xs font-medium text-slate-600 hover:text-slate-900 hover:underline">
                {vi ? 'Quên mật khẩu?' : 'Forgot password?'}
              </button>
            </div>
          )}
          <button type="submit" disabled={submitting} className="auth-submit">
            {submitting ? (vi ? 'Đang xử lý…' : 'Please wait…') : submitLabel}
          </button>
        </form>
        )}
        {!portal && !recovery && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => { setRegister(!register); setError(''); setNotice(''); }}
            className="text-sm font-medium text-[#234c38] hover:underline"
          >
            {register ? (vi ? 'Đã có tài khoản? Đăng nhập' : 'Already have an account? Sign in') : (vi ? 'Tạo tài khoản mua hàng' : 'Create a buyer account')}
          </button>
        )}
        {canApplyRole && !recovery && (
          <Link
            to={`/${effectiveLang}/${role === 'seller' ? 'become-seller' : 'become-operator'}`}
            className="block text-center text-sm font-medium text-[#234c38] hover:underline"
          >
            {role === 'seller'
              ? (vi ? 'Chưa có tài khoản xưởng? Đăng ký mở gian hàng' : 'New workshop? Apply to become a seller')
              : (vi ? 'Chưa có tài khoản? Đăng ký nhân sự vận hành' : 'New staff? Apply as an operator')}
          </Link>
        )}
        {!portal && !recovery && (
          <div className="border-t border-slate-200 pt-4 space-y-2">
            <p className="text-xs font-medium text-slate-500">
              {vi ? 'Bạn muốn bán hàng hoặc tham gia vận hành?' : 'Want to sell or join our operations team?'}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link
                to={`/${effectiveLang}/become-seller`}
                className="inline-flex items-center justify-center rounded-lg border border-[#d9e0d5] bg-[#f4f7f1] px-3 py-2 text-xs font-semibold text-[#1d3026] hover:bg-[#e7ecdf] text-center"
              >
                {vi ? 'Đăng ký Người bán (Xưởng)' : 'Register as Seller'}
              </Link>
              <Link
                to={`/${effectiveLang}/become-operator`}
                className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 text-center"
              >
                {vi ? 'Đăng ký Vận hành' : 'Register as Operator'}
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
