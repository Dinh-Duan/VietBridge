import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff, KeyRound, MapPin, Pencil, Plus, Save, Store, Trash2, X } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useDialog } from '../../../context/DialogContext.jsx';
import { apiRequest } from '../../../utils/api.js';

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function ProfilePage() {
  const { user, lang, countries, fx, setCountry, setCurrency, showToast } = useStorefront();
  const { refreshSession } = useAuth();
  const { confirm } = useDialog();
  const vi = lang === 'vi';
  const locale = vi ? 'vi-VN' : 'en-US';
  const currencies = fx?.currencies || [{ code: 'USD' }, { code: 'EUR' }, { code: 'JPY' }, { code: 'VND' }];

  const [form, setForm] = useState({
    name: '',
    country: 'US',
    preferredCurrency: 'USD',
    timezone: 'America/New_York',
    emailMarketingOptIn: true
  });
  const [saving, setSaving] = useState(false);

  const [savedAddresses, setSavedAddresses] = useState([]);
  const [addrFormOpen, setAddrFormOpen] = useState(false);
  const [editingIdx, setEditingIdx] = useState(null);
  const [addrDraft, setAddrDraft] = useState({
    label: '',
    fullName: '',
    street: '',
    city: '',
    postalCode: '',
    country: 'US',
    phone: ''
  });

  const [followedWorkshops, setFollowedWorkshops] = useState([]);
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [showPwd, setShowPwd] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    apiRequest('/api/workshops/following/mine')
      .then((d) => setFollowedWorkshops(d.workshops || []))
      .catch(() => setFollowedWorkshops([]));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    const fromBook = Array.isArray(user.savedAddresses) ? user.savedAddresses : [];
    const fallbackAddr =
      fromBook.length === 0 && user.shippingAddress?.street && user.shippingAddress?.city
        ? [{
            label: vi ? 'Nhà riêng' : 'Home',
            fullName: user.shippingAddress.fullName || user.name || '',
            street: user.shippingAddress.street,
            city: user.shippingAddress.city,
            postalCode: user.shippingAddress.postalCode || '',
            country: user.shippingAddress.country || user.country || 'US',
            phone: user.shippingAddress.phone || '',
            isDefault: true
          }]
        : [];
    const resolved = fromBook.length > 0 ? fromBook : fallbackAddr;
    setSavedAddresses(resolved);
    if (resolved.length === 0) {
      setAddrDraft((prev) => ({
        ...prev,
        label: prev.label || (vi ? 'Nhà riêng' : 'Home'),
        fullName: prev.fullName || user.name || '',
        country: user.country || prev.country || 'US'
      }));
    }
    setForm({
      name: user.name || '',
      country: user.country || 'US',
      preferredCurrency: user.preferredCurrency || 'USD',
      timezone: user.timezone || 'America/New_York',
      emailMarketingOptIn: user.emailMarketingOptIn !== false
    });
  }, [user, vi]);

  if (!user) {
    return (
      <div className="shop-container shop-page space-y-4 text-center">
        <h1 className="shop-page-title">{vi ? 'Hồ sơ cá nhân' : 'Your profile'}</h1>
        <Link to={`/${lang}/auth`} state={{ from: `/${lang}/profile` }} className="shop-button">
          {vi ? 'Đăng nhập để quản lý hồ sơ' : 'Sign in to manage your profile'}
        </Link>
      </div>
    );
  }

  const getCountryLabel = (code) => {
    const matched = countries.find((c) => c.code === code);
    return matched ? `${matched.name?.[lang] || matched.name?.en || code} (${code})` : code;
  };

  const handleCountryChange = (nextCode) => {
    const matched = countries.find((c) => c.code === nextCode);
    setForm((prev) => ({
      ...prev,
      country: nextCode,
      timezone: matched?.timezone || prev.timezone,
      preferredCurrency: matched?.currency || prev.preferredCurrency
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: {
          name: form.name.trim(),
          country: form.country,
          preferredCurrency: form.preferredCurrency,
          timezone: form.timezone,
          emailMarketingOptIn: form.emailMarketingOptIn
        }
      });
      await refreshSession();
      setCountry(form.country, false);
      setCurrency(form.preferredCurrency);
      showToast(vi ? 'Đã cập nhật hồ sơ thành công.' : 'Profile updated successfully.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const openNewAddressForm = () => {
    setEditingIdx(null);
    setAddrDraft({
      label: savedAddresses.length === 0 ? (vi ? 'Nhà riêng' : 'Home') : '',
      fullName: user.name || '',
      phone: '',
      street: '',
      city: '',
      postalCode: '',
      country: form.country || 'US'
    });
    setAddrFormOpen(true);
  };

  const openEditAddressForm = (idx) => {
    const target = savedAddresses[idx];
    if (!target) return;
    setEditingIdx(idx);
    setAddrDraft({
      label: target.label || '',
      fullName: target.fullName || '',
      phone: target.phone || '',
      street: target.street || '',
      city: target.city || '',
      postalCode: target.postalCode || '',
      country: target.country || form.country || 'US'
    });
    setAddrFormOpen(true);
  };

  const closeAddressForm = () => {
    setAddrFormOpen(false);
    setEditingIdx(null);
  };

  const persistAddresses = async (nextList) => {
    try {
      const def = nextList.find((a) => a.isDefault) || nextList[0] || null;
      const shippingAddress = def
        ? {
            fullName: def.fullName || user.name || '',
            street: def.street || '',
            city: def.city || '',
            postalCode: def.postalCode || '',
            country: def.country || form.country || 'US',
            phone: def.phone || ''
          }
        : { fullName: '', street: '', city: '', postalCode: '', country: form.country || 'US', phone: '' };
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: { savedAddresses: nextList, shippingAddress }
      });
      setSavedAddresses(nextList);
      await refreshSession();
      showToast(vi ? 'Đã cập nhật sổ địa chỉ.' : 'Address book updated.');
      return true;
    } catch (err) {
      showToast(err.message, 'error');
      return false;
    }
  };

  const saveAddress = async (e) => {
    e.preventDefault();
    const cleaned = {
      label: String(addrDraft.label || '').trim() || (vi ? 'Địa chỉ nhận hàng' : 'Address'),
      fullName: String(addrDraft.fullName || '').trim(),
      phone: String(addrDraft.phone || '').trim(),
      street: String(addrDraft.street || '').trim(),
      city: String(addrDraft.city || '').trim(),
      postalCode: String(addrDraft.postalCode || '').trim(),
      country: addrDraft.country || form.country
    };
    if (!cleaned.fullName || !cleaned.phone || !cleaned.street || !cleaned.city || !cleaned.postalCode) {
      showToast(vi ? 'Vui lòng điền đầy đủ thông tin địa chỉ nhận hàng.' : 'Please complete all required address fields.', 'error');
      return;
    }
    let next;
    if (editingIdx !== null && savedAddresses[editingIdx]) {
      next = savedAddresses.map((a, i) => (i === editingIdx ? { ...a, ...cleaned } : a));
    } else {
      next = [...savedAddresses, { ...cleaned, isDefault: savedAddresses.length === 0 }];
    }
    const ok = await persistAddresses(next);
    if (ok) closeAddressForm();
  };

  const removeAddress = async (idx) => {
    const target = savedAddresses[idx];
    const ok = await confirm({
      tone: 'danger',
      title: vi ? 'Xóa địa chỉ nhận hàng?' : 'Remove saved address?',
      message: target
        ? `${target.label || ''} — ${target.street}, ${target.city}`.replace(/^\s*—\s*/, '')
        : '',
      confirmLabel: vi ? 'Xóa địa chỉ' : 'Remove',
      cancelLabel: vi ? 'Hủy' : 'Cancel'
    });
    if (!ok) return;
    const filtered = savedAddresses.filter((_, i) => i !== idx);
    if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
      filtered[0] = { ...filtered[0], isDefault: true };
    }
    if (editingIdx === idx) closeAddressForm();
    await persistAddresses(filtered);
  };

  const setDefaultAddress = async (idx) => {
    const next = savedAddresses.map((a, i) => ({ ...a, isDefault: i === idx }));
    await persistAddresses(next);
  };

  const unfollowWorkshop = async (sellerId) => {
    try {
      await apiRequest(`/api/workshops/${sellerId}/follow`, { method: 'DELETE' });
      setFollowedWorkshops((prev) => prev.filter((w) => String(w._id) !== String(sellerId)));
      await refreshSession();
      showToast(vi ? 'Đã bỏ theo dõi xưởng.' : 'Unfollowed workshop.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwdForm.newPassword.length < 6) {
      showToast(vi ? 'Mật khẩu mới cần ít nhất 6 ký tự.' : 'New password must be at least 6 characters.', 'error');
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      showToast(vi ? 'Xác nhận mật khẩu mới chưa khớp.' : 'New password confirmation does not match.', 'error');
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
      showToast(vi ? 'Đã đổi mật khẩu thành công.' : 'Password changed successfully.');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setPwdSaving(false);
    }
  };

  const joinedLabel = user.createdAt
    ? new Date(user.createdAt).toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' })
    : '';

  return (
    <div className="shop-container shop-page max-w-3xl space-y-4 sm:space-y-5">
      {/* Header card */}
      <div className="shop-panel p-6 flex flex-wrap items-center gap-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#234332] text-lg font-bold text-white">
          {getInitials(user.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="shop-title text-2xl sm:text-3xl truncate">{user.name}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-sm text-slate-600">
            <span className="truncate">{user.email}</span>
            {joinedLabel && (
              <span className="text-xs text-slate-400">
                · {vi ? `Tham gia từ ${joinedLabel}` : `Member since ${joinedLabel}`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Account info */}
      <form onSubmit={handleSubmit} className="shop-panel p-6 space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{vi ? 'Thông tin tài khoản' : 'Account details'}</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {vi
              ? 'Quốc gia và tiền tệ mặc định được áp dụng khi bạn đăng nhập trên mọi thiết bị.'
              : 'Your default destination and currency are saved to your account across devices.'}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-name" className="mb-1 block text-sm font-semibold">{vi ? 'Họ và tên' : 'Full name'}</label>
            <input id="profile-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="shop-field" />
          </div>
          <div>
            <label htmlFor="profile-email" className="mb-1 block text-sm font-semibold">{vi ? 'Email đăng nhập' : 'Login email'}</label>
            <input id="profile-email" disabled value={user.email || ''} className="shop-field !bg-slate-100 text-slate-500 cursor-not-allowed" />
          </div>
          <div>
            <label htmlFor="profile-country" className="mb-1 block text-sm font-semibold">{vi ? 'Quốc gia nhận hàng mặc định' : 'Default destination'}</label>
            <select id="profile-country" value={form.country} onChange={(e) => handleCountryChange(e.target.value)} className="shop-field">
              {countries.length === 0 && <option value={form.country}>{form.country}</option>}
              {countries.map((c) => (
                <option key={c.code} value={c.code}>{c.name[lang]} ({c.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="profile-currency" className="mb-1 block text-sm font-semibold">{vi ? 'Tiền tệ mặc định' : 'Default currency'}</label>
            <select id="profile-currency" value={form.preferredCurrency} onChange={(e) => setForm({ ...form, preferredCurrency: e.target.value })} className="shop-field">
              {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={form.emailMarketingOptIn}
            onChange={(e) => setForm({ ...form, emailMarketingOptIn: e.target.checked })}
            className="h-4 w-4 accent-[#234c38]"
          />
          {vi
            ? 'Nhận tin ưu đãi và cập nhật sản phẩm mới qua email'
            : 'Receive special offers and new arrival updates by email'}
        </label>

        <div className="flex justify-end border-t border-[#e3e4d9] pt-4">
          <button type="submit" disabled={saving} className="shop-button">
            <Save size={16} />
            {saving ? (vi ? 'Đang lưu…' : 'Saving…') : (vi ? 'Lưu thay đổi' : 'Save changes')}
          </button>
        </div>
      </form>

      {/* Multi-Address Book */}
      <section className="shop-panel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MapPin size={18} className="text-brand-800" />
            <h2 className="text-lg font-semibold text-slate-900">{vi ? 'Sổ địa chỉ nhận hàng' : 'Saved address book'}</h2>
          </div>
          {!addrFormOpen && savedAddresses.length > 0 && (
            <button type="button" onClick={openNewAddressForm} className="shop-button-outline !min-h-9 !px-3.5 text-xs">
              <Plus size={14} />
              {vi ? 'Thêm địa chỉ' : 'Add address'}
            </button>
          )}
        </div>

        {savedAddresses.length === 0 ? (
          <p className="text-sm text-slate-500">
            {vi
              ? 'Chưa có địa chỉ nào được lưu. Thêm địa chỉ để thanh toán nhanh hơn.'
              : 'No saved addresses yet. Add one for faster checkout.'}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {savedAddresses.map((addr, idx) => (
              <div
                key={addr._id || idx}
                className={`rounded-xl border p-4 text-xs space-y-1.5 ${addr.isDefault ? 'border-brand-700 bg-[#f4f7f1]' : 'border-[#e3e4d9] bg-white'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-slate-900 truncate">
                    {addr.label || (vi ? 'Địa chỉ' : 'Address')}
                    {addr.isDefault && (
                      <span className="ml-1.5 rounded bg-[#234332] px-1.5 py-0.5 text-[10px] font-semibold text-white align-middle">
                        {vi ? 'Mặc định' : 'Default'}
                      </span>
                    )}
                  </strong>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditAddressForm(idx)}
                      className="text-slate-600 hover:text-brand-800 inline-flex items-center gap-0.5"
                    >
                      <Pencil size={12} /> {vi ? 'Sửa' : 'Edit'}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeAddress(idx)}
                      className="text-rose-600 hover:underline inline-flex items-center gap-0.5"
                    >
                      <Trash2 size={12} /> {vi ? 'Xóa' : 'Remove'}
                    </button>
                  </div>
                </div>
                <div className="font-semibold text-slate-800">{addr.fullName} · {addr.phone}</div>
                <div className="text-slate-600 leading-relaxed">
                  {addr.street}, {addr.city}, {addr.postalCode}, {getCountryLabel(addr.country)}
                </div>
                {!addr.isDefault && (
                  <button type="button" onClick={() => setDefaultAddress(idx)} className="pt-1 font-semibold text-brand-800 hover:underline">
                    {vi ? 'Đặt làm mặc định' : 'Set as default'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {(addrFormOpen || savedAddresses.length === 0) && (
          <form onSubmit={saveAddress} className="rounded-xl border border-[#e3e4d9] bg-[#fafaf6] p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <strong className="text-sm text-slate-900">
                {editingIdx !== null
                  ? (vi ? 'Chỉnh sửa địa chỉ' : 'Edit address')
                  : (vi ? 'Thêm địa chỉ nhận hàng mới' : 'Add new shipping address')}
              </strong>
              {savedAddresses.length > 0 && (
                <button type="button" onClick={closeAddressForm} className="text-slate-500 hover:text-slate-800 inline-flex items-center gap-1">
                  <X size={14} /> {vi ? 'Đóng' : 'Close'}
                </button>
              )}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-3">
              <input
                value={addrDraft.label}
                onChange={(e) => setAddrDraft({ ...addrDraft, label: e.target.value })}
                placeholder={vi ? 'Nhãn (Nhà riêng / Văn phòng)' : 'Label (Home / Office)'}
                className="shop-field !min-h-9 !bg-white"
              />
              <input
                required
                value={addrDraft.fullName}
                onChange={(e) => setAddrDraft({ ...addrDraft, fullName: e.target.value })}
                placeholder={vi ? 'Họ tên người nhận' : 'Recipient full name'}
                className="shop-field !min-h-9 !bg-white"
              />
              <input
                required
                value={addrDraft.phone}
                onChange={(e) => setAddrDraft({ ...addrDraft, phone: e.target.value })}
                placeholder={vi ? 'Số điện thoại' : 'Phone number'}
                className="shop-field !min-h-9 !bg-white"
              />
              <input
                required
                value={addrDraft.street}
                onChange={(e) => setAddrDraft({ ...addrDraft, street: e.target.value })}
                placeholder={vi ? 'Số nhà, tên đường' : 'Street address'}
                className="sm:col-span-2 shop-field !min-h-9 !bg-white"
              />
              <input
                required
                value={addrDraft.city}
                onChange={(e) => setAddrDraft({ ...addrDraft, city: e.target.value })}
                placeholder={vi ? 'Thành phố' : 'City'}
                className="shop-field !min-h-9 !bg-white"
              />
              <input
                required
                value={addrDraft.postalCode}
                onChange={(e) => setAddrDraft({ ...addrDraft, postalCode: e.target.value })}
                placeholder={vi ? 'Mã bưu chính (ZIP/Postal)' : 'Postal / ZIP code'}
                className="shop-field !min-h-9 !bg-white"
              />
              <select
                value={addrDraft.country}
                onChange={(e) => setAddrDraft({ ...addrDraft, country: e.target.value })}
                className="shop-field !min-h-9 !bg-white"
              >
                {countries.map((c) => <option key={c.code} value={c.code}>{c.name[lang]} ({c.code})</option>)}
              </select>
              <button type="submit" className="shop-button !min-h-9 text-xs">
                {editingIdx !== null ? <Save size={14} /> : <Plus size={14} />}
                {editingIdx !== null
                  ? (vi ? 'Lưu địa chỉ' : 'Save address')
                  : (vi ? 'Thêm địa chỉ' : 'Add address')}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Followed Workshops */}
      <section className="shop-panel p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Store size={18} className="text-brand-800" />
            <h2 className="text-lg font-semibold text-slate-900">
              {vi ? `Xưởng & làng nghề đang theo dõi (${followedWorkshops.length})` : `Followed workshops (${followedWorkshops.length})`}
            </h2>
          </div>
          <Link to={`/${lang}/workshops`} className="text-xs font-bold text-brand-800 hover:underline">
            {vi ? 'Khám phá thêm →' : 'Explore workshops →'}
          </Link>
        </div>
        {followedWorkshops.length === 0 ? (
          <p className="text-sm text-slate-500">
            {vi ? 'Bạn chưa theo dõi xưởng nào. Theo dõi làng nghề yêu thích để cập nhật sản phẩm mới.' : 'You are not following any workshops yet.'}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {followedWorkshops.map((w) => (
              <div key={w._id} className="rounded-xl border border-[#e3e4d9] p-3.5 text-xs flex items-start gap-3">
                {w.workshopLogo ? (
                  <img
                    src={w.workshopLogo}
                    alt={w.sellerName}
                    className="h-10 w-10 shrink-0 rounded-lg object-cover border border-[#e3e4d9]"
                  />
                ) : (
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#e7ecdf] text-xs font-bold text-brand-800">
                    {getInitials(w.sellerName)}
                  </span>
                )}
                <div className="space-y-1 min-w-0 flex-1">
                  <Link to={`/${lang}/workshops/${w._id}`} className="font-bold text-sm text-slate-900 hover:text-brand-800 hover:underline block truncate">
                    {w.sellerName}
                  </Link>
                  <div className="text-slate-500">
                    {w.originProvince} · {w.productCount} {vi ? 'sản phẩm' : 'items'} · {w.followerCount} {vi ? 'theo dõi' : 'followers'}
                  </div>
                  <div className="flex gap-3 pt-1">
                    <Link to={`/${lang}/messages?sellerId=${w._id}`} className="font-semibold text-brand-800 hover:underline">
                      {vi ? 'Nhắn tin' : 'Message'}
                    </Link>
                    <button type="button" onClick={() => unfollowWorkshop(w._id)} className="text-rose-600 hover:underline">
                      {vi ? 'Bỏ theo dõi' : 'Unfollow'}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Change Password */}
      <section className="shop-panel p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound size={18} className="text-brand-800" />
            <h2 className="text-lg font-semibold text-slate-900">{vi ? 'Đổi mật khẩu' : 'Change password'}</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowPwd((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
          >
            {showPwd ? <EyeOff size={14} /> : <Eye size={14} />}
            {showPwd ? (vi ? 'Ẩn mật khẩu' : 'Hide') : (vi ? 'Hiện mật khẩu' : 'Show')}
          </button>
        </div>
        <form onSubmit={handleChangePassword} className="grid gap-3 sm:grid-cols-3 text-sm">
          <div>
            <label htmlFor="pwd-current" className="mb-1 block text-xs font-semibold text-slate-700">{vi ? 'Mật khẩu hiện tại' : 'Current password'}</label>
            <input
              id="pwd-current"
              type={showPwd ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={pwdForm.currentPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
              className="shop-field"
            />
          </div>
          <div>
            <label htmlFor="pwd-new" className="mb-1 block text-xs font-semibold text-slate-700">{vi ? 'Mật khẩu mới (≥ 6 ký tự)' : 'New password (min 6 chars)'}</label>
            <input
              id="pwd-new"
              type={showPwd ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete="new-password"
              value={pwdForm.newPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
              className="shop-field"
            />
          </div>
          <div>
            <label htmlFor="pwd-confirm" className="mb-1 block text-xs font-semibold text-slate-700">{vi ? 'Nhập lại mật khẩu mới' : 'Confirm new password'}</label>
            <input
              id="pwd-confirm"
              type={showPwd ? 'text' : 'password'}
              required
              minLength={6}
              autoComplete="new-password"
              value={pwdForm.confirmPassword}
              onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
              className="shop-field"
            />
          </div>
          <div className="sm:col-span-3 flex justify-end pt-1">
            <button type="submit" disabled={pwdSaving} className="shop-button">
              <KeyRound size={15} />
              {pwdSaving ? (vi ? 'Đang cập nhật…' : 'Updating…') : (vi ? 'Cập nhật mật khẩu' : 'Update password')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
