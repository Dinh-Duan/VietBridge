# VietBridge Export

**Đề tài số 5 · Nền tảng TMĐT xuất khẩu vi mô xuyên biên giới (Cross-border Micro-export)**
**Môn học · Thương mại điện tử (ECOM430984)**
**Ngày rà soát · 01/01/2027**

## 1. Giới thiệu đề tài

VietBridge Export kết nối các xưởng và làng nghề Việt Nam với khách quốc tế mua lẻ và tiểu thương đặt lô nhỏ (Micro-B2B). Bài toán là giúp người mua biết trước tổng chi phí ước tính (Landed Cost) theo thị trường, đồng thời hỗ trợ xưởng, vận hành và quản trị xử lý trọn vòng đời đơn xuất khẩu, chứng từ hải quan, đổi trả, đối soát tài chính và phân tích kinh doanh.

| Thành phần | Phạm vi triển khai thực tế của VietBridge Export |
| --- | --- |
| Mô hình TMĐT | Marketplace xuất khẩu B2C + Micro-B2B (giá sỉ theo bậc số lượng và báo giá thương lượng RFQ → Checkout). |
| Khách hàng mục tiêu | Khách quốc tế mua thủ công mỹ nghệ mây tre đan (`4602.12`), gốm sứ Bát Tràng/Chu Đậu (`6912.00`), cà phê/trà (`0901.21`, `0902.10`), lụa/thổ cẩm (`6214.10`). |
| Chuỗi giá trị | Thu hút qua SEO quốc tế, chiến dịch UTM hoặc Affiliate → xem sản phẩm/so sánh/nhắn tin xưởng/xin RFQ → báo giá Landed Cost → checkout có phục hồi lỗi → đóng gói từng xưởng → thông quan & vận chuyển → hậu mãi (đánh giá, đổi trả/hoàn tiền) → đối soát tài chính & duyệt Payout → phân tích BI. |
| Dịch vụ tích hợp | Báo giá quốc tế 12 thị trường / 4 hãng vận chuyển / 11 đồng tiền, thanh toán mô phỏng HMAC + VietQR, chứng từ PDF 2 trang ký số RSA-2048/QR/Code128, bản đồ hành trình `RouteMap`, gợi ý tối ưu nấc 0,5 kg, chat 1-1 realtime Socket.IO, tải ảnh bằng chứng & Lightbox. |
| Tiếp thị số | SEO quốc tế (`hreflang`, canonical, OG, JSON-LD `Product` + `AggregateRating`, sitemap, robots.txt), 3 landing page UTM, quản trị Voucher & Affiliate (kèm phát hiện click ảo), lập lịch email theo múi giờ (Luxon + DB scheduler). |
| Trực quan hóa | Dashboard BI 8 biểu đồ ECharts (bản đồ thế giới lọc chéo, phí ship vs bỏ giỏ theo cửa sổ 30 phút, thông quan/vận chuyển thực đo vs ước tính & SLA, xu hướng doanh thu, kênh UTM, cơ cấu tiền tệ, phễu chuyển đổi, heatmap email theo múi giờ) và Giám sát an toàn vận hành. |

## 2. Tổng quan lý thuyết, quy ước nghiệp vụ và chỉ số

