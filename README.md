# VietBridge Export — Nền tảng TMĐT Xuất khẩu Vi mô Xuyên biên giới (MERN Stack)

Đồ án môn **Thương mại điện tử (`ECOM430984`)** — Xây dựng bằng **MERN thuần JavaScript (`MongoDB + Express.js + React Vite + Node.js`) + Tailwind CSS + Apache ECharts + Socket.IO**.

## Tính năng cốt lõi đã cài đặt thực tế

### 1. Website & 5 Nhóm Dịch vụ TMĐT Tích hợp
- **Cửa hàng VI/EN và 11 đồng tiền:** Tìm kiếm, lọc theo danh mục, sắp xếp sản phẩm, chỉnh giỏ tại `/vi/cart` hoặc `/en/cart` rồi xem báo giá theo nơi nhận ở bước thanh toán. Tỷ giá động qua `open.er-api.com` có cache và tỷ giá dự phòng.
- **Động cơ Ước tính Thuế & Phí vận chuyển quốc tế (`Landed Cost Engine`):**
  - Tính trọng lượng quy đổi chuẩn hàng không IATA: `max(actualWeight, L × W × H / 5000)` theo nấc 0.5kg.
  - 4 hãng vận chuyển quốc tế (`DHL Express`, `FedEx Priority`, `UPS Expedited`, `VNPost EMS`) cho **12 quốc gia** (`US, GB, DE, FR, JP, AU, CA, SG, KR, NL, CH, AE`).
  - Tự động áp biểu thuế nhập khẩu theo **HS Code + ngưỡng miễn thuế De Minimis + VAT/GST** và Incoterms (`DDP` / `DAP`).
- **Thanh toán điện tử Sandbox & Bảo mật toàn vẹn:**
  - Thẻ quốc tế Sandbox (ký & xác thực **HMAC-SHA256**) + **VietQR động thật (NAPAS)** tự đổi ra VND.
  - Cửa hàng hiển thị thanh toán mô phỏng. Backend tính lại chi phí đơn hàng và ghi nhận lỗi toàn vẹn thanh toán vào Security Monitor.
- **Sinh Bộ Chứng từ Hải quan PDF (Commercial Invoice & Packing List) có Chữ ký số:**
  - Tự động sinh file **PDF 2 trang** kèm **Chữ ký số RSA-2048 (`RSA-SHA256`)**, **QR Code xác thực**, và **Barcode Code128**.
  - Cổng xác thực công khai `/verify/:docNumber` (hỗ trợ kiểm thử giả mạo dữ liệu để chứng minh RSA phát hiện thay đổi).
- **Bản đồ & Dịch vụ Thông minh / Thời gian thực:**
  - Bản đồ lộ trình bay xuất khẩu (`HCMC Export Hub → Hải quan nước đến`), **Smart Shipping Weight Optimizer** gợi ý sản phẩm nhẹ tận dụng phần dư nấc 0.5kg cước ship miễn phí, và **Socket.IO Real-time** cập nhật Dashboard tức thì.

### 2. Tiếp thị số & International SEO
- **International SEO (`hreflang`, OG tags, Schema JSON-LD):** Express Dynamic SEO HTML Injector cho URL `/en/...` & `/vi/...`, `/robots.txt`, `/sitemap.xml` động kèm `xhtml:link`.
- **Chiến dịch UTM quốc tế, Voucher theo thị trường & Email Marketing theo múi giờ khách hàng (Timezone-aware):** Tự tính giờ vàng gửi email (`09:30` giờ bản địa tại New York/Berlin/Tokyo/Sydney...) quy đổi sang UTC kèm xem trước HTML.
- **First-party Event Tracking:** Ghi nhận thực tế vào collection `event_logs`.

### 3. Dashboard BI Tương tác (Apache ECharts) & Giám sát An toàn Vận hành
- **World Choropleth Geo-Map** (click quốc gia để **Cross-filter** toàn bộ Dashboard), **Shipping Impact vs Cart Abandonment by Country**, **Customs Clearance & Transit Time**, **6-Month Revenue Trend**, **UTM Attribution & Timezone Email Lift**, **Drill-down Orders Drawer**, và **Security & Fraud Monitor (Audit Logs)**.

