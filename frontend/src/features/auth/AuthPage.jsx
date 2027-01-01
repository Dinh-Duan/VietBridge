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
  const [register, setRegister] = useState(() => new URLSearchParams(location.search).get('mode') === 'register');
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
  const [applicationSubmitted, setApplicationSubmitted] = useState(null);
  const canApplyRole = role === 'seller' || role === 'operator';

  const title = portal ? portalText(portal.title, effectiveLang) : (vi ? 'Tài khoản mua hàng' : 'Buyer account');

  useEffect(() => {
    document.documentElement.lang = effectiveLang;
    document.title = `${title} · VietBridge Export`;
  }, [title, effectiveLang]);

  useEffect(() => {
    if (new URLSearchParams(location.search).get('mode') === 'register' && (!portal || canApplyRole)) {
      setRegister(true);
      setRecovery(null);
      setError('');
    }
  }, [location.search, portal, canApplyRole]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fields = { email: form.get('email').trim(), password: form.get('password') };
    if (register) {
      if (canApplyRole) {
        const payload = {
          name: String(form.get('name') || '').trim(),
          email: String(form.get('email') || '').trim(),
          password: String(form.get('password') || ''),
          phone: String(form.get('phone') || '').trim(),
          taxOrLicenseCode: String(form.get('taxOrLicenseCode') || '').trim(),
          description: String(form.get('description') || '').trim(),
          portfolioOrDocsNote: String(form.get('portfolioOrDocsNote') || '').trim(),
          preferredLang: effectiveLang
        };
        if (role === 'seller') {
          Object.assign(payload, {
            shopName: String(form.get('shopName') || '').trim(),
            originProvince: String(form.get('originProvince') || '').trim(),
            category: String(form.get('category') || 'handicrafts')
          });
        } else {
          Object.assign(payload, {
            department: String(form.get('department') || 'customs'),
            experienceYears: Number(form.get('experienceYears') || 0)
          });
        }
        setError('');
        setNotice('');
        setSubmitting(true);
        try {
          const data = await apiRequest(`/api/auth/register/${role}`, { method: 'POST', body: payload });
          setApplicationSubmitted({ role, applicationId: data.applicationId, email: payload.email });
          setRegister(false);
        } catch (err) {
          setError(err.message);
        } finally {
          setSubmitting(false);
        }
        return;
      }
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

  const submitLabel = register
    ? (canApplyRole
      ? (vi ? 'Gửi hồ sơ đăng ký (chờ duyệt)' : 'Submit application for review')
      : (vi ? 'Tạo tài khoản' : 'Create account'))
    : (vi ? 'Đăng nhập' : 'Sign in');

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
        {applicationSubmitted && (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 space-y-1.5">
            <div className="font-semibold">
              {vi ? 'Đã gửi hồ sơ đăng ký thành công!' : 'Application submitted successfully!'}
            </div>
            <p className="text-xs leading-relaxed">
              {vi
                ? `Tài khoản ${applicationSubmitted.email} đang ở trạng thái Chờ Admin xét duyệt. Admin sẽ xác minh danh tính, liên hệ và giấy tờ trước khi kích hoạt đăng nhập.`
                : `Your account ${applicationSubmitted.email} is pending Admin review. An administrator will verify your identity, contact details, and documents before activating sign-in.`}
            </p>
            <div className="font-mono text-[11px] text-emerald-800">
              {vi ? 'Mã hồ sơ' : 'Application ID'}: {applicationSubmitted.applicationId}
            </div>
            <button
              type="button"
              onClick={() => setApplicationSubmitted(null)}
              className="pt-1 text-xs font-semibold text-emerald-900 underline"
            >
              {vi ? 'Đóng thông báo' : 'Dismiss'}
            </button>
          </div>
        )}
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
          {register && canApplyRole && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950 leading-relaxed">
              {role === 'seller'
                ? (vi
                  ? 'Hồ sơ xưởng sản xuất cần được Admin xác minh kỹ (danh tính, SĐT, MST/GPKD, năng lực) trước khi mở quyền đăng nhập.'
                  : 'Workshop seller applications require thorough Admin verification (identity, phone, business license/tax ID) before login is enabled.')
                : (vi
                  ? 'Hồ sơ nhân sự vận hành cần được Admin xác minh kỹ (danh tính, SĐT, CCCD/mã NV, kinh nghiệm) trước khi cấp quyền hệ thống.'
                  : 'Operator applications require thorough Admin verification (identity, phone, ID/employee code, experience) before system access is granted.')}
            </div>
          )}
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
              {canApplyRole ? (
                <>
                  <div className="space-y-1.5">
                    <label htmlFor="auth-phone" className="block text-sm font-medium text-slate-700">{vi ? 'Số điện thoại liên hệ' : 'Contact phone'}</label>
                    <input
                      id="auth-phone"
                      required
                      type="tel"
                      name="phone"
                      placeholder="0912345678"
                      className="auth-input"
                    />
                  </div>
                  {role === 'seller' ? (
                    <>
                      <div className="space-y-1.5">
                        <label htmlFor="auth-shopName" className="block text-sm font-medium text-slate-700">{vi ? 'Tên xưởng / Gian hàng' : 'Workshop / Shop name'}</label>
                        <input id="auth-shopName" required name="shopName" placeholder={vi ? 'VD: Gốm sứ Bát Tràng Minh Phát' : 'e.g. Minh Phat Ceramics'} className="auth-input" />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label htmlFor="auth-province" className="block text-sm font-medium text-slate-700">{vi ? 'Tỉnh / Thành phố' : 'Province / City'}</label>
                          <input id="auth-province" required name="originProvince" placeholder={vi ? 'VD: Hà Nội' : 'e.g. Ha Noi'} className="auth-input" />
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="auth-category" className="block text-sm font-medium text-slate-700">{vi ? 'Ngành hàng chính' : 'Primary category'}</label>
                          <select id="auth-category" name="category" defaultValue="handicrafts" className="auth-input">
                            <option value="handicrafts">{vi ? 'Mây tre & Thủ công' : 'Handicrafts'}</option>
                            <option value="ceramics">{vi ? 'Gốm sứ mỹ nghệ' : 'Ceramics'}</option>
                            <option value="coffee_tea">{vi ? 'Cà phê & Trà' : 'Coffee & Tea'}</option>
                            <option value="silk_textiles">{vi ? 'Lụa & Thổ cẩm' : 'Silk & Textiles'}</option>
                          </select>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="auth-tax" className="block text-sm font-medium text-slate-700">{vi ? 'Mã số thuế / Số GPKD / Hộ kinh doanh' : 'Tax ID / Business license number'}</label>
                        <input id="auth-tax" required minLength={5} name="taxOrLicenseCode" placeholder={vi ? 'VD: 0108123456' : 'e.g. 0108123456'} className="auth-input font-mono" />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <label htmlFor="auth-dept" className="block text-sm font-medium text-slate-700">{vi ? 'Bộ phận ứng tuyển' : 'Department'}</label>
                          <select id="auth-dept" name="department" defaultValue="customs" className="auth-input">
                            <option value="customs">{vi ? 'Thông quan & Chứng từ' : 'Customs & Docs'}</option>
                            <option value="warehouse">{vi ? 'Kho xuất khẩu' : 'Export Warehouse'}</option>
                            <option value="logistics">{vi ? 'Điều phối vận tải' : 'Logistics'}</option>
                            <option value="disputes">{vi ? 'Xử lý khiếu nại' : 'Returns & Disputes'}</option>
                          </select>
                        </div>
                        <div className="space-y-1.5">
                          <label htmlFor="auth-exp" className="block text-sm font-medium text-slate-700">{vi ? 'Số năm kinh nghiệm' : 'Years of experience'}</label>
                          <input id="auth-exp" required type="number" min={0} max={60} step={1} defaultValue={1} name="experienceYears" className="auth-input" />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <label htmlFor="auth-tax" className="block text-sm font-medium text-slate-700">{vi ? 'Số CCCD / Mã nhân sự / Chứng chỉ XNK' : 'National ID / Employee code / Cert.'}</label>
                        <input id="auth-tax" required minLength={5} name="taxOrLicenseCode" placeholder={vi ? 'VD: 001098012345' : 'e.g. OPS-2027-01'} className="auth-input font-mono" />
                      </div>
                    </>
                  )}
                  <div className="space-y-1.5">
                    <label htmlFor="auth-description" className="block text-sm font-medium text-slate-700">
                      {role === 'seller'
                        ? (vi ? 'Mô tả xưởng sản xuất & sản phẩm (tối thiểu 20 ký tự)' : 'Workshop & product overview (min 20 chars)')
                        : (vi ? 'Kinh nghiệm vận hành / xuất nhập khẩu (tối thiểu 20 ký tự)' : 'Operations / export experience (min 20 chars)')}
                    </label>
                    <textarea id="auth-description" required minLength={20} rows={3} name="description" className="auth-input py-2" />
                  </div>
                  <div className="space-y-1.5">
                    <label htmlFor="auth-docs" className="block text-sm font-medium text-slate-700">{vi ? 'Link / ghi chú hồ sơ minh chứng (tùy chọn)' : 'Verification docs link / note (optional)'}</label>
                    <input id="auth-docs" name="portfolioOrDocsNote" placeholder={vi ? 'Google Drive / Website / Fanpage xưởng…' : 'Drive link / Website / Portfolio…'} className="auth-input" />
                  </div>
                </>
              ) : countries.length > 0 && (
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
        {(!portal || canApplyRole) && !recovery && (
          <button
            type="button"
            disabled={submitting}
            onClick={() => { setRegister(!register); setError(''); setNotice(''); setApplicationSubmitted(null); }}
            className="text-sm font-medium text-[#234c38] hover:underline"
          >
            {register
              ? (vi ? 'Đã có tài khoản? Đăng nhập' : 'Already have an account? Sign in')
              : role === 'seller'
                ? (vi ? 'Đăng ký mở tài khoản người bán (cần Admin duyệt)' : 'Register a seller account (Admin approval)')
                : role === 'operator'
                  ? (vi ? 'Đăng ký tài khoản vận hành (cần Admin duyệt)' : 'Register an operator account (Admin approval)')
                  : (vi ? 'Tạo tài khoản mua hàng' : 'Create a buyer account')}
          </button>
        )}
        {!portal && !recovery && (
          <div className="border-t border-slate-200 pt-4 space-y-2">
            <p className="text-xs font-medium text-slate-500">
              {vi ? 'Bạn muốn bán hàng hoặc tham gia vận hành?' : 'Want to sell or join our operations team?'}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Link
                to="/seller/login?mode=register"
                className="inline-flex items-center justify-center rounded-lg border border-[#d9e0d5] bg-[#f4f7f1] px-3 py-2 text-xs font-semibold text-[#1d3026] hover:bg-[#e7ecdf] text-center"
              >
                {vi ? 'Đăng ký Người bán (Xưởng)' : 'Register as Seller'}
              </Link>
              <Link
                to="/operator/login?mode=register"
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