- **Landed Cost** ([landedCostService.js](../backend/src/services/landedCostService.js)): tính từ giá theo bậc sỉ hoặc đơn giá RFQ đã `accepted`, trọng lượng tính cước = `max(cân thực, (D×R×C)/5000)` làm tròn lên bậc `0,5 kg`, cước 4 hãng (DHL, FedEx, UPS, EMS), thuế nhập khẩu theo đầu mã HS & ngưỡng De Minimis, VAT/GST, voucher và điều kiện DDP (thu trước thuế ước tính) hoặc DAP (hiển thị nhưng không cộng vào tổng thanh toán ngay).
- **Tỷ lệ bỏ giỏ hàng theo phiên** ([analyticsService.js](../backend/src/services/analyticsService.js)): sử dụng cửa sổ bất hoạt mặc định **30 phút** (`ABANDONMENT_WINDOW_MINUTES=30`, cấu hình được). Hệ thống liên kết tất cả sự kiện `add_to_cart`, `begin_checkout`, `cart_abandoned`, `purchase` (đã loại bot, không gộp phiên khuyết/ẩn danh) theo `sessionId` **trước** khi áp bộ lọc thị trường/danh mục/UTM theo quy tắc gán ý định cuối (*last-intent attribution*). Phiên có `purchase` được tính đã mua (kể cả từng rời trang rồi quay lại mua); phiên không mua quá 30 phút tính bỏ giỏ; phiên chưa quá 30 phút và chưa mua bị **loại khỏi cả tử lẫn mẫu**. Tỷ lệ cước/đơn được tính trên cùng tập phiên có báo giá hợp lệ và tách biệt rõ trạng thái không có dữ liệu (`null`) với `0%`.
- **Thời gian thông quan và vận chuyển thực đo** ([analyticsService.js](../backend/src/services/analyticsService.js)): đo nghiêm ngặt từ mốc `customs_clearance → cleared` (thông quan thực đo) và `in_transit → delivered` (vận chuyển thực đo) theo thứ tự thời gian hợp lệ, **không lấy `paid` làm mốc thay thế** và không ghi đè giá trị ước tính lúc báo giá. Dashboard tách riêng số liệu thực đo (kèm cỡ mẫu `n`), ước tính báo giá và mục tiêu SLA.
- **Quy ước đối soát & hoàn tiền mô phỏng** ([settlementService.js](../backend/src/services/settlementService.js)):
  - Phí sàn chuẩn `8%` tính trên doanh thu hàng hóa (`lineTotalUSD`) của từng xưởng cho các đơn `delivered`; hoa hồng KOL/Affiliate phân bổ theo tỷ trọng doanh thu xưởng bằng thuật toán phần dư lớn nhất theo đơn vị **cent** (số nguyên).
  - Yêu cầu đổi trả hỗ trợ cả cấp đơn lẫn chọn từng sản phẩm/xưởng lỗi (`claimedItems`), giới hạn hạn khiếu nại sau giao (`RETURN_WINDOW_DAYS`, mặc định 14 ngày) và cho phép xưởng phản biện/nộp bằng chứng tại `/seller/returns` trước khi Operator/Admin chốt lỗi (`faultParty`), hướng xử lý tồn kho (`inventoryDisposition`) và số tiền thực hoàn (`refundedAmountUSD`, hỗ trợ hoàn một phần, tổng cộng dồn không vượt `order.totalUSD`). Khi còn khiếu nại `pending`/`approved`, hệ thống tạm phong tỏa khoản ước tính (`disputeHoldUSD`) khỏi số dư rút an toàn (`safeWithdrawableUSD`). Khoản thực hoàn được phân bổ theo tỷ lệ lên phần hàng, ship và thuế thực thu; sàn chịu phần ship/thuế và tài trợ voucher; phí sàn và phần affiliate khấu trừ của xưởng được giảm theo tỷ lệ tương ứng, khớp tuyệt đối đến từng cent.
  - Nếu hoàn tiền phát sinh sau khi xưởng đã rút số dư dẫn tới âm tạm thời, hệ thống hiển thị khoản cần bù trừ (`deficitUSD`) và tự động bù trừ vào doanh thu quyết toán tiếp theo; đồng thời kiểm tra lại số dư khả dụng trước khi Admin duyệt chi hoặc xác nhận chuyển khoản.

## 3. Phân tích và thiết kế hệ thống

### Kiến trúc