---

## Cấu trúc thư mục

```text
vietbridge-export/
├── frontend/                        React, Vite, Tailwind
│   └── src/
│       ├── features/
│       │   ├── storefront/         Cửa hàng, giỏ hàng và đơn của khách
│       │   ├── auth/               Đăng nhập, phiên và kiểm tra vai trò
│       │   ├── admin/              Dashboard, tiếp thị và cấu hình
│       │   ├── seller/             Sản phẩm, tồn kho và đơn của xưởng
│       │   ├── ops/                Đơn xuất khẩu và thông quan
│       │   └── documents/          Xác minh chứng từ
│       ├── layouts/                Khung giao diện nội bộ
│       └── App.jsx                 Tuyến trang của ứng dụng
├── backend/                         Node.js, Express, MongoDB
│   ├── .env.example                Mẫu cấu hình
│   └── src/
│       ├── config/                 Kết nối CSDL, khóa và đường dẫn bản build
│       ├── middleware/             Xác thực JWT, phân quyền và bảo vệ request
│       ├── routes/                 Các nhóm API và SEO
│       ├── services/               Nghiệp vụ chi phí, tỷ giá, chứng từ và email
│       ├── models/                 Schema Mongoose
│       └── seed/                   Dữ liệu demo
├── docs/                            Tài liệu đồ án
└── scripts/                         Kiểm tra luồng tích hợp
```

## Hướng dẫn chạy dự án

Chạy các lệnh từ thư mục gốc. Nếu mới tải mã nguồn, cài thư viện bằng `npm run install:all` và dùng `backend/.env.example` để tạo `backend/.env`.

### 1. Chạy chế độ Development (API + React Vite)
```bash
npm run dev
```
- Chạy riêng frontend bằng `npm run dev:frontend` hoặc backend bằng `npm run dev:backend`.
- **Frontend Storefront:** http://localhost:5173
- **Backend API & SEO Server:** http://localhost:5000
- **MongoDB:** Tự kết nối `mongodb://127.0.0.1:27017/vietbridge_export` (có thể đổi sang MongoDB Atlas trong `backend/.env`) và tự động seed dữ liệu 6 tháng (64 sản phẩm, 8 xưởng xuất khẩu, 450+ đơn hàng, 3.600+ event logs) ngay lần chạy đầu!

### 2. Chạy chế độ Production (để kiểm tra `Ctrl + U` Dynamic `hreflang` SEO & Lighthouse)
```bash
npm run build
npm start
```
Express phục vụ bản build từ `frontend/dist/`. Mở http://localhost:5000/en hoặc http://localhost:5000/vi rồi bấm `Ctrl + U` để xem `hreflang`, Open Graph và JSON-LD trong HTML.

### 3. Cổng đăng nhập và tài khoản demo

| Vai trò | Email | Mật khẩu | Cổng đăng nhập và chức năng |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@vietbridge.vn` | `Admin@123` | `/admin/login` · BI, email marketing, cấu hình thị trường và tài khoản |
| **Ops** | `operator@vietbridge.vn` | `Operator@123` | `/operator/login` · đơn xuất khẩu, hàng thông quan và xác minh chứng từ |
| **Seller** | `seller@vietbridge.vn` | `Seller@123` | `/seller/login` · tổng quan, sản phẩm/tồn kho và đơn của xưởng |
| **Khách mua** | `buyer@vietbridge.com` | `Buyer@123` | `/vi/auth` hoặc `/en/auth` · mua hàng và xem đơn của mình |

Mỗi cổng đăng nhập gửi đến `POST /api/auth/login/:portal` với `portal` là `customer`, `admin`, `seller` hoặc `operator`. Backend xác minh mật khẩu và vai trò trước khi cấp JWT qua cookie HttpOnly. Một trình duyệt dùng một phiên, hãy đăng xuất khi chuyển vai trò. Đăng ký công khai tạo tài khoản khách mua. Admin có thể gán vai trò trong Cấu hình hệ thống. Đặt `JWT_SECRET` riêng trong môi trường triển khai để giữ phiên hợp lệ qua lần khởi động lại.
