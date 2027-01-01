import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { KeyRound, Plus, Save, Store, Trash2, UserRound } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { apiRequest } from '../../../utils/api.js';

export default function ProfilePage() {
  const { user, lang, countries, fx, setCountry, setCurrency, showToast } = useStorefront();
  const navigate = useNavigate();
  const { refreshSession } = useAuth();
  const vi = lang === 'vi';
  const currencies = fx?.currencies || [{ code: 'USD' }, { code: 'EUR' }, { code: 'JPY' }, { code: 'VND' }];

  const [form, setForm] = useState({
    name: '',
    country: 'US',
    preferredCurrency: 'USD',
    preferredLang: lang,
    timezone: 'America/New_York',
    emailMarketingOptIn: true,
    shippingAddress: {
      fullName: '',
      street: '',
      city: '',
      postalCode: '',
      phone: ''
    }
  });
  const [saving, setSaving] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [newAddr, setNewAddr] = useState({ label: 'Home', fullName: '', street: '', city: '', postalCode: '', country: 'US', phone: '' });
  const [followedWorkshops, setFollowedWorkshops] = useState([]);
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwdSaving, setPwdSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    apiRequest('/api/workshops/following/mine')
      .then((d) => setFollowedWorkshops(d.workshops || []))
      .catch(() => setFollowedWorkshops([]));
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setSavedAddresses(Array.isArray(user.savedAddresses) ? user.savedAddresses : []);
    setForm({
      name: user.name || '',
      country: user.country || 'US',
      preferredCurrency: user.preferredCurrency || 'USD',
      preferredLang: user.preferredLang || lang,
      timezone: user.timezone || 'America/New_York',
      emailMarketingOptIn: user.emailMarketingOptIn !== false,
      shippingAddress: {
        fullName: user.shippingAddress?.fullName || user.name || '',
        street: user.shippingAddress?.street || '',
        city: user.shippingAddress?.city || '',
        postalCode: user.shippingAddress?.postalCode || '',
        phone: user.shippingAddress?.phone || ''
      }
    });
  }, [user, lang]);

  if (!user) {
    return (
      <div className="shop-container py-14 text-center space-y-5">
        <h1 className="shop-title text-4xl">{vi ? 'Hồ sơ cá nhân' : 'Your profile'}</h1>
        <Link to={`/${lang}/auth`} state={{ from: `/${lang}/profile` }} className="shop-button">
          {vi ? 'Đăng nhập để quản lý hồ sơ' : 'Sign in to manage your profile'}
        </Link>
      </div>
    );
  }

  const updateAddress = (field, value) => {
    setForm((prev) => ({
      ...prev,
      shippingAddress: { ...prev.shippingAddress, [field]: value }
    }));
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
          ...form,
          shippingAddress: { ...form.shippingAddress, country: form.country }
        }
      });
      await refreshSession();
      setCountry(form.country, false);
      setCurrency(form.preferredCurrency);
      showToast(vi ? 'Đã cập nhật hồ sơ thành công.' : 'Profile updated successfully.');
      if (form.preferredLang && form.preferredLang !== lang) {
        navigate(`/${form.preferredLang}/profile`, { replace: true });
      }
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const persistAddresses = async (nextList) => {
    try {
      await apiRequest('/api/auth/profile', {
        method: 'PATCH',
        body: { savedAddresses: nextList }
      });
      setSavedAddresses(nextList);
      await refreshSession();
      showToast(vi ? 'Đã cập nhật sổ địa chỉ.' : 'Address book updated.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const addAddress = async (e) => {
    e.preventDefault();
    const cleaned = {
      label: String(newAddr.label || 'Home').trim() || 'Home',
      fullName: String(newAddr.fullName || '').trim(),
      phone: String(newAddr.phone || '').trim(),
      street: String(newAddr.street || '').trim(),
      city: String(newAddr.city || '').trim(),
      postalCode: String(newAddr.postalCode || '').trim(),
      country: newAddr.country || form.country
    };
    if (!cleaned.fullName || !cleaned.phone || !cleaned.street || !cleaned.city || !cleaned.postalCode) {
      showToast(vi ? 'Vui lòng điền đầy đủ thông tin địa chỉ nhận hàng.' : 'Please complete all required address fields.', 'error');
      return;
    }
    const next = [...savedAddresses, { ...cleaned, isDefault: savedAddresses.length === 0 }];
    await persistAddresses(next);
    setNewAddr({ label: 'Office', fullName: user.name || '', street: '', city: '', postalCode: '', country: form.country, phone: '' });
  };

  const removeAddress = async (idx) => {
    const filtered = savedAddresses.filter((_, i) => i !== idx);
    if (filtered.length > 0 && !filtered.some((a) => a.isDefault)) {
      filtered[0] = { ...filtered[0], isDefault: true };
    }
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

  return (
    <div className="shop-container py-8 sm:py-12 max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 place-items-center rounded-xl bg-[#e7ecdf] text-brand-800">
          <UserRound size={22} />
        </span>
        <div>
          <h1 className="shop-title text-3xl sm:text-4xl">{vi ? 'Hồ sơ người mua' : 'Buyer profile'}</h1>
          <p className="text-sm text-slate-600">{user.email}</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="shop-panel p-6 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="profile-name" className="mb-1 block text-sm font-semibold">{vi ? 'Họ và tên' : 'Full name'}</label>
            <input id="profile-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="shop-field" />
          </div>
          <div>
            <label htmlFor="profile-country" className="mb-1 block text-sm font-semibold">{vi ? 'Quốc gia mặc định' : 'Default destination'}</label>
            <select id="profile-country" value={form.country} onChange={(e) => handleCountryChange(e.target.value)} className="shop-field">
              {countries.length === 0 && <option value={form.country}>{form.country}</option>}
              {countries.map((c) => (
                <option key={c.code} value={c.code}>{c.code} — {c.name[lang]}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="profile-currency" className="mb-1 block text-sm font-semibold">{vi ? 'Tiền tệ ưu tiên' : 'Preferred currency'}</label>
            <select id="profile-currency" value={form.preferredCurrency} onChange={(e) => setForm({ ...form, preferredCurrency: e.target.value })} className="shop-field">
              {currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="profile-lang" className="mb-1 block text-sm font-semibold">{vi ? 'Ngôn ngữ ưu tiên' : 'Preferred language'}</label>
            <select id="profile-lang" value={form.preferredLang} onChange={(e) => setForm({ ...form, preferredLang: e.target.value })} className="shop-field">
              <option value="vi">Tiếng Việt (VI)</option>
              <option value="en">English (EN)</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="profile-tz" className="mb-1 block text-sm font-semibold">{vi ? 'Múi giờ nhận email' : 'Email timezone (IANA)'}</label>
            <input id="profile-tz" value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} className="shop-field font-mono" />
          </div>
        </div>

        <div className="border-t border-[#e3e4d9] pt-5 space-y-4">
          <h2 className="text-base font-bold">{vi ? 'Địa chỉ giao hàng mặc định' : 'Default shipping address'}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="addr-name" className="mb-1 block text-sm font-semibold">{vi ? 'Người nhận' : 'Recipient name'}</label>
              <input id="addr-name" value={form.shippingAddress.fullName} onChange={(e) => updateAddress('fullName', e.target.value)} className="shop-field" />
            </div>
            <div>
              <label htmlFor="addr-phone" className="mb-1 block text-sm font-semibold">{vi ? 'Số điện thoại' : 'Phone number'}</label>
              <input id="addr-phone" value={form.shippingAddress.phone} onChange={(e) => updateAddress('phone', e.target.value)} className="shop-field" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="addr-street" className="mb-1 block text-sm font-semibold">{vi ? 'Địa chỉ đường phố' : 'Street address'}</label>
              <input id="addr-street" value={form.shippingAddress.street} onChange={(e) => updateAddress('street', e.target.value)} className="shop-field" />
            </div>
            <div>
              <label htmlFor="addr-city" className="mb-1 block text-sm font-semibold">{vi ? 'Thành phố / Tỉnh' : 'City'}</label>
              <input id="addr-city" value={form.shippingAddress.city} onChange={(e) => updateAddress('city', e.target.value)} className="shop-field" />
            </div>
            <div>
              <label htmlFor="addr-postal" className="mb-1 block text-sm font-semibold">{vi ? 'Mã bưu chính' : 'Postal code'}</label>
              <input id="addr-postal" value={form.shippingAddress.postalCode} onChange={(e) => updateAddress('postalCode', e.target.value)} className="shop-field" />
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={form.emailMarketingOptIn}
            onChange={(e) => setForm({ ...form, emailMarketingOptIn: e.target.checked })}
            className="h-4 w-4 accent-[#234c38]"
          />
          {vi
            ? 'Nhận ưu đãi và nhắc giỏ hàng theo múi giờ địa phương của tôi'
            : 'Receive personalized offers & cart reminders in my local timezone'}
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e3e4d9] pt-4">
          <Link to={`/${lang}/orders`} className="text-sm font-bold text-brand-800 hover:underline">
            {vi ? 'Xem đơn hàng của tôi →' : 'View my orders →'}
          </Link>
          <button type="submit" disabled={saving} className="shop-button">
            <Save size={16} />
            {saving ? (vi ? 'Đang lưu…' : 'Saving…') : (vi ? 'Lưu thay đổi' : 'Save changes')}
          </button>
        </div>
      </form>

      {/* Multi-Address Book */}
      <section className="shop-panel p-6 space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">{vi ? 'Sổ địa chỉ nhận hàng' : 'Saved address book'}</h2>
        {savedAddresses.length === 0 ? (
          <p className="text-xs text-slate-500">{vi ? 'Chưa có địa chỉ nào được lưu.' : 'No saved addresses yet.'}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {savedAddresses.map((addr, idx) => (
              <div key={addr._id || idx} className={`rounded-xl border p-3.5 text-xs space-y-1 ${addr.isDefault ? 'border-brand-700 bg-[#f4f7f1]' : 'border-[#e3e4d9]'}`}>
                <div className="flex items-center justify-between">
                  <strong className="text-slate-900">{addr.label || 'Address'} {addr.isDefault && <span className="ml-1 rounded bg-[#234332] px-1.5 py-0.5 text-[10px] text-white">{vi ? 'Mặc định' : 'Default'}</span>}</strong>
                  <button type="button" onClick={() => removeAddress(idx)} className="text-rose-600 hover:underline inline-flex items-center gap-0.5"><Trash2 size={12} /> {vi ? 'Xóa' : 'Remove'}</button>
                </div>
                <div className="font-semibold">{addr.fullName} · {addr.phone}</div>
                <div className="text-slate-600">{addr.street}, {addr.city}, {addr.postalCode}, {addr.country}</div>
                {!addr.isDefault && (
                  <button type="button" onClick={() => setDefaultAddress(idx)} className="pt-1 font-bold text-brand-800 hover:underline">
                    {vi ? 'Đặt làm mặc định' : 'Set as default'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        <form onSubmit={addAddress} className="grid gap-2 sm:grid-cols-3 pt-3 border-t border-[#e3e4d9] text-xs">
          <input value={newAddr.label} onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })} placeholder={vi ? 'Nhãn (Nhà / Kho)' : 'Label (Home / Store)'} className="shop-field !min-h-9" />
          <input required value={newAddr.fullName} onChange={(e) => setNewAddr({ ...newAddr, fullName: e.target.value })} placeholder={vi ? 'Người nhận' : 'Full name'} className="shop-field !min-h-9" />
          <input required value={newAddr.phone} onChange={(e) => setNewAddr({ ...newAddr, phone: e.target.value })} placeholder={vi ? 'Điện thoại' : 'Phone'} className="shop-field !min-h-9" />
          <input required value={newAddr.street} onChange={(e) => setNewAddr({ ...newAddr, street: e.target.value })} placeholder={vi ? 'Địa chỉ đường phố' : 'Street address'} className="sm:col-span-2 shop-field !min-h-9" />
          <input required value={newAddr.city} onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })} placeholder={vi ? 'Thành phố' : 'City'} className="shop-field !min-h-9" />
          <input required value={newAddr.postalCode} onChange={(e) => setNewAddr({ ...newAddr, postalCode: e.target.value })} placeholder={vi ? 'Mã bưu chính' : 'Postal code'} className="shop-field !min-h-9" />
          <select value={newAddr.country} onChange={(e) => setNewAddr({ ...newAddr, country: e.target.value })} className="shop-field !min-h-9">
            {countries.map((c) => <option key={c.code} value={c.code}>{c.code} — {c.name[lang]}</option>)}
          </select>
          <button type="submit" className="shop-button !min-h-9 text-xs"><Plus size={14} /> {vi ? 'Thêm địa chỉ' : 'Add address'}</button>
        </form>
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
          <p className="text-xs text-slate-500">
            {vi ? 'Bạn chưa theo dõi xưởng nào. Theo dõi làng nghề yêu thích để cập nhật sản phẩm mới.' : 'You are not following any workshops yet.'}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {followedWorkshops.map((w) => (
              <div key={w._id} className="rounded-xl border border-[#e3e4d9] p-3.5 text-xs flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <Link to={`/${lang}/workshops/${w._id}`} className="font-bold text-sm text-slate-900 hover:text-brand-800 hover:underline block truncate">
                    {w.sellerName}
                  </Link>
                  <div className="text-slate-500">{w.originProvince} · {w.productCount} {vi ? 'sản phẩm' : 'items'} · {w.followerCount} {vi ? 'người theo dõi' : 'followers'}</div>
                  <div className="flex gap-3 pt-1">
                    <Link to={`/${lang}/messages?sellerId=${w._id}`} className="font-bold text-brand-800 hover:underline">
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
        <div className="flex items-center gap-2">
          <KeyRound size={18} className="text-brand-800" />
          <h2 className="text-lg font-semibold text-slate-900">{vi ? 'Đổi mật khẩu tài khoản' : 'Change password'}</h2>
        </div>
        <form onSubmit={handleChangePassword} className="grid gap-3 sm:grid-cols-3 text-sm">
          <div>
            <label htmlFor="pwd-current" className="mb-1 block text-xs font-semibold text-slate-700">{vi ? 'Mật khẩu hiện tại' : 'Current password'}</label>
            <input
              id="pwd-current"
              type="password"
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
              type="password"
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
              type="password"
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