```mermaid
flowchart LR
    U["Buyer, Seller, Operator, Admin"] --> C["React 18 + Vite 6 + Tailwind + ECharts Core"]
    C -->|REST + HttpOnly JWT/Refresh| A["Express / Node.js ESM (16 route modules)"]
    A -->|Mongoose (22 models)| D["MongoDB / In-Memory MongoDB"]
    A -->|Live FX + cache 6h + fallback| F["ExchangeRate-API"]
    A -->|SSR SEO hreflang / JSON-LD / sitemap| C
    A -->|Socket.IO Realtime| B["Chat 1-1 & Admin BI Monitor"]
```

| Khu vực | Thành phần chính |
| --- | --- |
| Frontend (`frontend/src/`) | [App.jsx](../frontend/src/App.jsx) khai báo toàn bộ tuyến công khai và 3 cổng nội bộ lazy-load. [StorefrontContext.jsx](../frontend/src/features/storefront/StorefrontContext.jsx) quản lý ngôn ngữ, tiền tệ, giỏ chọn món + lưu mua sau, wishlist, so sánh, UTM, affiliate ref và event tracking. [EChartBox.jsx](../frontend/src/components/EChartBox.jsx) và [AdminChart.jsx](../frontend/src/features/admin/AdminChart.jsx) tải có chọn lọc `echarts/core` theo từng tính năng cho 8 biểu đồ BI và `RouteMap`. |
| Backend (`backend/src/`) | [index.js](../backend/src/index.js) khởi tạo Express, 16 nhóm REST routes, Socket.IO, MongoDB, seed tự động khi trống, startup recovery cho đơn chưa xong chứng từ/email và `emailScheduler`. Các service nghiệp vụ gồm `landedCostService`, `documentService`, `checkoutRecoveryService`, `settlementService`, `analyticsService`, `emailService`, `exchangeRateService`, `paymentService`, `notificationService`, `auditService`, `realtimeService`. |
| Dữ liệu & Kiểm thử | **22 Mongoose models** trong `backend/src/models/`, **16 route modules** trong `backend/src/routes/`, [seedData.js](../backend/src/seed/seedData.js) (**64 SKU cố định với 64 ảnh riêng biệt**), cùng 9 bộ kiểm thử tự động: [verify_e2e.mjs](../scripts/verify_e2e.mjs), [test_checkout_recovery.mjs](../scripts/test_checkout_recovery.mjs), [test_settlement_payouts.mjs](../scripts/test_settlement_payouts.mjs), [test_analytics_kpis.mjs](../scripts/test_analytics_kpis.mjs), [test_order_queue_pagination.mjs](../scripts/test_order_queue_pagination.mjs), [test_order_lifecycle.mjs](../scripts/test_order_lifecycle.mjs), [test_seller_disputes_and_hardening.mjs](../scripts/test_seller_disputes_and_hardening.mjs), [test_business_logic_hardening.mjs](../scripts/test_business_logic_hardening.mjs) và [test_user_features_and_logic.mjs](../scripts/test_user_features_and_logic.mjs). |

### Vai trò và nghiệp vụ (4 vai trò)

