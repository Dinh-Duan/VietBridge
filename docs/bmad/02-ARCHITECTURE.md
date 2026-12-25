# 02 — System Architecture & API Contracts · VietBridge Export

> **Methodology:** BMAD Architecture Spec  
> **Stack:** MERN (MongoDB / Mongoose 8, Express 4, React 18 + Vite 6 + Tailwind 3, Node.js ESM) + Socket.IO + ECharts 5 + PDFKit + RSA-2048  
> **Date:** 2026-12-24

---

## 1. High-Level Architecture

```mermaid
flowchart LR
    Buyer["Buyer / Guest (/vi, /en)"] --> SPA["React 18 + Vite SPA"]
    Seller["Seller (/seller)"] --> SPA
    Ops["Operator (/operator)"] --> SPA
    Admin["Admin (/admin)"] --> SPA
    SPA -->|REST + HttpOnly Cookies| API["Express 4 API"]
    SPA <-->|Socket.IO Realtime| API
    API -->|Mongoose 8| DB[("MongoDB")]
    API --> FX["ExchangeRate Service (6h cache)"]
    API --> PDF["PDFKit + RSA-2048 + QR + Code128"]
    API --> Mail["Timezone Email Scheduler (60s worker)"]
    API --> SEO["SSR Meta / hreflang / JSON-LD / Sitemap"]
```

---

## 2. Extended & New MongoDB Collections

### 2.1 Extended: `Order` (`backend/src/models/Order.js`)
| Field | Type | Index / Constraint | Purpose |
| :--- | :--- | :--- | :--- |
| `idempotencyKey` | `String` | Unique sparse `{ userId: 1, idempotencyKey: 1 }` | Prevents duplicate orders & double stock deduction on retries |
| `affiliateCode` | `String` | Uppercase, indexed | Tracks referring KOL/Affiliate partner code |
| `affiliateCommissionUSD` | `Number` | Default `0` | Computed commission from authoritative `subtotalUSD` |
| `cancelledAt` | `Date` | Default `null` | Audit timestamp when order transitioned to `cancelled` |

### 2.2 New: `Review` (`backend/src/models/Review.js`)
| Field | Type | Constraint | Purpose |
| :--- | :--- | :--- | :--- |
| `productId` | `ObjectId` | Ref `Product`, indexed | Reviewed product |
| `userId` | `ObjectId` | Ref `User` | Reviewer (`unique: { productId, userId }`) |
| `authorName` | `String` | Required | Display name snapshot |
| `country` | `String` | Default `'US'` | Buyer market badge |
| `rating` | `Number` | `min: 1, max: 5` | Star rating |
| `title` | `String` | Default `''` | Optional short heading |
| `comment` | `String` | Required | Review content |
| `verifiedPurchase` | `Boolean` | Default `false` | Server-verified against non-cancelled `Order` |

### 2.3 New: `AffiliatePartner` (`backend/src/models/AffiliatePartner.js`)
| Field | Type | Constraint | Purpose |
| :--- | :--- | :--- | :--- |
| `code` | `String` | Unique, uppercase | Referral query param (`?ref=CODE`) |
| `name` | `String` | Required | Partner / KOL name |
| `channel` | `String` | Default `'social'` | e.g., `youtube`, `instagram`, `blog`, `tiktok` |
| `country` | `String` | Uppercase | Target market |
| `commissionRate` | `Number` | `0.01..0.5`, default `0.08` | Revenue share on `subtotalUSD` |
| `totalClicks` | `Number` | Default `0` | Valid (non-suspicious) clicks |
| `suspiciousClicks` | `Number` | Default `0` | Fraud-flagged clicks |
| `conversions` | `Number` | Default `0` | Paid orders attributed |
| `revenueUSD` | `Number` | Default `0` | Total attributed subtotal USD |
| `commissionUSD` | `Number` | Default `0` | Total earned commission USD |
| `isActive` | `Boolean` | Default `true` | Enable/disable partner |

### 2.4 New: `AffiliateClick` (`backend/src/models/AffiliateClick.js`)
| Field | Type | Constraint | Purpose |
| :--- | :--- | :--- | :--- |
| `partnerCode` | `String` | Uppercase, indexed | Partner code |
| `ipHash` | `String` | SHA-256 hex, indexed | Privacy-safe IP identifier |
| `sessionId` | `String` | Default `'anon'` | Visitor session |
| `landingPath` | `String` | Default `'/'` | Landing route |
| `isSuspicious` | `Boolean` | Default `false` | Flagged if `>= 5` clicks from same `(partnerCode, ipHash)` in 10 minutes |

