import React, { lazy, Suspense, useEffect } from 'react';
import { Link, BrowserRouter, Navigate, Outlet, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { StorefrontProvider, useStorefront } from './features/storefront/StorefrontContext.jsx';
import { AuthProvider, useAuth } from './features/auth/AuthContext.jsx';
import { NoticeProvider } from './context/NoticeContext.jsx';
import { DialogProvider } from './context/DialogContext.jsx';
import { PortalLangProvider, usePortalLang } from './context/PortalLangContext.jsx';
import Navbar from './features/storefront/components/Navbar.jsx';
import Footer from './features/storefront/components/Footer.jsx';
import PortalLayout from './layouts/PortalLayout.jsx';
import RequirePortal from './features/auth/RequirePortal.jsx';
import SessionLoading from './components/SessionLoading.jsx';
import { portals, roleHome } from './layouts/portals.js';
import { translations } from './i18n/translations.js';

import HomePage from './features/storefront/pages/HomePage.jsx';
import './features/storefront/storefront.css';

const CatalogPage = lazy(() => import('./features/storefront/pages/CatalogPage.jsx'));
const ProductDetailPage = lazy(() => import('./features/storefront/pages/ProductDetailPage.jsx'));
const CheckoutPage = lazy(() => import('./features/storefront/pages/CheckoutPage.jsx'));
const CartPage = lazy(() => import('./features/storefront/pages/CartPage.jsx'));
const OrdersPage = lazy(() => import('./features/storefront/pages/OrdersPage.jsx'));
const ProfilePage = lazy(() => import('./features/storefront/pages/ProfilePage.jsx'));
const WishlistPage = lazy(() => import('./features/storefront/pages/WishlistPage.jsx'));
const ComparePage = lazy(() => import('./features/storefront/pages/ComparePage.jsx'));
const WorkshopsPage = lazy(() => import('./features/storefront/pages/WorkshopsPage.jsx'));
const WorkshopDetailPage = lazy(() => import('./features/storefront/pages/WorkshopDetailPage.jsx'));
const TrackOrderPage = lazy(() => import('./features/storefront/pages/TrackOrderPage.jsx'));
const VouchersPage = lazy(() => import('./features/storefront/pages/VouchersPage.jsx'));
const ProtectionPage = lazy(() => import('./features/storefront/pages/ProtectionPage.jsx'));
const MessagesPage = lazy(() => import('./features/storefront/pages/MessagesPage.jsx'));
const CampaignLandingPage = lazy(() => import('./features/storefront/pages/CampaignLandingPage.jsx'));
const PartnerRegisterPage = lazy(() => import('./features/storefront/pages/PartnerRegisterPage.jsx'));
const DocumentVerification = lazy(() => import('./features/documents/VerifyDocumentPage.jsx'));
const AuthPage = lazy(() => import('./features/auth/AuthPage.jsx'));
const PortalProfilePage = lazy(() => import('./features/auth/PortalProfilePage.jsx'));

const SellerPortalPage = lazy(() => import('./features/seller/SellerPortalPage.jsx'));
const SellerInquiriesPanel = lazy(() => import('./features/seller/SellerInquiriesPanel.jsx'));
const SellerMessagesPanel = lazy(() => import('./features/seller/SellerMessagesPanel.jsx'));
const SellerReviewsPanel = lazy(() => import('./features/seller/SellerReviewsPanel.jsx'));
const SellerReturnsPanel = lazy(() => import('./features/seller/SellerReturnsPanel.jsx'));
const SellerFinancePanel = lazy(() => import('./features/seller/SellerFinancePanel.jsx'));
const OperatorPortalPage = lazy(() => import('./features/ops/OperatorPortalPage.jsx'));
const OperatorReturnsPanel = lazy(() => import('./features/ops/OperatorReturnsPanel.jsx'));
const AdminDashboardPage = lazy(() => import('./features/admin/AdminDashboardPage.jsx'));
const AdminOperationsPanel = lazy(() => import('./features/admin/AdminOperationsPanel.jsx'));

function StorefrontLayout({ locale }) {
  const { setLang } = useStorefront();
  const { pathname, hash } = useLocation();
  useEffect(() => setLang(locale), [locale, setLang]);
  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return (
    <div className="vb-shop flex min-h-screen flex-col">
      <a href="#shop-content" className="sr-only focus:not-sr-only">{locale === 'vi' ? 'Đến nội dung chính' : 'Skip to content'}</a>
      <Navbar />
      <main id="shop-content" className="flex-1">
        <Suspense fallback={<p role="status" className="p-8 text-center">{translations[locale].common.loading}</p>}>
          <Outlet />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}

function StorefrontGate() {
  const { locale } = useParams();
  const { pathname } = useLocation();
  const { user, authLoading, sessionError, refreshSession } = useAuth();
  if (!['en', 'vi'].includes(locale)) return <Navigate to="/en" replace />;
  if (authLoading) return <SessionLoading lang={locale} />;
  if (!user && sessionError) return <SessionLoading lang={locale} onRetry={refreshSession} />;
  const isSellerPreview =
    user?.role === 'seller' &&
    /^\/(vi|en)\/(workshops\/[^/]+|products\/[^/]+)\/?$/.test(pathname);
  if (user && user.role !== 'customer' && !isSellerPreview) {
    return <Navigate to={roleHome(user.role)} replace />;
  }
  return (
    <StorefrontProvider key={user?.id || 'guest'}>
      {isSellerPreview && (
        <div className="bg-amber-900 px-4 py-1.5 text-center text-xs font-semibold text-amber-50">
          {locale === 'vi' ? 'Chế độ xem trước cửa hàng dành cho xưởng · ' : 'Workshop storefront preview mode · '}
          <Link to="/seller" className="underline hover:text-white">
            {locale === 'vi' ? 'Quay lại Kênh người bán' : 'Back to Seller Portal'}
          </Link>
        </div>
      )}
      <StorefrontLayout locale={locale} />
    </StorefrontProvider>
  );
}

function BuyerAuth() {
  const { lang, countries } = useStorefront();
  return <AuthPage lang={lang} countries={countries} />;
}

function VerifyPage({ prefix = '/verify', standalone = false }) {
  const { locale } = useParams();
  const portalLang = usePortalLang();
  const lang = locale ? (locale === 'vi' ? 'vi' : 'en') : (prefix.startsWith('/operator') ? portalLang.lang : 'en');
  const page = <DocumentVerification lang={lang} t={translations[lang]} basePath={locale ? `/${locale}/verify` : prefix} />;
  return standalone ? <main className="min-h-screen">{page}</main> : page;
}

function IndexRedirect() {
  const { user, authLoading, sessionError, refreshSession } = useAuth();
  if (authLoading) return <SessionLoading lang="en" />;
  if (!user && sessionError) return <SessionLoading lang="en" onRetry={refreshSession} />;
  return <Navigate to={user && portals[user.role] ? roleHome(user.role) : '/en'} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <PortalLangProvider>
        <AuthProvider>
          <NoticeProvider>
          <DialogProvider>
          <Suspense fallback={<SessionLoading />}>
            <Routes>
              <Route index element={<IndexRedirect />} />
              <Route path="/:locale" element={<StorefrontGate />}>
                <Route index element={<HomePage />} />
                <Route path="catalog" element={<CatalogPage />} />
                <Route path="products/:slug" element={<ProductDetailPage />} />
                <Route path="cart" element={<CartPage />} />
                <Route path="checkout" element={<CheckoutPage />} />
                <Route path="orders" element={<OrdersPage />} />
                <Route path="profile" element={<ProfilePage />} />
                <Route path="wishlist" element={<WishlistPage />} />
                <Route path="compare" element={<ComparePage />} />
                <Route path="workshops" element={<WorkshopsPage />} />
                <Route path="workshops/:sellerId" element={<WorkshopDetailPage />} />
                <Route path="track" element={<TrackOrderPage />} />
                <Route path="vouchers" element={<VouchersPage />} />
                <Route path="protection" element={<ProtectionPage />} />
                <Route path="messages" element={<MessagesPage />} />
                <Route path="verify/:docNumber?" element={<VerifyPage />} />
                <Route path="campaigns/:slug" element={<CampaignLandingPage />} />
                <Route path="become-seller" element={<PartnerRegisterPage role="seller" />} />
                <Route path="become-operator" element={<PartnerRegisterPage role="operator" />} />
                <Route path="auth" element={<BuyerAuth />} />
              </Route>
              <Route path="/verify/:docNumber?" element={<VerifyPage standalone />} />

              <Route path="/admin">
                <Route path="login" element={<AuthPage role="admin" />} />
                <Route element={<RequirePortal role="admin" />}>
                  <Route element={<PortalLayout role="admin" />}>
                    <Route index element={<AdminDashboardPage activeTab="bi" />} />
                    <Route path="operations" element={<AdminOperationsPanel />} />
                    <Route path="marketing" element={<AdminDashboardPage activeTab="emails" />} />
                    <Route path="settings" element={<AdminDashboardPage activeTab="seo_ops" />} />
                    <Route path="profile" element={<PortalProfilePage />} />
                    <Route path="*" element={<Navigate to="/admin" replace />} />
                  </Route>
                </Route>
              </Route>
              <Route path="/seller">
                <Route path="login" element={<AuthPage role="seller" />} />
                <Route element={<RequirePortal role="seller" />}>
                  <Route element={<PortalLayout role="seller" />}>
                    <Route index element={<SellerPortalPage section="overview" />} />
                    <Route path="products" element={<SellerPortalPage section="products" />} />
                    <Route path="orders" element={<SellerPortalPage section="orders" />} />
                    <Route path="returns" element={<SellerReturnsPanel />} />
                    <Route path="inquiries" element={<SellerInquiriesPanel />} />
                    <Route path="reviews" element={<SellerReviewsPanel />} />
                    <Route path="messages" element={<SellerMessagesPanel />} />
                    <Route path="finance" element={<SellerFinancePanel />} />
                    <Route path="profile" element={<PortalProfilePage />} />
                    <Route path="*" element={<Navigate to="/seller" replace />} />
                  </Route>
                </Route>
              </Route>
              <Route path="/operator">
                <Route path="login" element={<AuthPage role="operator" />} />
                <Route element={<RequirePortal role="operator" />}>
                  <Route element={<PortalLayout role="operator" />}>
                    <Route index element={<OperatorPortalPage key="shipments" />} />
                    <Route path="customs" element={<OperatorPortalPage key="customs" customsOnly />} />
                    <Route path="returns" element={<OperatorReturnsPanel />} />
                    <Route path="verify/:docNumber?" element={<VerifyPage prefix="/operator/verify" />} />
                    <Route path="profile" element={<PortalProfilePage />} />
                    <Route path="*" element={<Navigate to="/operator" replace />} />
                  </Route>
                </Route>
              </Route>
              <Route path="*" element={<IndexRedirect />} />
            </Routes>
          </Suspense>
          </DialogProvider>
          </NoticeProvider>
        </AuthProvider>
      </PortalLangProvider>
    </BrowserRouter>
  );
}
