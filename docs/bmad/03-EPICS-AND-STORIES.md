# 03 — BMAD Epics & User Stories · VietBridge Export

> **Methodology:** BMAD Agile Backlog with `Given / When / Then` Acceptance Criteria  
> **Date:** 2026-12-24

---

## Epic 1: P0 Stability, Checkout Security, Assets & Typography
- **Story 1.1 — Strict HMAC & Idempotent Checkout**
  - *Given* an authenticated buyer calls `POST /api/orders/checkout` without `hmacSignature` or with tampered total, *When* the server evaluates integrity, *Then* it returns HTTP `400`, creates no order, deducts no stock, and records `PAYMENT_TAMPER_DETECTED`.
  - *Given* a buyer retries checkout with the same `idempotencyKey`, *When* the second request arrives, *Then* the server returns HTTP `200` with `idempotentReplay: true` and the original order without deducting stock again.
- **Story 1.2 — Stock-Restoring Cancellation**
  - *Given* a `paid`/`processing`/`packed` order is cancelled via `POST /api/orders/:id/cancel` or `PATCH /api/orders/:id/status`, *When* cancellation succeeds, *Then* product stock is restored, voucher `usedCount` is decremented, and `cancelledAt` is set.
  - *Given* an order is already `delivered` or `cancelled`, *When* cancellation is attempted, *Then* the server returns HTTP `400`.
- **Story 1.3 — Clean Media Assets & Vietnamese Serif Typography**
  - *Given* a visitor opens `/vi` or `/vi/catalog`, *When* images and headlines render, *Then* zero seed URLs return `404`, the hero panel displays a crisp photograph with fallback, `Newsreader` renders Vietnamese diacritics accurately, `index.html` title has `—` (no mojibake), and React logs zero `fetchPriority` warnings.

---

## Epic 2: Complete Frontend ↔ Backend Parity (4 Portals)
- **Story 2.1 — Buyer Profile Management (`/:locale/profile`)**
  - *Given* a signed-in buyer opens `/:locale/profile`, *When* they update name, shipping address, country, currency, language, timezone, or email opt-in and save, *Then* `PATCH /api/auth/profile` persists changes and `Navbar`/`AuthContext` reflect the updated user.
- **Story 2.2 — Buyer Order Cancellation & Free-Shipping Bar**
  - *Given* a buyer views an eligible order on `/:locale/orders`, *When* they cancel with a reason, *Then* status updates to `cancelled` and stock is restored.
  - *Given* a buyer views `/:locale/cart` or `/:locale/checkout`, *When* subtotal changes, *Then* a Free-Shipping Progress Bar displays exact progress toward the destination country's `freeShippingThresholdUSD`.
  - *Given* a buyer checks out to a market with active vouchers, *When* they click a suggested voucher chip, *Then* the promo code is applied to the quote.
- **Story 2.3 — Seller Full Product CRUD**
  - *Given* a seller opens `/seller/products`, *When* they edit any product field (name VI/EN, price, HS code, weight, dimensions, image, tier pricing, active flag) or archive/delete a product, *Then* `PUT`/`DELETE /api/products/:id` persists cleanly with UI feedback.
- **Story 2.4 — Operator Search, Country Filter, Timeline Update & Cancel**
  - *Given* an operator opens `/operator`, *When* they search by order number/buyer or filter by country, *Then* the queue updates from `GET /api/orders`.
  - *Given* an operator updates an order via the detail modal, *Then* `location`, `note`, `customsHours`, and `transitHours` are saved to the timeline; cancelling uses `POST /api/orders/:id/cancel`.
- **Story 2.5 — Admin Voucher Management**
  - *Given* an admin opens `/admin/marketing`, *When* they create, view, or toggle active status on vouchers, *Then* `POST /api/pricing/vouchers` and `PATCH /api/pricing/vouchers/:id` persist and audit the change.

---

## Epic 3: Full-Stack Topic F5 Features
- **Story 3.1 — Product Reviews & SEO `AggregateRating`**
  - *Given* a signed-in buyer submits a rating (1–5) and comment on `/:locale/products/:slug`, *When* saved, *Then* `verifiedPurchase` is computed server-side, `Product.rating`/`reviewCount` recalculate, and SSR JSON-LD includes `aggregateRating`.
- **Story 3.2 — Affiliate / KOL Referral & Anti-Click-Fraud**
  - *Given* a visitor arrives with `?ref=CODE`, *When* `POST /api/affiliates/track` runs, *Then* clicks under threshold increment `totalClicks`, while `>= 5` clicks from the same IP hash within 10 minutes are flagged `isSuspicious: true`, increment `suspiciousClicks`, record `AFFILIATE_CLICK_FRAUD`, and emit a realtime alert.
  - *Given* the visitor completes checkout, *Then* the order records `affiliateCode` & `affiliateCommissionUSD` and increments partner stats.
- **Story 3.3 — Automated Due-Email Scheduler Worker**
  - *Given* an `EmailCampaign` has `status: 'scheduled'` and `scheduledSendAtUtc <= now`, *When* the 60s worker ticks, *Then* it transitions to `sent` with `sentAt` populated.
- **Story 3.4 — Refresh Token Rotation & Revocation**
  - *Given* a user signs in, *Then* both `vb_token` and HttpOnly `vb_refresh` cookies are issued.
  - *Given* `vb_token` expires, *When* the client calls `POST /api/auth/refresh`, *Then* the old refresh token is revoked and a fresh pair is issued.
  - *Given* the user logs out or Admin sets `isActive: false`, *Then* subsequent refresh attempts return `401`.

---

## Epic 4: Defensible KPIs & 6-Cluster Interactive BI Dashboard
- **Story 4.1 — Session-Based Cart Abandonment & Timeline Lead Times**
  - *Given* the admin dashboard queries `/api/analytics/dashboard`, *Then* `abandonmentByCountry` reports session-level abandonment with `sampleSize`, and customs/carrier metrics include `actualCustomsHours`, `estimatedCustomsHours`, `slaCustomsHours`, and `measuredOrders`.
- **Story 4.2 — Currency Mix, Conversion Funnel & Timezone Email Heatmap**
  - *Given* the admin opens `/admin`, *Then* three new interactive ECharts panels render: **Currency Revenue Mix**, **Export Conversion Funnel**, and **Timezone Email Open-Rate Heatmap**, synchronized with dashboard filters.
- **Story 4.3 — Real Client Funnel Tracking**
  - *Given* a shopper opens checkout with items, *Then* `begin_checkout` is tracked; *When* they leave checkout without completing purchase, *Then* `cart_abandoned` is tracked via `keepalive` / `sendBeacon`.

---

## Epic 5: E2E Regression & ECC 6-Phase Verification
- **Story 5.1 — Expanded E2E Suite (`scripts/verify_e2e.mjs`)**
  - Covers Auth/Profile/Refresh/Revocation, Reviews + JSON-LD, Affiliate + Click-Fraud burst, Checkout HMAC enforcement + Idempotency replay, Order Cancel stock restore, Seller CRUD, Ops detailed timeline, Admin Voucher CRUD, and all new BI KPI fields.
- **Story 5.2 — ECC 6-Phase Report (`docs/ecc/VERIFICATION-REPORT.md`)**
  - Records fresh outputs for Build, Syntax (`node --check`), Security Scan, E2E Suite, Browser Visual Verification, and Git Diff Review.