### 2.5 New: `RefreshToken` (`backend/src/models/RefreshToken.js`)
| Field | Type | Constraint | Purpose |
| :--- | :--- | :--- | :--- |
| `tokenHash` | `String` | Unique SHA-256 hex | Stored hash of opaque refresh token |
| `userId` | `ObjectId` | Ref `User`, indexed | Token owner |
| `expiresAt` | `Date` | TTL index (`expireAfterSeconds: 0`) | Auto-expires after 30 days |
| `revokedAt` | `Date` | Default `null` | Set on rotation, logout, or account deactivation |
| `ip` | `String` | Default `''` | Origin IP |
| `userAgent` | `String` | Default `''` | Client UA |

---

## 3. New & Updated REST API Contracts

| Method & Path | Auth / Role | Key Request / Response |
| :--- | :--- | :--- |
| `POST /api/auth/refresh` | Cookie `vb_refresh` | Rotates refresh token, issues new `vb_token` + `vb_refresh`, returns `{ user }` |
| `POST /api/auth/logout` | Optional | Revokes active `vb_refresh` token, clears both cookies |
| `PATCH /api/auth/users/:id` | `admin` | When `isActive: false`, revokes all active `RefreshToken`s for that user |
| `POST /api/orders/checkout` | `customer` | **Requires** `hmacSignature`, `timestamp`, `orderRef`; accepts `idempotencyKey` (body or header) & `affiliateCode`; atomic stock deduction + rollback; returns `200` on idempotent replay |
| `POST /api/orders/:id/cancel` | `customer` (owner) / `operator` | Blocks `delivered`/`cancelled`; restores product stock & decrements voucher `usedCount`; sets `cancelledAt`; logs `ORDER_CANCELLED_ABNORMAL` if abnormal |
| `PATCH /api/orders/:id/status` | `operator` | Validates status enum; handles `cancelled` via same stock-restore & audit helper; computes elapsed `customsHours`/`transitHours` from timeline when transitioning to `cleared`/`delivered` |
| `GET /api/pricing/vouchers/all` | `admin` | Returns all vouchers (active, inactive, expired) |
| `PATCH /api/pricing/vouchers/:id` | `admin` | Updates `isActive`, `discountValue`, `minOrderUSD`, `maxUses`, `expiresAt` + audit log |
| `GET /api/products/:slugOrId/reviews` | Public | Returns `{ reviews, summary: { avg, count } }` |
| `POST /api/products/:slugOrId/reviews` | `requireAuth` | Upserts review, sets `verifiedPurchase`, updates `Product.rating` & `Product.reviewCount` |
| `POST /api/affiliates/track` | Public | Tracks `?ref=CODE`; flags burst `>= 5` clicks per IP/10m as `isSuspicious`, logs `AFFILIATE_CLICK_FRAUD`, emits `security:alert` |
| `GET /api/affiliates` | `admin` | Lists partners, recent clicks, fraud summary |
| `POST /api/affiliates` | `admin` | Creates partner |
| `PATCH /api/affiliates/:id` | `admin` | Updates `isActive`, `commissionRate`, `name`, `channel` |
| `GET /api/analytics/dashboard` | `admin` | Enhanced with session-based `abandonmentByCountry` (`sampleSize`), timeline-derived `customsByCountry`/`customsByCarrier` (`actualCustomsHours`, `estimatedCustomsHours`, `slaCustomsHours`, `measuredOrders`), `currencyMix`, `conversionFunnel`, `emailHeatmap`, and `securityMonitor.affiliateFraudAttempts` |

---

## 4. Security & Integrity Invariants

1. **No unsigned checkout:** Missing `hmacSignature`, `timestamp`, or `orderRef` is strictly rejected with HTTP `400` (`PAYMENT_SIGNATURE_REQUIRED`) and audited as `PAYMENT_TAMPER_DETECTED`.
2. **Idempotent replay safety:** Retrying `POST /api/orders/checkout` with the same `(userId, idempotencyKey)` returns the existing order + customs document (`idempotentReplay: true`) without deducting inventory or creating duplicate records.
3. **Atomic inventory & rollback:** Every item deducts stock via `{ _id, stock: { $gte: qty } }`. Any insufficient stock or downstream failure triggers immediate compensating `$inc` restores for all already-deducted items (and voucher `usedCount` if incremented).
4. **Click-fraud isolation:** Suspicious affiliate clicks are stored for forensic visibility but never inflate `totalClicks` or trigger commissions.
5. **Session revocation:** Refresh tokens are stored strictly as SHA-256 hashes; rotating/logging out/disabling a user immediately invalidates prior refresh tokens.
6. **Clean public verification:** `/api/documents/verify/:docNumber` exposes only signature verification metadata, never private buyer PII.
