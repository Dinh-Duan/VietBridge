import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Send } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import { BrandLogo } from '../../../components/BrandLogo.jsx';

export default function Footer() {
  const { lang, t, country, countries, showToast } = useStorefront();
  const vi = lang === 'vi';
  const prefix = `/${lang}`;
  const marketCount = countries?.length || 0;
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const subscribe = async (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/marketing/newsletter', {
        method: 'POST',
        body: { email: email.trim(), country, language: lang }
      });
      setEmail('');
      showToast(res.message);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer className="mt-14 bg-[#203b2e] text-[#e0e9df]">
      <div className="shop-container grid gap-8 py-10 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Link to={prefix} className="inline-flex items-center" aria-label="VietBridge Export">
            <BrandLogo size={42} theme="dark" stacked />
          </Link>
          <p className="mt-3 max-w-xs text-xs leading-relaxed text-[#c9d9c7]">
            {vi
              ? `Hàng thủ công và đặc sản từ các làng nghề Việt Nam, xuất khẩu trực tiếp tới ${marketCount > 0 ? `${marketCount} thị trường` : 'các thị trường'} quốc tế.`
              : `Vietnamese crafts and specialties, shipped directly from verified workshops to ${marketCount > 0 ? `${marketCount} global markets` : 'global markets'}.`}
          </p>
        </div>

        <div className="grid content-start gap-2 text-sm">
          <h2 className="mb-1 font-bold text-white">{vi ? 'Mua sắm' : 'Shop'}</h2>
          <Link to={`${prefix}/catalog`} className="hover:underline">{t.nav.catalog}</Link>
          <Link to={`${prefix}/workshops`} className="hover:underline">{vi ? 'Xưởng & Làng nghề' : 'Workshops'}</Link>
          <Link to={`${prefix}/vouchers`} className="hover:underline">{vi ? 'Kho ưu đãi' : 'Voucher wallet'}</Link>
          <Link to={`${prefix}/compare`} className="hover:underline">{vi ? 'So sánh sản phẩm' : 'Compare'}</Link>
          <Link to={`${prefix}/wishlist`} className="hover:underline">{vi ? 'Sản phẩm yêu thích' : 'Wishlist'}</Link>
        </div>

        <div className="grid content-start gap-2 text-sm">
          <h2 className="mb-1 font-bold text-white">{vi ? 'Hỗ trợ & Tin cậy' : 'Trust & Support'}</h2>
          <Link to={`${prefix}/track`} className="hover:underline">{vi ? 'Tra cứu vận đơn' : 'Track order'}</Link>
          <Link to={`${prefix}/orders`} className="hover:underline">{t.nav.orders}</Link>
          <Link to={`${prefix}/verify`} className="hover:underline">{t.nav.verify}</Link>
          <Link to={`${prefix}/protection`} className="hover:underline">{vi ? 'Bảo vệ người mua & FAQ' : 'Buyer protection & FAQ'}</Link>
          <div className="mt-2 pt-2 border-t border-white/15 grid gap-1.5 text-xs text-[#c9d9c7]">
            <Link to="/seller/login?mode=register" className="font-semibold text-white hover:underline">
              {vi ? 'Đăng ký mở xưởng (Người bán)' : 'Register a Seller workshop'}
            </Link>
            <Link to="/operator/login?mode=register" className="font-semibold text-white hover:underline">
              {vi ? 'Đăng ký tài khoản vận hành' : 'Apply as Operations staff'}
            </Link>
          </div>
        </div>

        <div className="space-y-3">
          <h2 className="font-bold text-white text-sm">{vi ? 'Nhận ưu đãi theo múi giờ' : 'Timezone-aware offers'}</h2>
          <p className="text-xs text-[#c9d9c7]">
            {vi ? 'Đăng ký để nhận mã freeship & bộ sưu tập mới vào 09:30 giờ địa phương của bạn.' : 'Get regional shipping deals delivered at 09:30 your local time.'}
          </p>
          <form onSubmit={subscribe} className="flex gap-1.5">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="shop-composite-input min-w-0 flex-1 rounded-lg bg-white/10 border border-white/20 px-3 py-2 text-xs text-white placeholder:text-white/60 outline-none transition focus:border-white focus:ring-2 focus:ring-white/30"
            />
            <button type="submit" disabled={submitting} aria-label={vi ? 'Đăng ký' : 'Subscribe'} className="rounded-lg bg-[#e7ecdf] px-3 py-2 text-[#1d3026] font-bold hover:bg-white">
              <Send size={15} />
            </button>
          </form>
        </div>
      </div>
    </footer>
  );
}
