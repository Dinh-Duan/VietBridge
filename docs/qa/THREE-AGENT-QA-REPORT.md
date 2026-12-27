# Báo cáo QA 3 Agent — VietBridge Export (`Admin` · `Seller` · `Buyer`)

> **Ngày kiểm thử:** 2026-12-25  
> **Môi trường:** `http://localhost:5173` (Vite Frontend) + `http://localhost:5000` (Express API + In-Memory MongoDB seed)  
> **Host-verified origins:** `http://localhost:5173` (cả 3 agent đều được xác thực qua `BROWSER_HOST_FACTS`, `blocked_origins: none`)  
> **Lưu ý chạy song song:** Do cả 3 tab dùng chung 1 cookie jar trên `localhost:5173`, `Buyer QA Tester` đã tạm dừng để tránh đụng session và được chạy lại **độc lập sau khi Admin & Seller hoàn tất**.

---

## 1. Tổng quan kết quả kiểm thử

| Agent | Tài khoản | Luồng kiểm thử chính | Kết quả tổng quan |
| :--- | :--- | :--- | :--- |
| **Admin QA Tester** | `admin@vietbridge.vn` | `/admin` (BI, Filters, Cross-filter Map/UTM, Drill-Down, Security Monitor), `/admin/marketing` (Email TZ, Preview, Advance, Voucher, Affiliate), `/admin/settings` (SEO Inspector, Tax/FX, RBAC), RBAC isolation | **PASS phần lõi, nhiều lỗi UI/Chart/RBAC & thiếu module quản trị** |
| **Seller QA Tester** | `seller@vietbridge.vn` | `/seller` (Overview), `/seller/products` (Create, `-5/+10`, Edit, Archive), `/seller/orders`, `/seller/inquiries` (RFQ Quote), Q&A/Profile/RBAC | **PASS CRUD & RFQ, lỗi nghiêm trọng ở preview/Q&A, `tierPricing` & `/seller/orders` quá sơ sài** |
| **Buyer QA Tester** | Guest + `buyer@vietbridge.com` | Guest (`/vi`, autocomplete, newsletter, `/catalog`, `/workshops`, `/compare`, `/wishlist`, `/vouchers`, `/protection`, `/track`), Auth (PDP, Tier Pricing, Landed Cost, Review, Q&A, RFQ, Cart/Checkout, VietQR, QR Verify/Tamper, Cancel, Return, Buy Again, Profile, Saved Address, Notifications, RBAC) | **PASS luồng mua hàng E2E, phát hiện lỗi đồng bộ giỏ/wishlist/review count, prefill địa chỉ & i18n** |

---

## 2. Danh sách Lỗi (Bugs) — Phân loại theo mức độ nghiêm trọng

### 🔴 Critical / High (Nên sửa ngay)