| Vai trò | Cổng vào | Nghiệp vụ triển khai |
| --- | --- | --- |
| Khách vãng lai & `customer` | `/vi`, `/en`, `/vi/auth` | Tìm kiếm autocomplete, lọc đa chiều, so sánh, wishlist, theo dõi xưởng, chat 1-1 realtime, đánh giá kèm ảnh & lọc sao, yêu cầu báo giá sỉ RFQ → checkout theo giá chốt, giỏ chọn từng món/phân loại + lưu mua sau, quản lý hồ sơ & sổ địa chỉ (thêm/sửa/xóa/mặc định), thanh toán thẻ quốc tế / VietQR động (có validate định dạng thẻ, nút sao chép nhanh, chấp thuận điều kiện giao dịch và phục hồi chứng từ), theo dõi đơn & xác minh QR công khai, xác nhận nhận hàng có hộp thoại xác nhận, gửi đổi trả/hoàn tiền kèm ảnh bằng chứng. |
| `seller` | `/seller/login` | 8 mục quản trị + trang Hồ sơ riêng (`/seller/profile` chứa branding xưởng: banner, logo, bio song ngữ, chính sách MOQ và hồ sơ xưởng đã duyệt), Sản phẩm (upload ảnh, biến thể, `tierPricing`, tồn kho, ẩn/hiện lại), Voucher xưởng, Đơn hàng (tiến độ đóng gói từng xưởng trên đơn nhiều xưởng, in Packing Slip), Khiếu nại đổi trả (`/seller/returns` — xem khiếu nại liên quan & gửi phản biện/bằng chứng), Tin nhắn 1-1, Báo giá RFQ (báo giá/từ chối), Phản hồi đánh giá & Hỏi đáp sản phẩm, Tài chính & Đối soát (sổ chi tiết khấu trừ hoàn tiền, khoản phong tỏa tranh chấp, tạo yêu cầu rút tiền), phân trang thống nhất trên toàn bộ bảng dữ liệu. |
| `operator` | `/operator/login` | Quản lý hàng đợi đơn xuất khẩu & thông quan (phân trang thống nhất), theo dõi tiến độ đóng gói nhiều xưởng (bị chặn nhảy cóc sang `packed`+ khi còn thiếu xưởng, chặn mở lại đơn `delivered`/`cancelled`), xử lý yêu cầu đổi trả & xác nhận số tiền thực hoàn (`refundedAmountUSD`), xác minh chứng từ RSA, trang Hồ sơ nhân sự vận hành (`/operator/profile`). |
| `admin` | `/admin/login` | Dashboard BI 8 biểu đồ lọc chéo + Drill-Down + xuất CSV + Giám sát an toàn thời gian thực; Vận hành & Đối soát (Đơn hàng toàn sàn, Đổi trả/Hoàn tiền, hàng đợi duyệt **Đối soát & Rút tiền** theo trạng thái `pending → approved → paid/rejected`, Kiểm duyệt hồ sơ Seller/Operator & sản phẩm/đánh giá); Tiếp thị (Email theo múi giờ, Voucher, Affiliate + chống click ảo); Cấu hình (Tỷ giá hối đoái, Thuế/De Minimis/VAT, quản trị tài khoản & phân quyền có xác nhận thao tác); trang Hồ sơ quản trị (`/admin/profile`) và phân trang đồng bộ mọi bảng dữ liệu. |

### Mô hình MongoDB (22 models)

- **Người dùng, Xác thực & Hồ sơ đối tác (3):** `User`, `RefreshToken` (lưu hash SHA-256, hỗ trợ xoay vòng và thu hồi), `WorkshopApplication` (hồ sơ đăng ký Seller/Operator chờ Admin xét duyệt theo checklist 4 tiêu chí).
- **Danh mục & Tương tác cửa hàng (5):** `Product` (hỗ trợ biến thể `variants`, giá bậc sỉ `tierPricing`, `compareAtPriceUSD`), `Review` (có ảnh, helpful vote, `sellerReply`), `ProductQuestion` (hỏi đáp sản phẩm Q&A), `WholesaleInquiry`, `Notification`.
- **Chat 1-1 Realtime (2):** `Conversation`, `DirectMessage` (có đính kèm thẻ sản phẩm).
- **Đơn hàng, Chứng từ & Hậu mãi (4):** `Order` (lưu `readySellerIds`, `postCheckout`, `idempotencyKey`, snapshot items, timeline, payment, UTM, affiliate), `CustomsDocument` (hash SHA-256 + chữ ký RSA-2048), `ReturnRequest` (tách `requestedRefundUSD` và `refundedAmountUSD`), `PayoutRequest`.
- **Cấu hình giá & Tiếp thị (6):** `CountryConfig`, `ExchangeRate`, `Voucher`, `EmailCampaign`, `AffiliatePartner`, `AffiliateClick`.
- **Phân tích & An toàn (2):** `EventLog`, `AuditLog`.

