# VietBridge Export

**VietBridge Export — Nền tảng thương mại điện tử xuất khẩu vi mô xuyên biên giới (Cross-border Micro-export)**

Hệ thống kết nối các xưởng và làng nghề Việt Nam với khách quốc tế mua lẻ (B2C) và tiểu thương đặt lô nhỏ (Micro-B2B): người mua biết trước tổng chi phí ước tính (**Landed Cost**) theo từng thị trường, còn xưởng, vận hành và quản trị xử lý trọn vòng đời đơn xuất khẩu, chứng từ hải quan ký số, hậu mãi, đối soát tài chính và phân tích BI trên cùng một nền tảng.

## Mục lục

- [Vấn đề và cách tiếp cận](#vấn-đề-và-cách-tiếp-cận)
- [Tính năng chính](#tính-năng-chính)
- [Kiến trúc](#kiến-trúc)
- [Công nghệ](#công-nghệ)
- [Khởi chạy nhanh](#khởi-chạy-nhanh)
- [Phát triển và kiểm thử](#phát-triển-và-kiểm-thử)
- [Cấu trúc repository](#cấu-trúc-repository)
- [Tài liệu](#tài-liệu)
- [Nhóm thực hiện](#nhóm-thực-hiện)

## Vấn đề và cách tiếp cận

Xuất khẩu vi mô từ làng nghề Việt Nam ra thị trường quốc tế thường vướng ba điểm nghẽn: người mua không ước lượng được phí ship và thuế nhập khẩu trước khi thanh toán, đơn gộp nhiều xưởng khó đồng bộ đóng gói và chứng từ hải quan, và đội vận hành thiếu dữ liệu thực đo để đối soát tài chính lẫn tối ưu chuyển đổi. VietBridge Export tách hệ thống thành bốn lớp nghiệp vụ rõ ràng:

| Lớp nghiệp vụ | Giải quyết bài toán | Cách triển khai |
| --- | --- | --- |
| **Storefront & Landed Cost** | Minh bạch tổng chi phí giao hàng xuyên biên giới | Báo giá theo 12 thị trường, 11 đồng tiền, 4 hãng vận chuyển, trọng lượng quy đổi bậc 0,5 kg, mã HS, ngưỡng De Minimis và DDP/DAP |
| **Fulfillment & Chứng từ** | Đồng bộ nhiều xưởng và chuẩn hóa hồ sơ hải quan | Đóng gói nguyên tử từng xưởng (`readySellerIds`), xuất Commercial Invoice & Packing List PDF ký số RSA-2048 kèm QR xác minh |
| **Hậu mãi & Đối soát** | Minh bạch hoàn tiền, phí sàn và chi trả cho xưởng | Phân bổ phí sàn 8%, hoa hồng Affiliate và hoàn tiền một phần/toàn bộ chính xác đến đơn vị cent; duyệt Payout theo quy trình |
| **Tiếp thị & BI** | Đo lường hiệu quả kênh bán và chất lượng vận chuyển | SEO quốc tế (SSR `hreflang`/JSON-LD), UTM, Affiliate chống click ảo, email theo múi giờ và 8 biểu đồ ECharts lọc chéo |

Hệ thống bao phủ trọn chuỗi giá trị: **Thu hút (SEO / UTM / Affiliate) → Khám phá & Thương lượng (Chat 1-1 / RFQ) → Báo giá Landed Cost → Checkout phục hồi lỗi → Đóng gói đa xưởng & Thông quan → Hậu mãi & Đổi trả → Đối soát & Payout → Phân tích BI**.

## Tính năng chính

- **Cửa hàng song ngữ & đa tiền tệ:** Hỗ trợ giao diện VI/EN (`/vi`, `/en`) và 11 đồng tiền (`USD`, `VND`, `EUR`, `GBP`, `JPY`, `AUD`, `CAD`, `SGD`, `KRW`, `CHF`, `AED`) lấy tỷ giá từ `open.er-api.com` (cache 6 giờ, tự chuyển bảng dự phòng khi ngoại tuyến).
- **Bán lẻ & Bán sỉ vi mô (Micro-B2B):** Tìm kiếm autocomplete, lọc đa chiều, so sánh sản phẩm, wishlist, hồ sơ xưởng, đánh giá kèm ảnh, giá bậc sỉ (`tierPricing`), chat 1-1 realtime qua Socket.IO và luồng báo giá thương lượng **RFQ → Checkout**.
- **Động cơ tính Landed Cost & Bản đồ hành trình:** Tính cước cho 12 thị trường và 4 hãng (`DHL`, `FedEx`, `UPS`, `EMS`) theo `max(cân thực, (D×R×C)/5000)` làm tròn bậc `0,5 kg`, thuế nhập khẩu theo đầu mã HS, ngưỡng De Minimis, VAT/GST, voucher, tùy chọn **DDP/DAP** và bản đồ tuyến vận chuyển `RouteMap`.
- **Thanh toán mô phỏng & Chứng từ hải quan ký số:** Hỗ trợ cổng thẻ sandbox ký HMAC và VietQR; xuất bộ PDF 2 trang (Commercial Invoice & Packing List) có mã vạch Code128, mã QR và chữ ký số **RSA-2048** xác minh công khai tại `/verify`.
- **Vận hành đơn nhiều xưởng & Hậu mãi:** Từng xưởng xác nhận sẵn sàng giao độc lập; Operator theo dõi thông quan (`customs_clearance → cleared → in_transit → delivered`), xác minh chứng từ và xử lý yêu cầu đổi trả/hoàn tiền kèm ảnh bằng chứng.
- **Đối soát tài chính & Rút tiền (Payout):** Tính phí sàn 8%, phân bổ hoa hồng Affiliate và khấu trừ hoàn tiền khớp tuyệt đối đến từng cent; xưởng gửi yêu cầu rút tiền và Admin duyệt theo trạng thái `pending → approved → paid/rejected`.
- **Tiếp thị số & SEO quốc tế:** Express tự chèn `hreflang`, `canonical`, Open Graph và JSON-LD (`Product`, `AggregateRating`) kèm `/sitemap.xml`, `/robots.txt`, landing page UTM, quản trị Voucher, Affiliate (kèm phát hiện click ảo) và lập lịch email theo múi giờ người nhận bằng `luxon`.
- **Dashboard BI & Giám sát an toàn:** 8 biểu đồ ECharts lọc chéo (bản đồ thế giới, phí ship vs bỏ giỏ cửa sổ 30 phút, thời gian thông quan/vận chuyển thực đo vs SLA, xu hướng doanh thu, kênh UTM, cơ cấu tiền tệ, phễu chuyển đổi, heatmap email theo múi giờ), Drill-Down, xuất CSV và luồng cảnh báo bảo mật thời gian thực.

## Kiến trúc

Ứng dụng tổ chức theo kiến trúc **React SPA + Modular Express Monolith (ESM)** với lớp dịch vụ nghiệp vụ tách biệt và cầu nối thời gian thực Socket.IO.

Các nguyên tắc kỹ thuật được giữ xuyên suốt trong mã nguồn:

- **Đóng gói đa xưởng nguyên tử:** Dùng `readySellerIds` và `findOneAndUpdate` có điều kiện để chỉ chuyển đơn sang `packed` khi đủ toàn bộ xưởng; chặn bấm lặp, chặn xưởng ngoài đơn và chặn Ops nhảy cóc trạng thái.
- **Checkout bền vững & phục hồi sau lỗi:** Kiểm soát `idempotencyKey`, hoàn kho và lượt voucher nếu lỗi trước khi lưu đơn; nếu lỗi ký chứng từ hoặc lên lịch email xảy ra sau khi lưu đơn, `checkoutRecoveryService` tự phục hồi khi replay, khi gọi retry thủ công, khi khởi động server và định kỳ mỗi 60 giây.
- **Đối soát chính xác đến cent:** Tính toán bằng số nguyên cent kết hợp phân bổ phần dư lớn nhất; chống hoàn kho, hoàn tiền hoặc duyệt chi trùng lặp bằng cập nhật có điều kiện theo trạng thái.
- **Bảo mật & Phân quyền:** JWT lưu trong cookie `HttpOnly` kèm xoay vòng Refresh Token (hash SHA-256), mật khẩu băm `bcryptjs`, RBAC 4 vai trò kiểm soát ở server, `helmet`, `express-rate-limit`, kiểm tra CSRF origin và lọc NoSQL/XSS; không ghi secret hoặc số tài khoản ngân hàng đầy đủ vào audit log.
- **Cơ sở dữ liệu:** 22 Mongoose models (Người dùng & Xác thực 3, Danh mục & Tương tác 5, Chat realtime 2, Đơn hàng/Chứng từ/Hậu mãi 4, Giá & Tiếp thị 6, Phân tích & An toàn 2) phục vụ qua 16 nhóm REST API/SEO routes.

## Công nghệ

| Phần | Công nghệ |
| --- | --- |
| **Frontend** | React 18, Vite 6, React Router 7, Tailwind CSS 3, ECharts 5 (`echarts/core`), `world-atlas`, `topojson-client`, Lucide React, Socket.IO Client |
| **Backend** | Node.js (ESM), Express 4, Mongoose 8, Socket.IO 4, Luxon, Multer |
| **Cơ sở dữ liệu** | MongoDB (hoặc `mongodb-memory-server` cho môi trường phát triển và kiểm thử) |
| **Chứng từ & Mã hóa** | PDFKit, QRCode, `bwip-js` (Code128), Node Crypto (RSA-2048, HMAC-SHA256) |
| **Bảo mật** | JWT + Refresh Token rotation (`cookie-parser`), `bcryptjs`, `helmet`, `express-rate-limit` |
| **Kiểm thử** | Node.js native test scripts (E2E, fault-injection recovery, settlement, KPI, pagination) |

## Khởi chạy nhanh

**Yêu cầu** gồm Node.js 20.19 trở lên trong dòng 20, hoặc Node.js 22 trở lên, cùng npm. `USE_MEMORY_DB=true` dùng MongoDB in-memory. Trong môi trường phát triển, backend cũng dùng in-memory nếu không kết nối được MongoDB cục bộ. Cơ sở dữ liệu trống được nạp dữ liệu mẫu.

```bash
git clone https://github.com/Dinh-Duan/VietBridge.git
cd VietBridge
npm run install:all
cp backend/.env.example backend/.env
```

*(Trên Windows PowerShell, thay lệnh `cp` bằng `Copy-Item backend/.env.example backend/.env`.)*

Kiểm tra `MONGODB_URI` trong `backend/.env` nếu dùng MongoDB cài sẵn, sau đó khởi chạy:

```bash
# Chế độ phát triển (Vite + Express chạy song song)
npm run dev
```

Chạy bản build qua Express để bật tính năng chèn thẻ SEO `hreflang` và JSON-LD:

```powershell
# Windows PowerShell
npm run build
$env:USE_MEMORY_DB = 'true'   # Bỏ dòng này nếu muốn dùng MongoDB theo backend/.env
$env:PORT = '5000'
$env:CLIENT_URL = 'http://localhost:5000'
$env:PUBLIC_BASE_URL = 'http://localhost:5000'
npm start
```

### Dịch vụ & Địa chỉ

| Dịch vụ | Chế độ `npm run dev` | Chế độ bản build (`npm start`) |
| --- | --- | --- |
| Cửa hàng (VI / EN) | http://localhost:5173/vi | http://localhost:5000/vi |
| API Health Check | http://localhost:5000/api/health | http://localhost:5000/api/health |
| Sitemap XML | http://localhost:5000/sitemap.xml | http://localhost:5000/sitemap.xml |
| Xác minh chứng từ QR | http://localhost:5173/verify | http://localhost:5000/verify |

## Phát triển và kiểm thử

Chạy riêng từng thành phần hoặc nạp lại dữ liệu mẫu:

```bash
npm run dev:backend     # Chỉ chạy Express API + Socket.IO (port 5000)
npm run dev:frontend    # Chỉ chạy Vite dev server (port 5173)
npm run build           # Build production cho frontend
npm run seed            # Tạo lại dữ liệu mẫu trong cơ sở dữ liệu phát triển
```

Dự án có 9 bộ kiểm thử tự động trong `scripts/`. Chạy từng bộ với dữ liệu mẫu trên máy chủ tạm vì kiểm thử có tạo và cập nhật đơn hàng.

```bash
# 1. Toàn luồng E2E (Auth, Storefront, 64 SKU & ảnh duy nhất, RFQ, Checkout, PDF/QR, Ops, Returns, BI, SEO)
node scripts/verify_e2e.mjs

# 2. Tiêm lỗi & phục hồi Checkout (cần backend chạy với USE_MEMORY_DB=true ENABLE_CHECKOUT_TEST_HOOKS=true PORT=5098)
node scripts/test_checkout_recovery.mjs

# 3. Đối soát chính xác đến cent, hoàn tiền & khóa duyệt Payout (PORT=5097)
node scripts/test_settlement_payouts.mjs

# 4. KPI bỏ giỏ cửa sổ 30 phút & đo thời gian thông quan/vận chuyển thực tế (PORT=5096)
node scripts/test_analytics_kpis.mjs

# 5. Phân trang & lọc hàng đợi đơn hàng cho Operator và Admin
node scripts/test_order_queue_pagination.mjs

# 6. Hủy, thu hồi nhiều xưởng, hoàn, phục hồi, tồn kho và RFQ
# Backend tạm với USE_MEMORY_DB=true ENABLE_CHECKOUT_TEST_HOOKS=true PORT=5095
node scripts/test_order_lifecycle.mjs

# 7. Khiếu nại đa xưởng, phản hồi người bán, phong tỏa rút tiền, RFQ TOCTOU, chat >120 tin & kiểm tra magic-byte ảnh
node scripts/test_seller_disputes_and_hardening.mjs

# 8. Quy tắc đối soát, voucher, phân quyền, kiểm duyệt và BI
node scripts/test_business_logic_hardening.mjs

# 9. Biến thể sản phẩm, voucher xưởng và đăng ký Seller/Operator
node scripts/test_user_features_and_logic.mjs
```

### Quy tắc xử lý đơn hàng

- Giỏ hàng, Mua ngay và báo giá dùng ba nguồn sản phẩm riêng. Mỗi báo giá DDP hoặc DAP dùng một lần trong 30 ngày kể từ khi xưởng báo giá; hủy đơn RFQ sẽ trả lại báo giá để đặt lại. FOB cần thỏa thuận riêng.
- Buyer có thể hủy trực tiếp trước khi xưởng đầu tiên bàn giao. Sau bàn giao, yêu cầu hủy tạm dừng xử lý. Xưởng có thể báo khả năng thu hồi; nếu có xưởng báo không thể thu hồi, Ops chỉ được ghi đè hủy sau khi xác nhận rõ ràng và hệ thống sẽ không tự cộng lại tồn kho của xưởng đó. Khi đã vào thông quan, Buyer chuyển sang kênh khiếu nại.
- Hủy đơn đã thu tiền giữ nguyên giao dịch gốc và ghi riêng khoản hoàn mô phỏng. Tác vụ phục hồi tiếp tục hoàn tồn, trả lượt voucher và gửi thông báo nếu bị gián đoạn.
- Khiếu nại đổi trả hỗ trợ chọn từng sản phẩm/xưởng lỗi (`claimedItems`), giới hạn hạn khiếu nại sau giao (`RETURN_WINDOW_DAYS`, mặc định 14 ngày) và gửi thông báo hai chiều. Xưởng xem được khiếu nại liên quan tại `/seller/returns` và gửi phản biện/bằng chứng trước khi Ops chốt lỗi (`faultParty`), hướng xử lý tồn kho (`inventoryDisposition`) và số tiền thực hoàn.
- Khi còn khiếu nại `pending`/`approved`, hệ thống tạm phong tỏa khoản ước tính (`disputeHoldUSD`) khỏi số dư rút an toàn (`safeWithdrawableUSD`), đồng thời chặn xác nhận giao hàng cho đến khi khiếu nại được xử lý.
- Hoàn đủ tiền khi hàng đang đi sẽ kết thúc tạm giữ tài chính. Ops vẫn ghi nhận hành trình thực tế, bao gồm thất lạc có lý do. Không tự cộng tồn nếu chưa thu hồi hàng.
- Khóa theo đơn hoạt động trong một tiến trình backend. Khi triển khai nhiều tiến trình, cần cơ chế phối hợp liên tiến trình cho các thao tác trên nhiều collection.

**Phạm vi mô phỏng:** Thanh toán thẻ (`stripe_sandbox`), VietQR và trạng thái chuyển khoản rút tiền (`paid`) được mô phỏng nội bộ để chứng minh luồng toàn vẹn HMAC và sổ cái đối soát. Hệ thống email tính múi giờ thật bằng `luxon` và lưu trạng thái gửi trong MongoDB + Socket.IO (chưa gắn SMTP ngoài). Ảnh tải lên được lưu cục bộ trong `backend/uploads/` qua `multer`.

## Cấu trúc repository

```text
vietbridge-export/
├── backend/
│   ├── .env.example          # Biến môi trường mẫu
│   └── src/
│       ├── config/           # Kết nối MongoDB/in-memory, khóa RSA-2048, đường dẫn
│       ├── middleware/       # JWT/RBAC, Helmet, rate-limit, CSRF, sanitize
│       ├── models/           # 22 Mongoose models
│       ├── routes/           # 16 nhóm REST API + SSR SEO routes
│       ├── services/         # Landed Cost, PDF/RSA, Recovery, Settlement, BI, Email, FX, Payment
│       └── seed/             # Sinh dữ liệu minh họa xác định (seedData.js)
├── frontend/
│   └── src/
│       ├── features/         # storefront, auth, documents, seller, ops, admin
│       ├── components/       # EChartBox, BrandLogo, SessionLoading, ...
│       ├── context/          # DialogContext, NoticeContext, PortalLangContext
│       ├── i18n/             # Từ điển song ngữ VI/EN
│       └── layouts/          # Khung giao diện và cấu hình cổng nội bộ
├── scripts/                  # 9 bộ kiểm thử tự động + công cụ đồng bộ ảnh Cloudinary
├── docs/                     # Tài liệu kỹ thuật theo chủ đề
└── package.json              # Scripts điều phối monorepo (dev, build, start, seed, install:all)
```

## Tài liệu

| Chủ đề | Liên kết |
| --- | --- |
| Phạm vi, kiến trúc, API, dữ liệu, nghiệp vụ, tiếp thị và BI | [Mục lục tài liệu](docs/README.md) |
| Cấu hình biến môi trường mẫu | [backend/.env.example](backend/.env.example) |
| Bộ kiểm thử tự động | [scripts/](scripts) |

## Nhóm thực hiện

Đồ án môn **Thương mại điện tử (ECOM430984)**.

| Vai trò | Họ tên |
| --- | --- |
| Sinh viên | Phan Đình Duẩn |
| Sinh viên | Ngô Anh Bằng |