| ID | Role | Vị trí | Mô tả lỗi & Bằng chứng thực tế | Hướng sửa đề xuất |
| :--- | :--- | :--- | :--- | :--- |
| **BUG-01** | **Admin** | [AdminDashboardPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AdminDashboardPage.jsx) (`:167`) | **Uncaught runtime TypeError crash:** Khi API `/api/analytics/dashboard` hoặc `/drilldown` trả lỗi (`403` / mất session), code gọi `.toLocaleString()` trên `undefined` gây trắng/lỗi runtime. | Thêm optional chaining (`?.toLocaleString?.()`) + trạng thái fallback UI khi `error`/thiếu dữ liệu. |
| **BUG-02** | **Admin** | `/admin/settings` — RBAC Manager | **Cắt ngầm danh sách tài khoản (`15 / 25`):** Tiêu đề ghi `25 accounts` nhưng `<tbody>` chỉ hiện **15 dòng `customer`**, không có phân trang/tìm kiếm — ẩn mất toàn bộ `seller`, `operator`, `admin`! Ngoài ra tài khoản `Healthy` **không có nút Khóa / Tạm ngưng** dù tên bảng là *"Account Lock Manager"*. | Bỏ giới hạn 15 hoặc thêm phân trang + bộ lọc role + tìm kiếm + nút Khóa/Mở khóa cho mọi user (trừ tự khóa chính mình). |
| **BUG-03** | **Seller** | [App.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/App.jsx) (`StorefrontGate`) | **Seller bị chặn không xem được sản phẩm/xưởng của mình & không có chỗ trả lời Q&A:** Mở `/vi/products/...` hoặc `/vi/workshops/...` khi đang login Seller bị redirect ngay về `/seller` (bắn `net::ERR_ABORTED` khi fetch sản phẩm), trong khi `/seller` **không có mục Q&A**. | Thêm tab **Hỏi & Đáp (Q&A)** trong `/seller/qa` VÀ cho phép Seller xem trước trang công khai của xưởng/sản phẩm ở chế độ read-only/preview. |
| **BUG-04** | **Seller** | [products.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/products.js) (`PUT /api/products/:id`) | **Stale `tierPricing` khi sửa giá:** Đổi `priceUSD` từ `$42` → `$49` nhưng `tierPricing` vẫn kẹt ở mức cũ (`$38.64` / `$35.70` tính theo `$42`). | Thêm editor `tierPricing` trong form Seller; nếu Seller không gửi `tierPricing` mới thì tự tính lại theo tỷ lệ khi đổi `priceUSD`. |
| **BUG-05** | **Buyer** | [products.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/products.js) (`POST /reviews`) | **Tụt số lượng đánh giá sau khi gửi review:** Trên `bat-trang-celadon-crackle-glaze-teapot-set`, gửi 1 review mới làm `reviewCount` tụt từ **`45` → `3`** vì `Product.aggregate` ghi đè số seed nền bằng số document thực tế trong collection `Review`. | Đồng bộ `seedData.js` để `Product.reviewCount` khớp với số document `Review` seed thực tế, hoặc tính cộng dồn nhất quán. |
| **BUG-06** | **Buyer** | [StorefrontContext.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/StorefrontContext.jsx) + `Auth` | **Rớt Wishlist khách vãng lai khi đăng nhập:** 2 sản phẩm lưu Wishlist lúc Guest bị biến mất (`2 → 0`) khi đăng nhập `buyer@vietbridge.com` (trong khi Cart và Compare vẫn giữ). | Khi đăng nhập xong, merge `localStorage.vb_wishlist` lên `POST /api/auth/wishlist/:id` rồi mới lấy danh sách từ server. |
| **BUG-07** | **Buyer** | `localStorage` (`vb_cart`, `vb_wishlist`, `vb_compare`) | **ID cũ trong storage gây lỗi HTTP 400 ở Checkout & trùng sản phẩm:** Do in-memory MongoDB tạo lại `_id` mỗi lần restart server, ID cũ (`6b2ce7d5...`) vẫn nằm trong `localStorage` → `/vi/cart` tách làm 2 dòng cùng sản phẩm, `/vi/checkout` lỗi **`400 Product not found or inactive`**, `/vi/wishlist` lệch badge (`2` vs `1` card), `/vi/compare` nhân đôi cột cùng 1 SP. | Xác thực lại `productId`/`slug` với API khi load `cart`/`wishlist`/`compare`, tự loại bỏ ID không còn tồn tại & dedupe theo `slug` hoặc dùng `slug` làm khóa ổn định. |
| **BUG-08** | **Buyer** | [CheckoutPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/pages/CheckoutPage.jsx) | **Checkout bỏ qua địa chỉ mặc định trong Profile:** Dù Profile có sẵn `Địa chỉ giao hàng mặc định` (`412 Mercer St, New York, 10013`), Checkout vẫn để trống cả 5 ô và không hiện chip chọn địa chỉ nếu `savedAddresses` rỗng. | Prefill từ `user.shippingAddress` (hoặc địa chỉ `isDefault` trong `savedAddresses`) và hiển thị cả địa chỉ mặc định trong dải chọn nhanh. |
| **BUG-09** | **Admin** | [seo.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/seo.js) (`robots.txt`, SEO Inspector) | **Hardcode `http://localhost:5000`:** Toàn bộ `canonical`, `hreflang`, `og:url`, JSON-LD và `Sitemap:` trong `robots.txt` trỏ sang port `5000` (API) thay vì `CLIENT_URL` / storefront (`5173` hoặc domain production). | Dùng `process.env.CLIENT_URL` nhất quán cho URL trang public và `PUBLIC_BASE_URL` khi phục vụ SPA qua Express. |

