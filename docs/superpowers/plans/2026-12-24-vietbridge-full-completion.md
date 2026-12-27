# VietBridge Export Full Completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close every FE↔BE parity gap, fix P0 security/asset/typography bugs, implement missing Topic F5 features (Reviews, Affiliate + Click-Fraud, Email Scheduler, Refresh Token Rotation), upgrade BI KPIs & charts, and verify end-to-end under ECC 6-phase verification.

**Architecture:** Preserve VietBridge Export's existing JS ESM MERN + Socket.IO + ECharts layout, adding modular models (`Review`, `AffiliatePartner`, `AffiliateClick`, `RefreshToken`), services (`emailScheduler`), routes (`affiliates`), and focused React components (`ProfilePage`, `ProductReviews`, `VoucherManagerPanel`, `AffiliateManagerPanel`, `BiExtraCharts`). Keep all changes backward-compatible and strictly validated server-side.

**Tech Stack:** Node.js ESM, Express 4, Mongoose 8, MongoDB (`mongodb-memory-server` for dev), Socket.IO 4, React 18, Vite 6, Tailwind CSS 3, ECharts 5, PDFKit, Lucide React.

**Spec:** [docs/bmad/01-PRD.md](../../bmad/01-PRD.md), [docs/bmad/02-ARCHITECTURE.md](../../bmad/02-ARCHITECTURE.md), [docs/bmad/03-EPICS-AND-STORIES.md](../../bmad/03-EPICS-AND-STORIES.md)

## Global Constraints
- Shell is Windows PowerShell 5.1: use `;` (never `&&`/`||`), check `$LASTEXITCODE`, always call `npm.cmd`.
- Follow ECC `coding-standards` (descriptive names, immutability, explicit error handling) and `security-review` (no hardcoded secrets, strict input validation, server-side RBAC, audit logging).
- Follow Superpowers `verification-before-completion` Iron Law: never check off a verification item without fresh command output recorded in `docs/ecc/VERIFICATION-REPORT.md`.

## Review Focus
1. Unsigned or tampered checkout requests must never create an order or deduct inventory.
2. Duplicate checkout retries with the same `idempotencyKey` must return the original order without deducting stock twice.
3. Partial stock failure during checkout (item 2 out of stock after item 1 deducted) must roll back item 1's stock cleanly.
4. Refresh token replay after rotation, logout, or admin account deactivation must return HTTP `401`.
5. Affiliate click burst (`>= 5` clicks from same IP hash in 10 minutes) must flag `isSuspicious: true` and avoid inflating valid clicks or commissions.

---

## Phase 0 — BMAD + Superpowers + ECC Documentation
- [x] Write `docs/bmad/01-PRD.md`
- [x] Write `docs/bmad/02-ARCHITECTURE.md`
- [x] Write `docs/bmad/03-EPICS-AND-STORIES.md`
- [x] Write `docs/superpowers/plans/2026-12-24-vietbridge-full-completion.md`
- [x] Initialize `docs/ecc/VERIFICATION-REPORT.md`

## Phase 1 — P0 Fixes (Security, Cancel, Assets, Typography)
- [x] Extend `backend/src/models/Order.js` with `idempotencyKey`, `affiliateCode`, `affiliateCommissionUSD`, `cancelledAt` and unique partial index (`partialFilterExpression: { idempotencyKey: { $type: 'string' } }`).
- [x] Harden `backend/src/routes/orders.js` (`POST /checkout` mandatory HMAC + idempotency + atomic stock decrement with rollback + affiliate attribution; `PATCH /:id/status` enum validation + timeline elapsed hours + cancel safety; `POST /:id/cancel` block delivered/cancelled + restore stock/voucher).
- [x] Replace 404 Unsplash URLs in `backend/src/seed/seedData.js`.
- [x] Fix title check & load `Newsreader` font in `frontend/index.html`.
- [x] Update `.shop-title` in `frontend/src/features/storefront/storefront.css` for crisp Vietnamese diacritics.
- [x] Fix hero image, `alt` text, `onError` fallback, and remove `fetchPriority` warning in `frontend/src/features/storefront/pages/HomePage.jsx`.

