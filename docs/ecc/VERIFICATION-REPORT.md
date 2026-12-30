# ECC Verification Report — VietBridge Export

> **Latest Pass Status:** `PASS` (verified with fresh evidence on **2026-12-31** on branch `integration/vietbridge-completion` / `docs/verification-results`)  
> **Environment:** Windows 11 · PowerShell `5.1.26100.10248` · Node.js `v22.14.0` · Isolated `USE_MEMORY_DB=true` instances  
> **QA Defect Backlog:** [docs/qa/THREE-AGENT-QA-REPORT.md](../qa/THREE-AGENT-QA-REPORT.md)  
> **Benchmark Spec:** [docs/benchmark/MARKETPLACE-BENCHMARK.md](../benchmark/MARKETPLACE-BENCHMARK.md)  
> **Project Report:** [docs/DO_AN_VIETBRIDGE_EXPORT.md](../DO_AN_VIETBRIDGE_EXPORT.md)

---

## 1. Final Verification Pass (2026-12-31 — Multi-Seller, Checkout Recovery, Settlement/Payouts, Analytics KPIs & ECharts Perf)

### Summary Table

| Phase | Gate | Status | Fresh Evidence (2026-12-31) |
| :--- | :--- | :--- | :--- |
| 1 | Syntax (`node --check`) | **PASS** | `SYNTAX_FAILURES=0` across all `backend/src/**/*.js` and `scripts/*.mjs` |
| 2 | Production Build (`npm.cmd run build`) | **PASS** | `BUILD_EXIT=0`, Vite v6.4.6 built in `5.21s` (`2,251` modules); `EChartBox` shrunk **-38.24%** minified (`1,036.92 kB → 640.43 kB`) and **-38.05%** gzip (`343.69 kB → 212.91 kB`) |
| 3 | Main E2E Suite (`scripts/verify_e2e.mjs`) | **PASS** | **110/110 PASS** on Express built mode (`CLIENT_URL=http://localhost:5095`) AND **110/110 PASS** on Vite default (`http://localhost:5173`, port `5094`); Live FX API (`open.er-api.com`, `1 USD = 25954.16 VND`) |
| 4 | Focused Suites (`checkout`, `settlement`, `analytics`) | **PASS** | `test_checkout_recovery.mjs`: **17/17 PASS** · `test_settlement_payouts.mjs`: **24/24 PASS** · `test_analytics_kpis.mjs`: **11/11 PASS** (**Total: 162/162 PASS, 0 skipped**) |
| 5 | Browser End-to-End Walkthrough (`http://localhost:5080`) | **PASS** | Host-verified origin `http://localhost:5080` (`blocked_origins: none`). Single defense order **`VB-2026-8147` / `INV-2026-8147`** verified across Buyer → Seller → Ops → Admin. **1/1** `RouteMap` (opened before Admin) + **8/8** Admin ECharts canvases rendered with **0 console errors**; Admin Payout tab `Duyệt chi → Đã chuyển khoản` persisted across reload; mobile `390×844` clean |
| 6 | Security & Git Hygiene | **PASS** | `.gitignore` protects `backend/.env`, `backend/.keys/`, `backend/uploads/`; bank `accountNo` masked in list & excluded from audit logs; isolated test uploads cleaned |

### Bundle Size Comparison (Before vs After `echarts/core` Tree-Shaking)

| Chunk | Baseline (Before) | Final (After) | Delta | % Change |
| :--- | ---: | ---: | ---: | ---: |
| `EChartBox` (minified) | `1,036.92 kB` | `640.43 kB` | `-396.49 kB` | `-38.24%` |
| `EChartBox` (gzip) | `343.69 kB` | `212.91 kB` | `-130.78 kB` | `-38.05%` |
| `index` entry (minified) | `471.33 kB` | `473.80 kB` | `+2.47 kB` | `+0.52%` |
| `index` entry (gzip) | `141.32 kB` | `142.16 kB` | `+0.84 kB` | `+0.59%` |
| `worldMap` (minified / gzip) | `109.98 kB` / `39.90 kB` | `109.98 kB` / `39.90 kB` | `0.00 kB` | `0.00%` |
| `AdminOperationsPanel` (minified) | `6.15 kB` | `19.37 kB` | `+13.22 kB` | `+214.96%` *(added `AdminPayoutsPanel`)* |
| `AdminDashboardPage` (minified) | `55.27 kB` | `60.64 kB` | `+5.37 kB` | `+9.72%` *(KPI & VI sync)* |