---

### 🟠 Medium (Ảnh hưởng rõ tới UX, độ tin cậy dữ liệu & chấm điểm)

| ID | Role | Vị trí | Mô tả |
| :--- | :--- | :--- | :--- |
| **BUG-10** | **Admin** | Chart 2 (`Ship/Order %`) | Trục Y `Ship/Order %` bị đặt cứng `max: 50`, làm cột bị cắt cụt dù giá trị thực vượt `60%` (VD: Pháp `60.2%`). |
| **BUG-11** | **Admin** | Charts 2, 3, 4, 5, Donut, Funnel, Map, Audit Table | **Hàng loạt lỗi cắt/đè hình:** (1) Chart 3 `By Country`: legend đè hẳn lên 12 nhãn quốc gia trục X; (2) Charts 2/3/4: tiêu đề trục Y trên đỉnh bị cắt; (3) Chart 5: cắt `email_timezone` (`mail_timezone`) và cắt tên thẻ xanh; (4) World Map hiện đường ngang xuyên Alaska/Nga (antimeridian wrap); (5) Currency Mix Donut in literal dấu backtick ``(`totalLocal`)``; (6) Funnel: nhãn đáy tràn ra ngoài hình thang; (7) Bảng Audit Log (`1012px`) tràn khung `935px` cắt cột `Time`. |
| **BUG-12** | **Seller** | `POST /api/products` | Sản phẩm mới tạo bị gán cứng dữ liệu đánh giá giả **`rating: 4.8, reviewCount: 12`**. Nên mặc định `0` (hoặc chưa có đánh giá). |
| **BUG-13** | **Seller** | `/seller` (Overview) | `Sản phẩm của xưởng` đếm cả SP đã ẩn (`Đã ẩn`: `9` thay vì `8` active); `Đơn hàng của xưởng` (`83`) đếm cả đơn `cancelled` trong khi doanh thu lại trừ ra; định dạng tiền `$3,747.6` thiếu số `0` sau dấu thập phân. |
| **BUG-14** | **Admin** | `/admin/marketing` | Nút `Advance Status →` vẫn bấm được khi email đã ở trạng thái cuối `clicked`; modal `Preview HTML` không đóng được bằng phím `Escape`. |
| **BUG-15** | **Admin** | `/admin/settings` | Cột `VAT/GST` (`5.0%`, `10.0%`...) chỉ read-only, chưa cho Admin chỉnh sửa. |
| **BUG-16** | **Buyer** | `/vi/orders` (tab RFQ) | Đã cho **Chấp nhận báo giá sỉ** (`ACCEPTED`), nhưng **không có nút chuyển báo giá đã chốt sang giỏ hàng / thanh toán** theo giá thỏa thuận. |
| **BUG-17** | **Cross** | Cookie Session (`localhost:5173`) | Cả 4 vai trò dùng chung 1 cặp cookie `vb_token` / `vb_refresh` trên cùng origin nên mở 2 tab khác role sẽ ghi đè nhau. (Hợp lý trên prod khi mỗi máy 1 user, nhưng cần lưu ý rõ khi demo bảo vệ — dùng cửa sổ ẩn danh/profile riêng cho từng vai trò.) |
| **BUG-18** | **Cross** | Dữ liệu seed ([seedData.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/seed/seedData.js)) | **Lệch địa lý & ảnh minh họa:** `Trà trắng Shan Tuyết Hà Giang` nằm dưới xưởng `Lam Dong · Cau Dat`, `Cà phê Buôn Ma Thuột` nằm dưới xưởng `Ha Giang`, đèn mây tre hiện ảnh gốm, bio 8 xưởng dùng cùng 1 câu mẫu, thumbnail trong giỏ của gốm Chu Đậu hiện chữ `"Bat Trang Ceramics"`. |

---

### 🟡 Low (Nhất quán ngôn ngữ, Responsive, Accessibility)

