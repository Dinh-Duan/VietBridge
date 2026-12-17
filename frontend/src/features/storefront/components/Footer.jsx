import React from 'react';
import { Link } from 'react-router-dom';
import { useStorefront } from '../StorefrontContext.jsx';

export default function Footer() {
  const { lang, t } = useStorefront();
  const vi = lang === 'vi';
  const prefix = `/${lang}`;

  return (
    <footer className="mt-14 bg-[#203b2e] text-[#e0e9df]">
      <div className="shop-container grid gap-8 py-10 sm:grid-cols-3">
        <div>
          <Link to={prefix} className="font-serif text-2xl font-bold text-white">VietBridge Export</Link>
          <p className="mt-3 max-w-xs text-sm leading-relaxed">
            {vi ? 'Hàng thủ công và đặc sản từ các xưởng Việt Nam, giao đến các thị trường quốc tế.' : 'Vietnamese crafts and specialties, shipped internationally from local workshops.'}
          </p>
        </div>
        <div className="grid content-start gap-2 text-sm">
          <h2 className="mb-1 font-bold text-white">{vi ? 'Mua sắm' : 'Shop'}</h2>
          <Link to={`${prefix}/catalog`} className="hover:underline">{t.nav.catalog}</Link>
          <Link to={`${prefix}/cart`} className="hover:underline">{t.nav.cart}</Link>
        </div>
        <div className="grid content-start gap-2 text-sm">
          <h2 className="mb-1 font-bold text-white">{vi ? 'Đơn hàng và chứng từ' : 'Orders and documents'}</h2>
          <Link to={`${prefix}/orders`} className="hover:underline">{t.nav.orders}</Link>
          <Link to={`${prefix}/verify`} className="hover:underline">{t.nav.verify}</Link>
        </div>
      </div>
    </footer>
  );
}