*Note: Vite's default `500 kB` chunk warning remains visible solely for the lazy-loaded `EChartBox` chunk (`640.43 kB`), which is never downloaded on initial storefront landing load.*

### Browser Verification Notes & Observed Limits (2026-12-31)
- **Defense Order Verified:** `VB-2026-8147` (`INV-2026-8147`, 2× Bat Trang Celadon Crackle Glaze Teapot Set, `JP / JPY / DHL DDP`, voucher `JPTEA10` `-2.408 ¥`, total `36.803 ¥` / `$226.23`, UTM `pinterest`).
- **Console Errors:** `0` across all 4 portals (Buyer, Seller, Operator, Admin).
- **Minor UX observation noted during browser pass:** On `/en/campaigns/jp-artisan-ceramics`, toggling the header currency selector `JPY → USD` did not immediately re-render the static campaign card price, whereas the Product Detail Page switched `¥12,038 ↔ $74.00` cleanly. Fast route navigation triggered 2 expected aborted-fetch cancellations (`net::ERR_ABORTED`) by `AbortController`.
- **Lighthouse Mobile:** Not measured in this environment because the `lighthouse` CLI is not installed locally; no synthetic score is claimed.

---

## 2. Historical Pass Archive (2026-12-25 — Post-QA Fix & Feature Completion Pass)

> Retained for historical traceability. All file links below were normalized to repository-relative paths on 2026-12-31.

| Phase | Gate | Status | Historical Evidence (2026-12-25) |
| :--- | :--- | :--- | :--- |
| 1 | Build (`npm.cmd run build`) | **PASS** | Vite v6.4.6 built in 13.50s, exit code `0` (`2,247` modules; `EChartBox` `1,036.92 kB` / `343.69 kB` gzip) |
| 2 | Syntax (`node --check`) | **PASS** | `SYNTAX_FAILURES=0` |
| 3 | Security Scan | **PASS** | `SECRET_HITS=0`; `.gitignore` protects `backend/.env`, `backend/.env.*`, `backend/.keys/` |
| 4 | E2E Suite (`scripts/verify_e2e.mjs`) | **PASS** | **62/62 checks passed 100%** (subsequently expanded to 92/92 on `main` and 110/110 on 2026-12-31) |
| 5 | Browser Visual Verification (3 Roles) | **PASS** | Admin → Seller → Buyer verified sequentially on `http://localhost:5173`; Admin sidebar CSS defect caught at `1280×800`, fixed in [index.css](../../frontend/src/index.css), rebuilt, and re-verified `PASS` |
| 6 | Diff Review | **PASS** | `42 files changed, 4829 insertions(+), 630 deletions(-)`; zero leaked secrets |

## Security Checklist (`security-review`)
- [x] No hardcoded secrets (`SECRET_HITS=0`)
- [x] Mandatory HMAC-SHA256 verification, normalized idempotency key & durable post-order recovery on checkout
- [x] Authoritative server-side RFQ override (`acceptedInquiryId` validated against `buyerId` + `status === 'accepted'`)
- [x] Atomic stock deduction + voucher limit guard with compensating rollback & atomic single-restore cancel
- [x] Per-workshop atomic `seller-ready` handover with multi-seller Ops guard & terminal status lock
- [x] Cent-exact refund allocation (`settlementService.js`), locked return/payout terminal states, concurrency locks, masked bank account numbers
- [x] Refresh tokens hashed (SHA-256) with rotation & revocation
- [x] Affiliate anti-click-fraud burst heuristic (`>= 5` clicks / IP hash / 10 min)
- [x] Public guest tracking PII-safe (requires matching email or postal code; never exposes buyer PII)
- [x] RBAC & resource ownership enforced across Q&A, RFQ, global orders, returns, payouts, and customs documents