| ID | Role | Mô tả |
| :--- | :--- | :--- |
| **UX-01** | **All** | **Trộn lẫn Anh–Việt ở nhiều màn hình:**<br>- **Admin:** Sidebar tiếng Việt, Charts 1–5 + Settings + Email Scheduler tiếng Anh, Charts 6–8 + Security Cards + Voucher + Affiliate tiếng Việt.<br>- **Seller:** Status badge `/seller/orders` & `/seller/inquiries` là enum thô tiếng Anh (`in_transit`, `delivered`, `cancelled`, `open`, `quoted`); `<title>` và toast `403` tiếng Anh.<br>- **Buyer (`/vi`):** Lỗi 404 `/vi/track`, trang `/vi/verify/:docNumber`, badge RFQ/Return (`OPEN`, `QUOTED`, `ACCEPTED`, `pending`), tên tỉnh không dấu (`Ha Noi`, `Hai Duong`), link thông báo RFQ trỏ `/en/orders` thay vì `/vi/orders`, thiếu khoảng trắng ở `"US145,36 US$"`. |
| **UX-02** | **Buyer** | Định dạng tiền tệ không đồng nhất: `$74.00` (en-US) ở catalog/giỏ hàng vs `74,00 US$` / `145,36 US$` (vi-VN) ở checkout/orders; placeholder lọc giá `/vi/catalog` vẫn ghi cứng `(USD)` dù đổi sang `VND`. |
| **UX-03** | **Seller** | Header Seller bị rớt xuống **2 dòng** ở desktop `1280px`; trên mobile `390px` header chiếm tới `333px` (~40% màn hình); bảng `/seller/products` & `/seller/orders` tràn ngang trên mobile; toast góc dưới phải **che khuất nút `Sửa` / `Ẩn`** ở dòng cuối; form Create/Edit sản phẩm **thiếu `<label>`** hiển thị rõ (chỉ có placeholder). |
| **UX-04** | **Admin / Buyer** | Accessibility: input `/admin/login` thiếu `label[for]`/`id`; input số trên Voucher & Affiliate (`0.08`, `10`, `50`) thiếu nhãn giải thích định dạng; modal RFQ trên PDP thiếu `role="dialog"`. |
| **UX-05** | **Seller** | Bảng `/seller/orders` render cả **83 dòng** một lúc (không phân trang); không có nút **Hiện lại (Unarchive)** nhanh trên dòng sản phẩm đã ẩn. |
| **UX-06** | **All** | `GET /api/auth/me` trước khi đăng nhập log 2 request `401` (bình thường về bảo mật, nhưng làm bẩn console); Socket.IO handshake báo `400` khi thiếu cookie Admin. |

---

## 3. Tính năng còn thiếu (so với sàn TMĐT hoàn chỉnh)

### Admin Portal (`/admin`)
1. **Quản lý đơn hàng toàn sàn** (tìm kiếm, lọc, xem chi tiết, override trạng thái/hủy/hoàn tiền — hiện chỉ có modal Drill-Down read-only).
2. **Hàng chờ xử lý Đổi trả / Tranh chấp / Hoàn tiền** (hiện chỉ Operator thấy `/operator/returns`, Admin không có tab giám sát).
3. **Kiểm duyệt sản phẩm & đánh giá/Q&A** (ẩn/duyệt SP vi phạm HS code, xóa review spam).
4. **CRUD Chiến dịch Landing Page / Campaign** (hiện 3 chiến dịch đang hardcode trong `marketing.js`).
5. **Xuất báo cáo BI (CSV / PDF)**.
6. **Chuông cảnh báo / Notification Center cho Admin** (cảnh báo HMAC tamper / bot burst theo thời gian thực ngay trên top bar).
7. **Sửa thuế suất VAT/GST & ngưỡng SLA từng hãng vận chuyển**.

### Seller Center (`/seller`)
1. **Mục Hỏi & Đáp (Q&A Inbox)** + **Phản hồi đánh giá (Review Reply)** + **Xem trước gian hàng công khai**.
2. **Đầy đủ công cụ Fulfillment trên `/seller/orders`:** tìm kiếm, lọc trạng thái/thị trường, phân trang, xem chi tiết người mua/địa chỉ/ghi chú đóng gói, in phiếu đóng gói (Packing Slip), đánh dấu *"Sẵn sàng giao vận"*.
3. **Trình quản lý sản phẩm đầy đủ:** sửa `SKU`, `shortDesc`, `description`, **editor giá sỉ `tierPricing`**, **nhiều ảnh / upload ảnh**, tìm kiếm/lọc/phân trang, nút `Hiện lại` 1 chạm.
4. **Chỉnh sửa hồ sơ xưởng (`workshopBio`, banner, logo, chính sách MOQ)**.
5. **Đối soát tài chính / Payout / Phí sàn**, **Chuông thông báo cho Seller**, **Từ chối RFQ** & hiển thị **tổng giá trị báo giá** (`qty × unitPrice`).