## Phase 2 — Close FE ↔ BE Parity Gaps
- [x] Expose `refreshSession` in `frontend/src/features/auth/AuthContext.jsx`. (Already exposed!)
- [x] Add `frontend/src/features/storefront/pages/ProfilePage.jsx`, register `/:locale/profile` in `App.jsx`, add link in `Navbar.jsx`.
- [x] Add Buyer Cancel Order UI with reason & confirmation in `OrdersPage.jsx`.
- [x] Add Free-Shipping Progress Bar in `CartPage.jsx` and `CheckoutPage.jsx`.
- [x] Add clickable regional voucher chips and `idempotencyKey` (+ `affiliateCode`) in `CheckoutPage.jsx`.
- [x] Add Seller Edit Product modal & Archive/Delete button in `SellerPortalPage.jsx` with unified Vietnamese labels.
- [x] Add Operator search bar, country filter, detailed status/timeline modal, and dedicated Cancel button calling `/cancel` in `OperatorPortalPage.jsx`.
- [x] Add Admin `GET /api/pricing/vouchers/all` and `PATCH /api/pricing/vouchers/:id` in `backend/src/routes/pricing.js`.
- [x] Create `frontend/src/features/admin/VoucherManagerPanel.jsx` and integrate into `AdminDashboardPage.jsx`.

## Phase 3 — Missing Full-Stack Features
- [x] Create `backend/src/models/Review.js`, add `GET/POST /api/products/:slugOrId/reviews`, update `Product.rating`/`reviewCount` (SSR JSON-LD `aggregateRating` confirmed).
- [x] Create `frontend/src/features/storefront/components/ProductReviews.jsx` and integrate into `ProductDetailPage.jsx`.
- [x] Create `backend/src/models/AffiliatePartner.js`, `AffiliateClick.js`, `backend/src/routes/affiliates.js`, mount at `/api/affiliates` in `backend/src/index.js`.
- [x] Seed sample reviews, 4 affiliate partners, and historical affiliate clicks (including suspicious ones) in `backend/src/seed/seedData.js`.
- [x] Capture `?ref=CODE` in `StorefrontContext.jsx`, call `/api/affiliates/track`, persist `vb_affiliate_ref`, pass to checkout.
- [x] Create `frontend/src/features/admin/AffiliateManagerPanel.jsx` and integrate into `AdminDashboardPage.jsx`.
- [x] Create `backend/src/services/emailScheduler.js` and start/stop in `backend/src/index.js`.
- [x] Create `backend/src/models/RefreshToken.js`, add rotation/revocation in `backend/src/middleware/auth.js` & `backend/src/routes/auth.js`, add single silent refresh retry in `frontend/src/utils/api.js`.

## Phase 4 — Defensible KPIs & 6-Cluster BI Dashboard
- [x] Upgrade `backend/src/routes/analytics.js`: session-based `abandonmentByCountry` (`sampleSize`), timeline-derived actual vs SLA `customsByCountry`/`customsByCarrier`, `currencyMix`, `conversionFunnel`, `emailHeatmap`, `securityMonitor.affiliateFraudAttempts`.
- [x] Track `begin_checkout` and `cart_abandoned` in `CheckoutPage.jsx`.
- [x] Create `frontend/src/features/admin/BiExtraCharts.jsx` (Currency Revenue Mix, Export Conversion Funnel, Timezone Email Open-Rate Heatmap).
- [x] Integrate `BiExtraCharts`, `VoucherManagerPanel`, `AffiliateManagerPanel`, sample sizes, and actual vs SLA metrics in `AdminDashboardPage.jsx`.

## Phase 5 — Verification Loop (ECC 6-Phase)
- [x] Expand `scripts/verify_e2e.mjs` with full assertions for all new/hardened flows (38/38 passed).
- [x] Run Phase 1 Build: `npm.cmd run build` (exit 0).
- [x] Run Phase 2 Syntax: `node --check` on all backend JS files + `scripts/verify_e2e.mjs` (0 errors).
- [x] Run Phase 3 Security Scan: grep for secrets + verify `.gitignore` (0 hits).
- [x] Run Phase 4 E2E Suite: start `npm.cmd run dev`, run `node scripts/verify_e2e.mjs` (38/38 passed).
- [x] Run Phase 5 Browser Verification on storefront, product reviews, cart, and admin BI/marketing panels.
- [x] Run Phase 6 Diff Review (`git status -sb`, `git diff --stat`) and finalize `docs/ecc/VERIFICATION-REPORT.md`.
