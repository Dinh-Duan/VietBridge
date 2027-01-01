import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  Camera,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Save,
  ShieldCheck,
  Store,
  Truck,
  UserRound
} from 'lucide-react';
import { useAuth } from './AuthContext.jsx';
import { useNotice } from '../../context/NoticeContext.jsx';
import { usePortalLang } from '../../context/PortalLangContext.jsx';
import { apiRequest, uploadImages } from '../../utils/api.js';

const ROLE_META = {
  admin: { vi: 'Quản trị hệ thống', en: 'System Administrator', icon: ShieldCheck },
  operator: { vi: 'Nhân sự vận hành', en: 'Export Operations', icon: Truck },
  seller: { vi: 'Chủ xưởng / Người bán', en: 'Workshop Seller', icon: Store }
};

const DEPARTMENT_LABELS = {
  customs: { vi: 'Thông quan & Chứng từ', en: 'Customs & Documents' },
  warehouse: { vi: 'Kho gom hàng', en: 'Consolidation Warehouse' },
  logistics: { vi: 'Điều phối vận chuyển', en: 'Shipping Logistics' },
  disputes: { vi: 'Xử lý khiếu nại & Đổi trả', en: 'Disputes & Returns' }
};

const CATEGORY_LABELS = {
  handicrafts: { vi: 'Mây tre & Thủ công', en: 'Bamboo & Handicrafts' },
  ceramics: { vi: 'Gốm sứ mỹ nghệ', en: 'Artisan Ceramics' },
  coffee_tea: { vi: 'Cà phê & Trà đặc sản', en: 'Specialty Coffee & Tea' },
  silk_textiles: { vi: 'Lụa & Thổ cẩm', en: 'Silk & Textiles' }
};

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function PortalProfilePage() {
  const { user, refreshSession } = useAuth();
  const showToast = useNotice();
  const { lang, locale, t } = usePortalLang();

  const isSeller = user?.role === 'seller';
  const isOperator = user?.role === 'operator';
  const roleInfo = ROLE_META[user?.role] || { vi: user?.role || '', en: user?.role || '', icon: UserRound };
  const RoleIcon = roleInfo.icon;

  const [verifiedApp, setVerifiedApp] = useState(null);
  const [form, setForm] = useState({
    name: '',
    shopName: '',
    originProvince: ''
  });
  const [saving, setSaving] = useState(false);

  // Seller storefront branding state
  const [branding, setBranding] = useState({
    workshopBanner: '',
    workshopLogo: '',
    bioVi: '',
    bioEn: '',
    moqVi: '',
    moqEn: ''
  });
  const [brandingSaving, setBrandingSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState('');

  // Password change state
  const [pwdForm, setPwdForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showPwd, setShowPwd] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setForm({
      name: user.name || '',
      shopName: user.shopName || '',
      originProvince: user.originProvince || ''
    });
    if (isSeller) {
      setBranding({
        workshopBanner: user.workshopBanner || '',
        workshopLogo: user.workshopLogo || '',
        bioVi: user.workshopBio?.vi || '',
        bioEn: user.workshopBio?.en || '',
        moqVi: user.moqPolicy?.vi || '',
        moqEn: user.moqPolicy?.en || ''
      });
    }
  }, [user, isSeller]);

  useEffect(() => {
    if (!user || (!isSeller && !isOperator)) {
      setVerifiedApp(null);
      return;
    }
    let active = true;
    apiRequest('/api/auth/me')
      .then((d) => {
        if (active) setVerifiedApp(d.verifiedApplication || null);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [user, isSeller, isOperator]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (cleanName.length < 2) {
      showToast(t('Vui lòng nhập họ tên hợp lệ (tối thiểu 2 ký tự).', 'Please enter a valid name (at least 2 characters).'), 'error');
      return;
    }
    if (isSeller && form.shopName.trim().length < 2) {
      showToast(t('Vui lòng nhập tên xưởng hợp lệ (tối thiểu 2 ký tự).', 'Please enter a valid workshop name (at least 2 characters).'), 'error');
      return;
    }
    setSaving(true);
    try {
      const body = { name: cleanName };
      if (isSeller) {
        body.shopName = form.shopName.trim();
        body.originProvince = form.originProvince.trim();
      }
      await apiRequest('/api/auth/profile', { method: 'PATCH', body });
      await refreshSession();
      showToast(t('Đã cập nhật thông tin tài khoản.', 'Account profile updated.'));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadBrandImage = async (target, files) => {
    if (!files?.length) return;
    setUploadingField(target);
    try {
      const urls = await uploadImages(files);
      if (urls[0]) {
        setBranding((prev) => ({
          ...prev,
          [target === 'banner' ? 'workshopBanner' : 'workshopLogo']: urls[0]
        }));
        showToast(t('Đã tải ảnh lên thành công.', 'Image uploaded successfully.'));
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setUploadingField('');
    }
  };

  const handleSaveBranding = async (e) => {
    e.preventDefault();
    setBrandingSaving(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: {
          workshopBanner: branding.workshopBanner.trim(),
          workshopLogo: branding.workshopLogo.trim(),
          workshopBio: { vi: branding.bioVi.trim(), en: branding.bioEn.trim() },
          moqPolicy: { vi: branding.moqVi.trim(), en: branding.moqEn.trim() }
        }
      });
      await refreshSession();
      showToast(t('Đã cập nhật nhận diện & chính sách gian hàng.', 'Workshop branding and MOQ policy updated.'));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setBrandingSaving(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwdForm.newPassword.length < 6) {
      showToast(t('Mật khẩu mới cần tối thiểu 6 ký tự.', 'New password must be at least 6 characters.'), 'error');
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      showToast(t('Xác nhận mật khẩu mới chưa khớp.', 'New password confirmation does not match.'), 'error');
      return;
    }
    setPwdSaving(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: {
          currentPassword: pwdForm.currentPassword,
          newPassword: pwdForm.newPassword
        }
      });
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast(t('Đã đổi mật khẩu thành công.', 'Password changed successfully.'));
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setPwdSaving(false);
    }
  };

  if (!user) return null;

  const sellerId = user._id || user.id;
  const deptLabel = verifiedApp?.department
    ? (DEPARTMENT_LABELS[verifiedApp.department]?.[lang] || verifiedApp.department)
    : '';
  const catLabel = verifiedApp?.category
    ? (CATEGORY_LABELS[verifiedApp.category]?.[lang] || verifiedApp.category)
    : '';

  return (
    <div className="portal-content max-w-3xl space-y-6">
      <header className="card-glass flex flex-wrap items-center gap-4 p-5 sm:p-6">
        {isSeller && branding.workshopLogo ? (
          <img
            src={branding.workshopLogo}
            alt={user.shopName || user.name}
            className="size-14 shrink-0 rounded-2xl border border-slate-200 bg-white object-cover"
          />
        ) : (
          <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-[var(--portal-accent)] text-lg font-semibold text-white">
            {getInitials(user.name)}
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
              {isSeller && user.shopName ? user.shopName : user.name}
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
              <RoleIcon size={13} aria-hidden="true" />
              {t(roleInfo.vi, roleInfo.en)}
            </span>
          </div>
          <p className="truncate text-xs text-slate-500">
            {isSeller && user.shopName && <>{user.name} · </>}
            <span className="font-mono">{user.email}</span>
            {user.createdAt && (
              <>
                {' · '}
                {t('Tham gia từ', 'Member since')}{' '}
                {new Date(user.createdAt).toLocaleDateString(locale)}
              </>
            )}
          </p>
        </div>
        {isSeller && sellerId && (
          <Link
            to={`/${lang}/workshops/${sellerId}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink size={14} aria-hidden="true" />
            {t('Xem gian hàng', 'View storefront')}
          </Link>
        )}
      </header>

      {/* Verified Partner/Staff Info (when registered & approved via application) */}
      {verifiedApp && (
        <section className="card-glass p-5 sm:p-6 space-y-3 text-xs">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <BadgeCheck size={16} className="text-emerald-700" aria-hidden="true" />
            {isSeller
              ? t('Thông tin pháp lý xưởng đã xác minh', 'Verified workshop credentials')
              : t('Thông tin nhân sự vận hành đã xác minh', 'Verified operations credentials')}
          </h2>
          <dl className="grid gap-3 sm:grid-cols-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            {verifiedApp.phone && (
              <div>
                <dt className="text-slate-500">{t('Số điện thoại liên hệ', 'Contact phone')}</dt>
                <dd className="mt-0.5 font-mono font-semibold text-slate-900">{verifiedApp.phone}</dd>
              </div>
            )}
            {verifiedApp.taxOrLicenseCode && (
              <div>
                <dt className="text-slate-500">
                  {isSeller ? t('MST / Số GPKD', 'Tax ID / License') : t('CCCD / Mã nhân sự', 'ID / Employee code')}
                </dt>
                <dd className="mt-0.5 font-mono font-semibold text-slate-900">{verifiedApp.taxOrLicenseCode}</dd>
              </div>
            )}
            {isSeller && catLabel && (
              <div>
                <dt className="text-slate-500">{t('Ngành hàng đăng ký', 'Registered category')}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{catLabel}</dd>
              </div>
            )}
            {isOperator && deptLabel && (
              <div>
                <dt className="text-slate-500">{t('Bộ phận phụ trách', 'Department')}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">{deptLabel}</dd>
              </div>
            )}
            {isOperator && Number(verifiedApp.experienceYears) > 0 && (
              <div>
                <dt className="text-slate-500">{t('Kinh nghiệm', 'Experience')}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {verifiedApp.experienceYears} {t('năm', 'years')}
                </dd>
              </div>
            )}
            {verifiedApp.reviewedAt && (
              <div>
                <dt className="text-slate-500">{t('Ngày xác minh', 'Verified on')}</dt>
                <dd className="mt-0.5 font-semibold text-slate-900">
                  {new Date(verifiedApp.reviewedAt).toLocaleDateString(locale)}
                </dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {/* Account Basic Info */}
      <form onSubmit={handleSaveProfile} className="card-glass space-y-4 p-5 sm:p-6 text-sm">
        <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
          <UserRound size={17} className="text-[var(--portal-accent)]" aria-hidden="true" />
          {t('Thông tin tài khoản', 'Account details')}
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label htmlFor="portal-profile-name" className="block text-xs font-semibold text-slate-700">
              {isSeller ? t('Họ tên người đại diện', 'Representative name') : t('Họ và tên', 'Full name')}
            </label>
            <input
              id="portal-profile-name"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="portal-profile-email" className="block text-xs font-semibold text-slate-700">
              Email
            </label>
            <input
              id="portal-profile-email"
              value={user.email || ''}
              disabled
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-500"
            />
          </div>

          {isSeller && (
            <>
              <div className="space-y-1">
                <label htmlFor="portal-profile-shop" className="block text-xs font-semibold text-slate-700">
                  {t('Tên xưởng / Gian hàng', 'Workshop / Store name')}
                </label>
                <input
                  id="portal-profile-shop"
                  required
                  minLength={2}
                  value={form.shopName}
                  onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="portal-profile-province" className="block text-xs font-semibold text-slate-700">
                  {t('Tỉnh / Thành phố xuất xứ', 'Origin province / city')}
                </label>
                <input
                  id="portal-profile-province"
                  value={form.originProvince}
                  onChange={(e) => setForm({ ...form, originProvince: e.target.value })}
                  placeholder={t('VD: Ha Noi', 'e.g. Ha Noi')}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </>
          )}
        </div>

        {isSeller && (
          <p className="text-xs text-slate-500">
            {t(
              'Cập nhật tên xưởng hoặc tỉnh xuất xứ sẽ tự động đồng bộ sang toàn bộ sản phẩm của xưởng.',
              'Updating your workshop name or origin province automatically syncs across your product listings.'
            )}
          </p>
        )}

        <div className="flex justify-end border-t border-slate-100 pt-3">
          <button type="submit" disabled={saving} className="portal-primary !py-2">
            <Save size={15} aria-hidden="true" />
            {saving ? t('Đang lưu…', 'Saving…') : t('Lưu thay đổi', 'Save changes')}
          </button>
        </div>
      </form>

      {/* Seller Storefront Branding & MOQ Policy */}
      {isSeller && (
        <form onSubmit={handleSaveBranding} className="card-glass space-y-4 p-5 sm:p-6 text-xs">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <Store size={17} className="text-[var(--portal-accent)]" aria-hidden="true" />
            {t('Nhận diện gian hàng & Chính sách số lượng đặt tối thiểu', 'Storefront Branding & Minimum Order Policy')}
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="ws-banner" className="block font-semibold text-slate-700">
                {t('Ảnh bìa gian hàng (Banner)', 'Storefront Banner')}
              </label>
              <div className="flex gap-2">
                <input
                  id="ws-banner"
                  value={branding.workshopBanner}
                  onChange={(e) => setBranding({ ...branding, workshopBanner: e.target.value })}
                  placeholder={t('URL ảnh hoặc tải file lên…', 'Image URL or upload…')}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50">
                  <Camera size={14} /> {uploadingField === 'banner' ? t('Đang tải…', 'Uploading…') : t('Tải lên', 'Upload')}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => { handleUploadBrandImage('banner', e.target.files); e.target.value = ''; }}
                  />
                </label>
              </div>
              {branding.workshopBanner && (
                <img src={branding.workshopBanner} alt="" className="h-20 w-full rounded-lg border border-slate-200 object-cover" />
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="ws-logo" className="block font-semibold text-slate-700">
                {t('Logo xưởng', 'Workshop Logo')}
              </label>
              <div className="flex gap-2">
                <input
                  id="ws-logo"
                  value={branding.workshopLogo}
                  onChange={(e) => setBranding({ ...branding, workshopLogo: e.target.value })}
                  placeholder={t('URL logo hoặc tải file lên…', 'Logo URL or upload…')}
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                />
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold hover:bg-slate-50">
                  <Camera size={14} /> {uploadingField === 'logo' ? t('Đang tải…', 'Uploading…') : t('Tải lên', 'Upload')}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => { handleUploadBrandImage('logo', e.target.files); e.target.value = ''; }}
                  />
                </label>
              </div>
              {branding.workshopLogo && (
                <img src={branding.workshopLogo} alt="" className="h-20 w-20 rounded-lg border border-slate-200 object-cover bg-white" />
              )}
            </div>

            <div className="space-y-1">
              <label htmlFor="bio-vi" className="block font-semibold text-slate-700">
                {t('Giới thiệu xưởng (Tiếng Việt)', 'Workshop Bio (Vietnamese)')}
              </label>
              <textarea
                id="bio-vi"
                rows={3}
                value={branding.bioVi}
                onChange={(e) => setBranding({ ...branding, bioVi: e.target.value })}
                placeholder={t('Mô tả lịch sử làng nghề, chất liệu và tiêu chuẩn xuất khẩu…', 'Describe craft heritage, materials, and export standards (VI)…')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="bio-en" className="block font-semibold text-slate-700">
                {t('Giới thiệu xưởng (Tiếng Anh)', 'Workshop Bio (English)')}
              </label>
              <textarea
                id="bio-en"
                rows={3}
                value={branding.bioEn}
                onChange={(e) => setBranding({ ...branding, bioEn: e.target.value })}
                placeholder={t('Mô tả lịch sử làng nghề, chất liệu và tiêu chuẩn xuất khẩu bằng tiếng Anh…', 'Describe your craft heritage, materials, and export standards…')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="moq-vi" className="block font-semibold text-slate-700">
                {t('Chính sách số lượng đặt tối thiểu (Tiếng Việt)', 'Minimum Order Policy (Vietnamese)')}
              </label>
              <input
                id="moq-vi"
                value={branding.moqVi}
                onChange={(e) => setBranding({ ...branding, moqVi: e.target.value })}
                placeholder={t('VD: Nhận đơn sỉ từ 5 sp, khắc logo riêng từ 20 sp, giao hàng 7–10 ngày.', 'e.g., MOQ 5 pcs wholesale, custom branding from 20 pcs (VI).')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="moq-en" className="block font-semibold text-slate-700">
                {t('Chính sách số lượng đặt tối thiểu (Tiếng Anh)', 'Minimum Order Policy (English)')}
              </label>
              <input
                id="moq-en"
                value={branding.moqEn}
                onChange={(e) => setBranding({ ...branding, moqEn: e.target.value })}
                placeholder={t('VD: MOQ 5 pcs wholesale, custom branding from 20 pcs, 7–10 days lead time.', 'e.g., MOQ 5 pcs wholesale, custom branding from 20 pcs, 7–10 days lead time.')}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-100 pt-3">
            <button type="submit" disabled={brandingSaving} className="portal-primary !py-2">
              <Save size={15} aria-hidden="true" />
              {brandingSaving ? t('Đang lưu…', 'Saving…') : t('Lưu nhận diện xưởng', 'Save Branding')}
            </button>
          </div>
        </form>
      )}

      {/* Password Change */}
      <form onSubmit={handleChangePassword} className="card-glass space-y-4 p-5 sm:p-6 text-sm">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
            <KeyRound size={17} className="text-[var(--portal-accent)]" aria-hidden="true" />
            {t('Đổi mật khẩu', 'Change password')}
          </h2>
          <button
            type="button"
            onClick={() => setShowPwd((v) => !v)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
          >
            {showPwd ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
            {showPwd ? t('Ẩn mật khẩu', 'Hide passwords') : t('Hiện mật khẩu', 'Show passwords')}
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <label htmlFor="portal-pwd-current" className="block text-xs font-semibold text-slate-700">
              {t('Mật khẩu hiện tại', 'Current password')}
            </label>
            <input
              id="portal-pwd-current"
              type={showPwd ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="portal-pwd-new" className="block text-xs font-semibold text-slate-700">
              {t('Mật khẩu mới (≥ 6 ký tự)', 'New password (min 6 chars)')}
            </label>
            <input
              id="portal-pwd-new"
              type={showPwd ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete="new-password"
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="portal-pwd-confirm" className="block text-xs font-semibold text-slate-700">
              {t('Nhập lại mật khẩu mới', 'Confirm new password')}
            </label>
            <input
              id="portal-pwd-confirm"
              type={showPwd ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete="new-password"
              value={pwdForm.confirmPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="flex justify-end border-t border-slate-100 pt-3">
          <button type="submit" disabled={pwdSaving} className="portal-primary !py-2">
            <KeyRound size={15} aria-hidden="true" />
            {pwdSaving ? t('Đang cập nhật…', 'Updating…') : t('Cập nhật mật khẩu', 'Update password')}
          </button>
        </div>
      </form>
    </div>
  );
}
