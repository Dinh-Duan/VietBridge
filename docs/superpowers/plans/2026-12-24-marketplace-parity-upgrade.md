# Marketplace Parity Upgrade Plan — VietBridge Export

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring VietBridge Export to full functional parity with Etsy, Faire/Alibaba, Shopee, and Amazon Global across discovery, retention, micro-B2B wholesale, post-purchase trust, and seller/operator workflows.

**Architecture:** Modular MERN extensions keeping all existing API contracts and E2E tests intact. Four new Mongoose models (`ProductQuestion`, `WholesaleInquiry`, `ReturnRequest`, `Notification`), four new route modules (`workshops`, `inquiries`, `returns`, `notifications`), and focused React pages/panels wired into `App.jsx` and `portals.js`.

**Tech Stack:** Node.js ESM, Express 4, Mongoose 8, MongoDB, Socket.IO, React 18, Vite 6, Tailwind CSS 3, ECharts 5, Lucide React.

**Spec:** [docs/benchmark/MARKETPLACE-BENCHMARK.md](../../benchmark/MARKETPLACE-BENCHMARK.md)

## Global Constraints
- Windows PowerShell 5.1: use `;` (never `&&`/`||`), check `$LASTEXITCODE`, always call `npm.cmd`.
- Follow ECC `coding-standards` & `security-review` (RBAC, ownership checks, sanitized public tracking).
- Preserve all 38 existing E2E checks and expand `scripts/verify_e2e.mjs` for every new endpoint.
- Record fresh verification outputs in `docs/ecc/VERIFICATION-REPORT.md`.

---

## Phase 0 — Benchmark & Plan Docs
- [x] Write `docs/benchmark/MARKETPLACE-BENCHMARK.md`
- [x] Write `docs/superpowers/plans/2026-12-24-marketplace-parity-upgrade.md`

## Phase 1 — Backend Models, Services, Routes & Seed Data
- [x] Extend `backend/src/models/User.js` (`wishlist`, `savedAddresses`, `workshopBio`).
- [x] Create `ProductQuestion.js`, `WholesaleInquiry.js`, `ReturnRequest.js`, `Notification.js`.
- [x] Create `backend/src/services/notificationService.js`.
- [x] Update `backend/src/routes/products.js` (`/suggest`, enhanced filters & `facets.provinces`, Q&A routes before `/:slugOrId`).
- [x] Update `backend/src/routes/auth.js` (`savedAddresses`, `GET/POST/DELETE /api/auth/wishlist`).
- [x] Update `backend/src/routes/orders.js` (`POST /api/orders/track` PII-safe + buyer notifications on create/status update).
- [x] Update `backend/src/routes/marketing.js` (`POST /api/marketing/newsletter`).
- [x] Create `workshops.js`, `inquiries.js`, `returns.js`, `notifications.js` and mount in `backend/src/index.js`.
- [x] Update `backend/src/seed/seedData.js` (monotonic session funnel + seeded Q&A, RFQs, returns, notifications).

## Phase 2 — Frontend Storefront Discovery, Wishlist, Compare & Workshops
- [x] Fix redundant refresh retry on `/api/auth/me` in `frontend/src/utils/api.js`.
- [x] Extend `StorefrontContext.jsx` (Wishlist sync, Compare max 4, Recently Viewed max 8).
- [x] Create `NotificationBell.jsx` and upgrade `Navbar.jsx` (live autocomplete, wishlist badge, new nav links).
- [x] Upgrade `ProductCard.jsx` (rating, workshop link, heart, compare) & `CatalogPage.jsx` (price range, province facet, min rating, in-stock, rating sort).
- [x] Create `WishlistPage.jsx`, `ComparePage.jsx`, `WorkshopsPage.jsx`, `WorkshopDetailPage.jsx`.
- [x] Add Recently Viewed strip to `HomePage.jsx` & `ProductDetailPage.jsx`.

## Phase 3 — Q&A, RFQ, Returns, Tracking, Voucher Wallet, Address Book & Portals
- [x] Create `ProductQA.jsx` & add RFQ modal + Wishlist/Compare + workshop link to `ProductDetailPage.jsx`.
- [x] Upgrade `OrdersPage.jsx` (Buy Again, Return/Refund request + status display, RFQ quotes tab w/ Accept/Decline).
- [x] Upgrade `ProfilePage.jsx` (Saved Address Book CRUD) & `CheckoutPage.jsx` (1-click saved address selector).
- [x] Create `TrackOrderPage.jsx`, `VouchersPage.jsx`, `ProtectionPage.jsx`, enhance `Footer.jsx` (Newsletter + links).
- [x] Create `SellerInquiriesPanel.jsx` (`/seller/inquiries`) and `OperatorReturnsPanel.jsx` (`/operator/returns`).
- [x] Update `frontend/src/layouts/portals.js` and `frontend/src/App.jsx` with all new routes.

## Phase 4 — ECC 6-Phase Verification
- [x] Expand `scripts/verify_e2e.mjs` to verify all new flows + monotonic funnel (56/56 passed).
- [x] Phase 1 Build: `npm.cmd run build` (exit 0).
- [x] Phase 2 Syntax: `node --check` on all backend JS + E2E (0 failures).
- [x] Phase 3 Security Scan: `SECRET_HITS=0`.
- [x] Phase 4 E2E Suite: restart dev server so new seeds load, run `node scripts/verify_e2e.mjs` (56/56 passed).
- [x] Phase 5 Browser Visual Verification across storefront, catalog filters, workshops, Q&A/RFQ, vouchers, track, compare, protection, and admin funnel.
- [x] Phase 6 Diff Review & update `docs/ecc/VERIFICATION-REPORT.md`.