## 4. Các cơ chế toàn vẹn, bảo mật và ranh giới mô phỏng

### Cơ chế toàn vẹn & phục hồi đã triển khai
1. **Đóng gói đơn nhiều xưởng nguyên tử** ([orders.js](../backend/src/routes/orders.js)): dùng `readySellerIds` và `findOneAndUpdate` có điều kiện kèm thử lại hữu hạn; chỉ chuyển `packed` khi đủ toàn bộ xưởng duy nhất trong đơn; chặn bấm lặp (`400 ALREADY_MARKED_READY` kể cả ngay sau khi hoàn tất đóng gói), chặn xưởng ngoài đơn (`403`), chặn Ops nhảy cóc hoặc mở lại trạng thái cuối (`400 WORKSHOPS_NOT_ALL_READY` / `INVALID_STATUS_TRANSITION`).
2. **Checkout bền vững & phục hồi sau lỗi** ([checkoutRecoveryService.js](../backend/src/services/checkoutRecoveryService.js)): hoàn lại kho và lượt voucher nếu lỗi xảy ra trước khi lưu đơn; kiểm tra giới hạn `usedCount < maxUses` nguyên tử; nếu lỗi ký chứng từ/liên kết chứng từ/lên lịch email xảy ra sau khi đã lưu đơn thì vẫn trả HTTP `201` kèm `postCheckoutStatus.needsRetry=true` và giao diện hiện *"Đang tạo chứng từ"* kèm nút tải lại trạng thái; phục hồi idempotent khi replay cùng `idempotencyKey`, khi gọi `POST /api/orders/:id/retry-post-actions`, khi khởi động server và định kỳ mỗi 60 giây.
3. **Chống hoàn kho/hoàn tiền/rút tiền trùng lặp**: hủy đơn bằng cập nhật có điều kiện `status: { $nin: ['cancelled', 'delivered'] }`; hoàn tiền và rút tiền dùng khóa tuần tự theo khóa nghiệp vụ kết hợp cập nhật có điều kiện theo trạng thái.
4. **Bảo mật dữ liệu & phân quyền**: bcrypt, JWT + Refresh Token rotation (HttpOnly cookie), RBAC server-side, Helmet, rate-limit, CSRF origin check, NoSQL/XSS sanitize, không ghi secret hoặc số tài khoản ngân hàng đầy đủ vào audit log, `.gitignore` bảo vệ `backend/.env`, `backend/.keys/` và `backend/uploads/`.

### Ranh giới mô phỏng (minh bạch cho báo cáo & bảo vệ)
- **Thanh toán & chuyển khoản Payout:** Thanh toán thẻ (`stripe_sandbox`), VietQR và trạng thái chuyển khoản rút tiền (`paid`) được mô phỏng nội bộ nhằm chứng minh luồng toàn vẹn HMAC, đối soát và sổ cái; không kết nối cổng thu tiền hay chuyển khoản ngân hàng thật.
- **Email theo múi giờ:** Hệ thống tính giờ địa phương → UTC thật bằng `luxon`, lưu lịch và chạy `emailScheduler` chuyển `scheduled → sent` trong MongoDB + phát sự kiện Socket.IO; chưa kết nối máy chủ SMTP gửi vào hộp thư thực tế.
- **Lưu trữ ảnh tải lên:** Ảnh review, bằng chứng đổi trả, sản phẩm và branding xưởng được lưu trên đĩa local (`backend/uploads/`) qua `multer` (kiểm tra MIME và giới hạn 3 MB/ảnh, tối đa 4 ảnh/lần); khi triển khai production stateless cần thay bằng object storage (S3/R2).
- **Dữ liệu & Tỷ giá:** Cơ sở dữ liệu mặc định dùng bộ dữ liệu seed minh họa (`64` sản phẩm, `450` đơn, `4.925` event, `120` email, `127` review...). Tỷ giá gọi `open.er-api.com` (Live API, cache 6 giờ) và tự chuyển sang bảng tỷ giá dự phòng nếu mạng không truy cập được API ngoài. Trong lần kiểm thử ngày `31/12/2026`, API tỷ giá live hoạt động bình thường (`open.er-api.com`, `1 USD ≈ 25.954 VND`).