### Buyer Storefront (`/vi`, `/en`)
1. **Luồng "Chốt đơn theo giá RFQ đã chấp nhận"** (từ `ACCEPTED` tạo giỏ/đơn theo `quotedUnitPriceUSD`).
2. **Thư viện nhiều ảnh & zoom** trên trang chi tiết sản phẩm.
3. **Tìm kiếm, tab trạng thái (`Đang giao`, `Đã giao`, `Đã hủy`) & lọc ngày trên `/vi/orders`**.
4. **Đính kèm ảnh bằng chứng** khi gửi Review hoặc yêu cầu Đổi trả / Hoàn tiền.
5. **Checkbox chọn từng món để thanh toán** & **Lưu mua sau (Save for later)** trong giỏ hàng.
6. **Theo dõi xưởng (Follow Workshop)**, **chat trực tiếp 1-1** & **quản lý phương thức thanh toán đã lưu**.

---

## 4. Thứ tự ưu tiên đề xuất cho đợt sửa tiếp theo
1. **Batch 1 (Sửa nhanh tác động lớn):** Fix **BUG-01** (crash Admin), **BUG-02** (RBAC hiện đủ 25 user + nút Khóa), **BUG-03** (tab Q&A + cho Seller preview gian hàng), **BUG-04** (`tierPricing`), **BUG-05** (`reviewCount`), **BUG-06 & BUG-07** (merge Wishlist khi login + dedupe/lọc ID stale trong `localStorage`), **BUG-08** (prefill địa chỉ Checkout), **BUG-09** (URL SEO dùng `CLIENT_URL`).
2. **Batch 2 (Chỉnh đốn BI Charts & UI/i18n):** Fix toàn bộ lỗi cắt/đè **BUG-10, BUG-11**, gán `rating: 0` cho SP mới (**BUG-12**), chuẩn hóa tiếng Việt toàn bộ 3 portal + tiền tệ + nhãn `<label>` form (**UX-01..UX-04**).
3. **Batch 3 (Hoàn thiện năng lực vận hành chuyên sâu):** Seller `/orders` chi tiết + lọc + phân trang, Seller Q&A inbox + profile xưởng + editor `tierPricing`, Buyer RFQ → Checkout, Admin global orders/returns/moderation + export CSV.

---

## 5. Trạng thái khắc phục (Remediation Status — 2026-12-25)

