# 01 — Product Requirements Document (PRD) · VietBridge Export

> **Methodology:** BMAD (Product Requirement Spec) + Superpowers (`writing-plans`) + ECC (`security-review`, `coding-standards`, `verification-loop`)  
> **Project:** VietBridge Export — Nền tảng TMĐT Xuất khẩu vi mô xuyên biên giới (`ECOM430984`, Đề tài Nhóm F — Số 5)  
> **Date:** 2026-12-24  
> **Status:** Active Execution Plan

---

## 1. Product Vision & Goals

VietBridge Export connects Vietnamese artisan workshops and specialty producers (Ceramics, Handicrafts/Rattan, Specialty Coffee & Tea, Silk & Brocade) directly with international B2C buyers and micro-B2B importers.

### Core Objectives
1. **End-to-End Integrity:** Enforce authoritative server-side landed cost, mandatory HMAC-SHA256 payment verification, idempotent checkout, atomic stock deduction with rollback, and stock-restoring cancellations.
2. **Complete FE ↔ BE Parity:** Every implemented backend capability must have a usable, clean UI across all 4 roles (`customer`, `seller`, `operator`, `admin`).
3. **Full Topic F5 Coverage:** Deliver missing cross-border micro-export capabilities: Product Reviews (`AggregateRating` JSON-LD), Affiliate/KOL Referral with Anti-Click-Fraud, Free-Shipping Progress Bar, automated due-email dispatcher, and Refresh Token rotation/revocation.
4. **Defensible BI Analytics:** Replace heuristic/static KPI formulas with session-based cart abandonment (with `sampleSize`), timeline-derived actual vs SLA customs/transit lead times, actual local-currency revenue mix, 5-step export conversion funnel, and timezone email open-rate heatmap.
5. **Verified Polish:** Eliminate broken seed assets, blank hero box, Vietnamese diacritic rendering glitches, and React console warnings; prove everything with an expanded E2E suite, production build, security grep, and browser verification.

---

## 2. Frontend vs Backend Gap Analysis Matrix

| Area | Current Backend State | Current Frontend State | Gap / Action |
| :--- | :--- | :--- | :--- |
| **Checkout Security & Idempotency** | `POST /api/orders/checkout` accepted missing `hmacSignature`, lacked `idempotencyKey`, and lacked atomic stock rollback | Sends HMAC from `prepare-payment`, no `idempotencyKey` | **P0 Fix:** Enforce HMAC + `idempotencyKey` + conditional `$gte` stock update with rollback |
| **Order Cancellation** | `POST /api/orders/:id/cancel` did not restore stock or block `delivered`/`cancelled` | No cancel button in `OrdersPage` or `OperatorPortalPage` | **P0 + P1 Fix:** Restore stock/voucher, block invalid transitions, add UI for Buyer & Ops |
| **Buyer Profile** | `PATCH /api/auth/profile` implemented | No profile page or link in Navbar | **P1 Feature:** Add `/:locale/profile` page + Navbar link + `AuthContext.refreshUser()` |
| **Voucher Management** | `GET/POST /api/pricing/vouchers` implemented | No Admin UI; Checkout lacks regional voucher suggestions | **P1 Feature:** Add `GET /vouchers/all`, `PATCH /vouchers/:id`, Admin `VoucherManagerPanel`, Checkout voucher chips |
| **Seller Product CRUD** | `POST/PUT/DELETE /api/products/:id` implemented | Only create + quick `-5/+10` stock buttons | **P1 Feature:** Full Edit modal (price, HS code, dims, image, tier pricing, active status) + Delete/Archive button |
| **Operator Portal** | `GET /api/orders` supports `search`, `country`; `PATCH /:id/status` supports `location`, `note`, `customsHours`, `transitHours` | Only status filter + bare status dropdown | **P1 Feature:** Search bar, country filter, detailed update modal, dedicated Cancel action |
| **Assets & Typography** | 2 seed Unsplash URLs returned HTTP `404` | Hero box blank; `Georgia` shifted Vietnamese diacritics; `â€”` mojibake in `index.html`; React `fetchPriority` warning | **P0 Fix:** Replace 404 URLs, load `Newsreader` font, fix hero image + `onError` fallback, fix title encoding, remove `fetchPriority` |
| **Free-Shipping Progress Bar** | `CountryConfig.freeShippingThresholdUSD` exists | Not surfaced on Cart or Checkout | **P1 Feature:** Add dynamic progress bar on `CartPage` and `CheckoutPage` |
| **Product Reviews & Ratings** | Not implemented (static defaults on `Product`) | Not implemented | **P2 Feature:** `Review` model, API, SEO `AggregateRating`, `ProductReviews` component, seed data |
| **Affiliate / KOL & Click-Fraud** | Not implemented | Not implemented | **P2 Feature:** `AffiliatePartner` + `AffiliateClick` models, `/api/affiliates`, fraud burst rule (`>=5/10m`), `StorefrontContext` `?ref=`, Admin `AffiliateManagerPanel` |
| **Due Email Scheduler** | Manual simulate-send only | Admin schedules emails manually | **P2 Feature:** Background worker dispatching due `scheduled` emails to `sent` every 60s |
| **Refresh Token Rotation** | Single 7d JWT cookie, no revocation table | No silent refresh retry | **P2 Feature:** `RefreshToken` model, HttpOnly `vb_refresh` rotation, revoke on logout/user deactivation, silent retry in `api.js` |
| **BI KPIs & Extra Charts** | Event-ratio abandonment; static customs hours; missing Currency Mix / Funnel / Email Heatmap | Missing 3 ECharts visualizations; no `begin_checkout`/`cart_abandoned` client tracking | **P1 Feature:** Session-based abandonment + `sampleSize`, timeline actual vs SLA, `BiExtraCharts.jsx`, real client event tracking |

---

## 3. Non-Functional Requirements

- **Security:** Mandatory HMAC-SHA256 verification on checkout; server-side authoritative pricing recalculation; HttpOnly cookies (`vb_token`, `vb_refresh`) with `sameSite: 'lax'`; RBAC enforced on every protected route; NoSQLi/XSS/CSRF middleware retained; zero hardcoded production secrets.
- **Reliability:** Atomic stock decrement with rollback on partial failure or downstream error; idempotent replay returns original order without double-charging/double-deducting.
- **Internationalization & UX:** Clean Vietnamese diacritic rendering via `Newsreader` serif + `Inter` sans; bilingual `VI`/`EN` across storefront & profile; unified Vietnamese labels across internal portals (`Seller`, `Operator`, `Admin`).
- **Performance:** Vite production build passes cleanly with exit code `0`.
- **Observability:** Security & operational audit logs capture `PAYMENT_TAMPER_DETECTED`, `ORDER_CANCELLED_ABNORMAL`, `AFFILIATE_CLICK_FRAUD`, `RBAC_DENIED`, `ADMIN_CONFIG_UPDATED`, and voucher edits.

---

## 4. Verification & Acceptance Criteria

All work is accepted ONLY when backed by fresh output recorded in `docs/ecc/VERIFICATION-REPORT.md`:
1. `npm.cmd run build` exits `0`.
2. `node --check` passes across all backend JS files and `scripts/verify_e2e.mjs`.
3. Security scan finds zero hardcoded secrets; `.gitignore` protects `backend/.env` and `backend/.keys/`.
4. Expanded `node scripts/verify_e2e.mjs` exits `0` with all assertions passing.
5. Browser verification confirms crisp hero image, Vietnamese typography, product reviews, free-shipping bar, voucher chips, and Admin BI extra charts + Marketing panels.