## 5. Kết quả kiểm thử, hiệu năng và nghiệm thu (`01/01/2027`)

Tóm tắt các kết quả kiểm thử thực đo:

- **Kiểm tra cú pháp (`node --check`):** `0` lỗi trên toàn bộ `backend/src/**/*.js` và `scripts/*.mjs`.
- **Kiểm thử tự động trên DB in-memory độc lập (9/9 bộ kiểm thử PASS 100%, 0 bỏ qua):**
  - `scripts/verify_e2e.mjs`: **186/186 PASS** (bao gồm xác minh đủ 64/64 SKU active có ảnh đại diện duy nhất và truy cập được, Auth, Storefront, RFQ, Checkout, PDF/RSA, Multi-seller, Chat, Payouts, BI, SEO).
  - `scripts/test_checkout_recovery.mjs`: **35/35 PASS** (tiêm lỗi trước lưu đơn, ngay sau lưu đơn, ký/liên kết chứng từ, lập lịch email, gửi trùng đồng thời, hủy đồng thời Buyer + Ops).
  - `scripts/test_settlement_payouts.mjs`: **30/30 PASS** (toán học chính xác đến cent trên ví dụ 2 xưởng `$60/$40`, hoàn 25%, hoàn toàn bộ, tiền lẻ + affiliate, cạnh tranh rút tiền/duyệt payout, hoàn tiền giữa lúc duyệt và chi).
  - `scripts/test_analytics_kpis.mjs`: **26/26 PASS** (cửa sổ bỏ giỏ 30 phút, loại phiên đang hoạt động, đổi thị trường giữa phiên, không gộp session khuyết, đo mốc timeline thực tế, phân biệt không có mẫu `null` với `0%`).
  - `scripts/test_order_queue_pagination.mjs`: **PASS** (phân trang & lọc 450 đơn hàng cho cả `operator` và `admin`).
  - `scripts/test_order_lifecycle.mjs`: **29/29 PASS** (hủy đơn, thu hồi nhiều xưởng, hoàn tiền, phục hồi, tồn kho, xác minh đánh giá sau giao hàng và RFQ).
  - `scripts/test_seller_disputes_and_hardening.mjs`: **21/21 PASS** (khiếu nại đa xưởng, phản biện xưởng, phong tỏa rút tiền, RFQ TOCTOU, chat >120 tin, kiểm tra magic-byte ảnh).
  - `scripts/test_business_logic_hardening.mjs`: **23/23 PASS** (đối soát, voucher, phân quyền, kiểm duyệt sản phẩm/đánh giá, batch `by-ids` và BI drill-down).
  - `scripts/test_user_features_and_logic.mjs`: **39/39 PASS** (biến thể sản phẩm, voucher xưởng, tối ưu cân nặng, Q&A sản phẩm, đăng ký/duyệt Seller & Operator, kiểm soát RFQ và hoàn trả đổi hàng).
- **Tối ưu tài nguyên & bundle frontend (`npm.cmd run build`):**
  - Toàn bộ 28 ảnh sản phẩm cục bộ (`frontend/public/images/products/*.jpg`) được nén tối ưu progressive JPEG (tối đa `1000px`), giảm tổng dung lượng từ `19,71 MB` xuống `4,09 MB` (**giảm 79,2%**) để cải thiện LCP / Lighthouse Performance.
  - Chunk khởi tạo `index`: `288,49 kB` minify (`91,33 kB` gzip).
  - Chunk ECharts core (`echarts/core`, lazy-load): `424,23 kB` minify (`143,78 kB` gzip); `worldMap` (lazy-load): `159,53 kB` minify (`56,39 kB` gzip).