| ID | Trạng thái | File đã sửa / bổ sung | Xác minh |
| :--- | :--- | :--- | :--- |
| **BUG-01** | **Đã khắc phục** | [AdminDashboardPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AdminDashboardPage.jsx) | `try/catch` + toast + safe `Number(... \|\| 0).toLocaleString()` — E2E & Browser PASS |
| **BUG-02** | **Đã khắc phục** | [AdminDashboardPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AdminDashboardPage.jsx) | Bỏ `.slice(0, 15)`, hiển thị đủ 25 tài khoản, lọc role + tìm kiếm + nút **Khóa TK / Mở lại** — Browser PASS |
| **BUG-03** | **Đã khắc phục** | [products.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/products.js), [App.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/App.jsx), [portals.js](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/layouts/portals.js), [SellerQAPanel.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/seller/SellerQAPanel.jsx) | Route `GET /api/products/seller/questions` + trang `/seller/qa` + chế độ xem trước `/vi/workshops/:id` & `/vi/products/:slug` cho Seller — E2E & Browser PASS |
| **BUG-04** | **Đã khắc phục** | [products.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/products.js), [SellerPortalPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/seller/SellerPortalPage.jsx) | Tự tính lại `tierPricing` (`5+` = `0.92x`, `15+` = `0.85x`) khi đổi `priceUSD` + thêm editor `tierPricing` trong form Seller — E2E & Browser PASS |
| **BUG-05** | **Đã khắc phục** | [seedData.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/seed/seedData.js) | Seed 127 document `Review` thật cho đủ 64 sản phẩm và đồng bộ `Product.rating`/`reviewCount` bằng `Review.aggregate` — E2E PASS |
| **BUG-06** | **Đã khắc phục** | [StorefrontContext.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/StorefrontContext.jsx) | Đồng bộ `localStorage.vb_wishlist` lên `POST /api/auth/wishlist/:id` khi khách đăng nhập |
| **BUG-07** | **Đã khắc phục** | [StorefrontContext.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/StorefrontContext.jsx) | Đối soát trực tiếp `vb_cart`, `vb_compare`, `vb_wishlist` theo `_id`/`slug` khi khởi tạo, dedupe theo `slug`, tự loại bỏ ID stale |
| **BUG-08** | **Đã khắc phục** | [CheckoutPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/pages/CheckoutPage.jsx) | Auto-prefill từ `savedAddresses` mặc định hoặc `user.shippingAddress` + hiển thị chip chọn nhanh địa chỉ hồ sơ — Browser PASS |
| **BUG-09** | **Đã khắc phục** | [seo.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/seo.js) | Đổi `BASE_URL` sang `process.env.CLIENT_URL \|\| process.env.PUBLIC_BASE_URL \|\| 'http://localhost:5173'` — E2E `/robots.txt` PASS |
| **BUG-10** | **Đã khắc phục** | [AdminDashboardPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AdminDashboardPage.jsx) | Dynamic Y-axis max cho Chart 2 (`Ship/Đơn %` 0%–110%, hết cắt cột) — Browser PASS |
| **BUG-11** | **Đã khắc phục** | [AdminDashboardPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AdminDashboardPage.jsx), [BiExtraCharts.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/BiExtraCharts.jsx), [worldMap.js](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/utils/worldMap.js), [index.css](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/index.css) | Hết đè legend Chart 3, khôi phục tooltip thật Chart 4/5, loại bỏ đường wrap antimeridian World Map, bỏ literal backtick `totalLocal`, chỉnh Funnel & Audit Log `Time`, sửa lỗi sidebar Admin `15.5rem` xếp dọc không tràn — Browser PASS (`1280×800`) |
| **BUG-12** | **Đã khắc phục** | [Product.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/models/Product.js) | Mặc định `rating: 0, reviewCount: 0` cho sản phẩm mới — E2E PASS |
| **BUG-13** | **Đã khắc phục** | [SellerPortalPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/seller/SellerPortalPage.jsx) | Tách rõ SP đang bán vs đang ẩn, đơn hợp lệ vs đã hủy, định dạng doanh thu 2 chữ số thập phân (`$5,005.20`) — Browser PASS |
| **BUG-14** | **Đã khắc phục** | [AdminDashboardPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AdminDashboardPage.jsx) | Vô hiệu hóa nút `Hoàn tất` cho email `clicked`, hỗ trợ phím `Escape` đóng modal HTML/Drill-Down — Browser PASS |
| **BUG-15** | **Đã khắc phục** | [AdminDashboardPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AdminDashboardPage.jsx) | Cột `VAT/GST (%)` cho phép Admin chỉnh sửa trực tiếp — Browser PASS |
| **BUG-16** | **Đã khắc phục** | [landedCostService.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/services/landedCostService.js), [orders.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/orders.js), [CheckoutPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/pages/CheckoutPage.jsx), [OrdersPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/pages/OrdersPage.jsx) | Nút **Thanh toán theo giá sỉ đã chốt** → `/checkout?inquiryId=...` và ghi đè `unitPriceUSD` phía server từ RFQ đã `accepted` — E2E (`$42.50`) & Browser PASS |
| **BUG-17** | **Ghi nhận (bởi thiết kế)** | Cookie jar cùng origin `localhost:5173` | Khi demo nhiều role cùng lúc trên local, dùng profile/cửa sổ ẩn danh riêng; QA đã chạy tuần tự & sign-out sạch |
| **BUG-18** | **Đã khắc phục** | [seedData.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/seed/seedData.js) | Ghép đúng sản phẩm → xưởng theo tỉnh/từ khóa địa lý và tạo `workshopBio` song ngữ riêng cho đủ 8 xưởng |
| **UX-01** | **Đã khắc phục** | [inquiries.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/inquiries.js), [TrackOrderPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/pages/TrackOrderPage.jsx), [VerifyDocumentPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/documents/VerifyDocumentPage.jsx), [SellerPortalPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/seller/SellerPortalPage.jsx), [SellerInquiriesPanel.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/seller/SellerInquiriesPanel.jsx), [OrdersPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/pages/OrdersPage.jsx) | Việt hóa trạng thái đơn/RFQ/đổi trả, lỗi 404 `/vi/track`, trang `/vi/verify/:docNumber`, đổi link thông báo RFQ về `/vi/orders` — Browser PASS |
| **UX-02** | **Đã khắc phục** | [CatalogPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/pages/CatalogPage.jsx) | Bổ sung `aria-label` rõ USD và ghi chú bộ lọc giá tính theo USD gốc khi đổi sang tiền tệ khác |
| **UX-03** | **Đã khắc phục** | [NoticeContext.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/context/NoticeContext.jsx), [index.css](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/index.css), [SellerPortalPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/seller/SellerPortalPage.jsx) | Đưa toast lên `top-5 right-5`, thu gọn header ngang Seller/Operator, thêm `<label>` cho 18/18 trường form sản phẩm — Browser PASS |
| **UX-04** | **Đã khắc phục** | [AuthPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/auth/AuthPage.jsx), [VoucherManagerPanel.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/VoucherManagerPanel.jsx), [AffiliateManagerPanel.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AffiliateManagerPanel.jsx), [ProductDetailPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/storefront/pages/ProductDetailPage.jsx) | Gắn `id`/`htmlFor` đầy đủ, nhãn định dạng `Hoa hồng (0.08 = 8%)`, `role="dialog" aria-modal="true"` trên modal RFQ — Browser PASS |
| **UX-05** | **Đã khắc phục** | [SellerPortalPage.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/seller/SellerPortalPage.jsx) | Thêm phân trang 15 đơn/trang, tìm kiếm/lọc, modal **Phiếu đóng gói (Packing Slip)** in được & nút **Hiện lại** 1 chạm cho SP ẩn — Browser PASS |

