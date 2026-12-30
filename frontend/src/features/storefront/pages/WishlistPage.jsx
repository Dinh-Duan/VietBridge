import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart } from 'lucide-react';
import { useStorefront } from '../StorefrontContext.jsx';
import { apiRequest } from '../../../utils/api.js';
import ProductCard from '../components/ProductCard.jsx';

export default function WishlistPage() {
  const { user, wishlistIds, lang } = useStorefront();
  const vi = lang === 'vi';
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    if (user) {
      apiRequest('/api/auth/wishlist')
        .then((d) => { if (active) setProducts(d.products || []); })
        .catch(() => { if (active) setProducts([]); })
        .finally(() => { if (active) setLoading(false); });
    } else if (wishlistIds.length > 0) {
      apiRequest('/api/products?limit=100')
        .then((d) => {
          if (!active) return;
          setProducts((d.products || []).filter((p) => wishlistIds.includes(String(p._id))));
        })
        .catch(() => { if (active) setProducts([]); })
        .finally(() => { if (active) setLoading(false); });
    } else {
      setProducts([]);
      setLoading(false);
    }
    return () => { active = false; };
  }, [user, wishlistIds]);

  return (
    <div className="shop-container py-8 sm:py-12 space-y-6">
      <div className="flex items-center gap-3">
        <Heart className="text-rose-600 fill-rose-100" size={28} />
        <div>
          <h1 className="shop-title text-3xl sm:text-4xl">{vi ? 'Sản phẩm yêu thích' : 'Saved wishlist'}</h1>
          <p className="text-sm text-slate-600">{products.length} {vi ? 'sản phẩm đã lưu' : 'saved items'}</p>
        </div>
      </div>

      {!user ? (
        <div className="shop-panel p-12 text-center space-y-4">
          <Heart className="mx-auto text-rose-400" size={40} />
          <p className="font-bold text-slate-900">
            {vi ? 'Vui lòng đăng nhập để xem và lưu sản phẩm yêu thích.' : 'Please sign in to view and save wishlist items.'}
          </p>
          <p className="mx-auto max-w-md text-sm text-slate-600">
            {vi
              ? 'Danh sách yêu thích được đồng bộ trực tiếp vào tài khoản khách hàng của bạn.'
              : 'Your saved wishlist is synced directly to your buyer account.'}
          </p>
          <Link to={`/${lang}/auth`} state={{ from: `/${lang}/wishlist` }} className="shop-button">
            {vi ? 'Đăng nhập / Tạo tài khoản' : 'Sign in / Register'}
          </Link>
        </div>
      ) : loading ? (
        <p className="shop-panel p-6 text-sm text-slate-500">{vi ? 'Đang tải…' : 'Loading…'}</p>
      ) : products.length === 0 ? (
        <div className="shop-panel p-12 text-center space-y-4">
          <Heart className="mx-auto text-slate-300" size={40} />
          <p className="text-sm text-slate-600">{vi ? 'Bạn chưa lưu sản phẩm yêu thích nào.' : 'You have not saved any products yet.'}</p>
          <Link to={`/${lang}/catalog`} className="shop-button">{vi ? 'Khám phá sản phẩm' : 'Browse catalog'}</Link>
        </div>
      ) : (
        <div className="shop-product-grid">
          {products.map((p) => <ProductCard key={p._id} product={p} />)}
        </div>
      )}
    </div>
  );
}