- **Kiểm thử trình duyệt xuyên suốt trên bản build Express (`http://localhost:5080`):**
  - Dùng cùng một mã đơn **`VB-2026-8147`** (chứng từ **`INV-2026-8147`**, 2 bộ ấm trà gốm Bát Tràng đi Nhật Bản bằng JPY, áp mã `JPTEA10`, nguồn UTM `pinterest`): Buyer đặt đơn (mở `RouteMap` trước khi vào Admin, xác minh QR `HỢP LỆ`) → Seller Bát Tràng xác nhận `Sẵn sàng giao` & tạo yêu cầu rút `$25` → Operator đi đủ 4 mốc `customs_clearance → cleared → in_transit → delivered` → Admin BI hiển thị đủ **8/8** biểu đồ ECharts (**0** lỗi console), lọc chéo `JP + pinterest` tìm đúng `VB-2026-8147` trong Drill-Down, duyệt và chuyển khoản `$25` tại tab **Đối soát & Rút tiền** (bền vững sau reload, responsive mobile `390×844` sạch).
- **Giới hạn chưa đo được trong phiên này:** Chưa đo điểm Lighthouse Mobile do máy cục bộ chưa cài sẵn CLI `lighthouse`; cần bổ sung ảnh chụp Lighthouse và video demo HD khi đóng gói hồ sơ nộp cuối cùng.

## 6. Cách chạy và kịch bản demo (Windows PowerShell)

```powershell
# 1. Build frontend & chạy bản production-like qua Express (khuyên dùng khi bảo vệ)
npm.cmd run build
$env:USE_MEMORY_DB = 'true'   # Bỏ dòng này nếu muốn dùng MongoDB cài sẵn theo backend/.env
$env:PORT = '5000'
$env:CLIENT_URL = 'http://localhost:5000'
$env:PUBLIC_BASE_URL = 'http://localhost:5000'
npm.cmd start

# 2. Chạy chế độ phát triển (Vite 5173 + Express 5000)
npm.cmd run dev
```

**Kịch bản bảo vệ 5 phút (dùng cửa sổ trình duyệt / profile riêng cho từng vai trò do cùng origin dùng chung cookie):**
1. **Buyer:** Mở `/en/campaigns/jp-artisan-ceramics?utm_source=pinterest&utm_medium=social&utm_campaign=apac_specialty` → đổi VI/EN & JPY/USD → chọn sản phẩm gốm Bát Tràng (SL 2) → đăng nhập Buyer → vào `/vi/checkout` mở `RouteMap`, so sánh DHL/EMS và DDP/DAP, áp `JPTEA10`, thanh toán sandbox → ghi mã đơn & mở trang xác minh QR RSA `HỢP LỆ`.
2. **Seller:** Đăng nhập xưởng Bát Tràng tại `/seller/login` → vào `/seller/orders` bấm **Sẵn sàng giao** → mở `/seller/finance` xem sổ khấu trừ hoàn tiền và tạo yêu cầu rút `$25`.
3. **Operator:** Đăng nhập `/operator/login` → tìm mã đơn → cập nhật lần lượt `customs_clearance → cleared → in_transit → delivered` → mở `/operator/returns` minh họa nhập số tiền thực hoàn.
4. **Admin:** Đăng nhập `/admin/login` → trình bày 8 biểu đồ BI, lọc chéo `JP` + `pinterest` và mở Drill-Down chỉ đúng mã đơn vừa đặt → sang `/admin/operations` mở tab **Đối soát & Rút tiền** để duyệt chi và đánh dấu đã chuyển khoản `$25` → mở `/admin/settings` trình bày cấu hình tỷ giá, thuế/De Minimis và phân quyền tài khoản.
