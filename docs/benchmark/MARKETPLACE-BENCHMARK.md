# Marketplace Benchmark Analysis — VietBridge Export vs Global Leaders

> **Date:** 2026-12-24  
> **Benchmarked Platforms:** **Etsy** (artisan cross-border D2C), **Faire / Alibaba** (micro-B2B wholesale), **Shopee** (mobile-first discovery & retention), **Amazon Global** (trust, Q&A, logistics & returns)  
> **Methodology:** Competitive feature matrix + BMAD gap closure + ECC verification

---

## 1. Feature Parity Matrix (22 Core Marketplace Capabilities)

| # | Capability | Etsy | Faire / Alibaba | Shopee | Amazon Global | VietBridge (Before) | VietBridge (Target — After This Pass) |
| :-: | :--- | :-: | :-: | :-: | :-: | :-: | :--- |
| 1 | Bilingual Storefront & Multi-Currency FX | ✅ | ✅ | Regional | ✅ | ✅ | ✅ VI/EN + 11 currencies + live FX cache |
| 2 | Live Landed Cost (DIM Weight, HS Duty, De Minimis, DDP/DAP) | Partial | Partial | ❌ | ✅ | ✅ | ✅ Already ahead of Etsy/Shopee |
| 3 | Digital Customs Invoice / Packing List PDF + RSA-2048 QR | ❌ | Partial | ❌ | ✅ | ✅ | ✅ Core Topic F5 differentiator |
| 4 | **Live Search Autocomplete (`GET /suggest`)** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ Debounced dropdown w/ thumbnail & price |
| 5 | **Advanced Faceted Catalog Filters** (Price, Province, Rating, In-Stock, Rating Sort) | ✅ | ✅ | ✅ | ✅ | Partial | ✅ Full facets + `originProvince` + `minRating` + `inStock` + `rating_desc` |
| 6 | **Wishlist / Favorites (Server-Synced + Guest)** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ `User.wishlist` + `/wishlist` page + card heart toggle |
| 7 | **Side-by-Side Product Compare (up to 4 items)** | ❌ | ✅ | Partial | ✅ | ❌ | ✅ `/compare` table (price, tiers, weight, DIM, HS, rating) |
| 8 | **Recently Viewed Products Strip** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ `localStorage` strip on Home & Product Detail |
| 9 | **Verified Workshop / Seller Storefronts** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ `/workshops` directory + `/workshops/:sellerId` branded shop |
| 10 | **Micro-B2B Request for Quote (RFQ)** | ❌ | ✅ | ❌ | Business | ❌ | ✅ `WholesaleInquiry` + Buyer/Seller negotiation flow |
| 11 | **Product Q&A (Buyer Ask, Seller Answer)** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ `ProductQuestion` + inline answer + notifications |
| 12 | Verified Buyer Reviews + JSON-LD `AggregateRating` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ Already implemented |
| 13 | **Multi-Address Book (`savedAddresses`)** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ CRUD in `/profile` + 1-click picker in `/checkout` |
| 14 | **Voucher Wallet / Promo Hub** | Partial | ✅ | ✅ | Coupons | ❌ | ✅ `/vouchers` page + 1-click save to checkout |
| 15 | **One-Click "Buy Again" (Reorder)** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ Button on `/orders` adds order items back to cart |
| 16 | **Public Guest Order Tracking (No Login Required)** | ✅ | ✅ | Partial | ✅ | ❌ | ✅ `/track` (`orderNumber` + email/postal check) + `RouteMap` |
| 17 | **Return / Refund & Dispute Resolution** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ `ReturnRequest` + Buyer submit + Operator Approve/Reject/Refund |
| 18 | **In-App Notification Center (Bell)** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ `Notification` model + `NotificationBell` dropdown |
| 19 | **Newsletter Opt-In (Footer)** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ Footer form → `POST /api/marketing/newsletter` |
| 20 | **Buyer Protection & Customs FAQ Page** | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ `/protection` (DDP/DAP, refund SLA, RSA authenticity) |
| 21 | **Free-Shipping Progress Bar & Weight Bracket Optimizer** | Partial | ✅ | ✅ | Prime | ✅ | ✅ Both active on Cart & Checkout |
| 22 | **Affiliate / KOL Referral + Anti-Click-Fraud + BI Dashboard** | Offsite | ✅ | ✅ | ✅ | ✅ | ✅ Enhanced with strictly monotonic seeded funnel |

---

## 2. Backend & Frontend Implementation Map

| Feature Group | Backend Models & Routes | Frontend Pages & Components |
| :--- | :--- | :--- |
| Discovery & Search | `GET /api/products/suggest`, enhanced `GET /api/products` (`facets.provinces`, `originProvince`, `minRating`, `rating_desc`) | `Navbar.jsx` (autocomplete), `CatalogPage.jsx` (filters), `ProductCard.jsx` (stars, heart, compare, workshop link) |
| Wishlist / Compare / Recent | `User.wishlist`, `GET/POST/DELETE /api/auth/wishlist` | `StorefrontContext.jsx`, `WishlistPage.jsx`, `ComparePage.jsx`, Home & Detail recently-viewed strip |
| Workshop Storefronts | `User.workshopBio`, `GET /api/workshops`, `GET /api/workshops/:sellerId` | `WorkshopsPage.jsx`, `WorkshopDetailPage.jsx` |
| Product Q&A | `ProductQuestion.js`, `GET/POST /api/products/:slugOrId/questions`, `PATCH /api/products/questions/:id/answer` | `ProductQA.jsx` inside `ProductDetailPage.jsx` |
| Micro-B2B RFQ | `WholesaleInquiry.js`, `/api/inquiries` (`POST`, `/mine`, `/seller`, `/:id/quote`, `/:id/respond`) | RFQ modal on `ProductDetailPage.jsx`, RFQ section in `OrdersPage.jsx`, `SellerInquiriesPanel.jsx` (`/seller/inquiries`) |
| Returns & Refunds | `ReturnRequest.js`, `/api/returns` (`POST`, `/mine`, `/`, `/:id`) | Return modal & badge in `OrdersPage.jsx`, `OperatorReturnsPanel.jsx` (`/operator/returns`) |
| Multi-Address Book | `User.savedAddresses`, `PATCH /api/auth/profile` | Address book CRUD in `ProfilePage.jsx`, 1-click picker in `CheckoutPage.jsx` |
| Guest Tracking & Trust | `POST /api/orders/track`, `POST /api/marketing/newsletter` | `TrackOrderPage.jsx`, `VouchersPage.jsx`, `ProtectionPage.jsx`, enhanced `Footer.jsx` |
| In-App Notifications | `Notification.js`, `notificationService.js`, `/api/notifications` | `NotificationBell.jsx` in `Navbar.jsx` |
| Funnel Data Integrity | `seedData.js` monotonic session funnel builder | Admin BI Dashboard `BiExtraCharts.jsx` |

---

## 3. Notes on Real-World Parity Boundaries
- **Payment Gateways & Payouts:** VietBridge simulates Stripe/VietQR with strict HMAC-SHA256 verification and authoritative server recalculation. Live card clearing, Wise/Payoneer seller payouts, and automated carrier label purchasing are out-of-scope for local academic deployment and remain clearly documented as sandboxed integrations.
- **Buyer/Seller Chat:** Structured **Product Q&A** + **Wholesale RFQ Negotiation** + **In-App Notifications** deliver full asynchronous messaging without requiring a separate chat cluster.