### Tính năng bổ sung chính trong đợt này
- **Admin:** Trang `/admin/operations` ([AdminOperationsPanel.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/admin/AdminOperationsPanel.jsx)) quản lý toàn bộ đơn hàng toàn sàn (search/filter/PDF) + tab xử lý Đổi trả/Hoàn tiền; nút **Xuất CSV** BI; chuông `NotificationBell` trên top bar; mở rộng `GET /api/orders` cho `admin`; sửa VAT/GST và khóa/mở khóa tài khoản RBAC.
- **Seller:** Trang `/seller/qa` ([SellerQAPanel.jsx](file:///c:/Users/bangn/Music/Ecommerce/frontend/src/features/seller/SellerQAPanel.jsx)) trả lời Q&A; trình sửa `workshopBio` song ngữ (đã expose trong `sanitizeUser` tại [auth.js](file:///c:/Users/bangn/Music/Ecommerce/backend/src/routes/auth.js)); form SP đầy đủ `shortDesc`/`description`/nhiều ảnh/`tierPricing`; nút **Xem trước gian hàng**; từ chối RFQ (`PATCH /api/inquiries/:id/decline`) + tính tổng giá trị báo giá; modal **Phiếu đóng gói** in ấn trên `/seller/orders`.
- **Buyer:** Tìm kiếm & tab lọc trạng thái trên `/vi/orders`; chuyển trực tiếp RFQ `accepted` → `/checkout?inquiryId=...`; tự động điền địa chỉ mặc định từ hồ sơ & đồng bộ Wishlist khách khi đăng nhập.

> **Ghi chú hạng mục dài hạn (chưa triển khai trong phạm vi bug-fix này):** Upload file ảnh nhị phân trực tiếp (hiện hỗ trợ nhiều URL ảnh), CRUD Landing Page Campaign động, chat 1-1 realtime Buyer–Seller, đối soát payout/phí sàn chi tiết, và kiểm duyệt SP/review chuyên sâu cho Admin.
