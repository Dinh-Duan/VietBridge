# Kiến trúc MERN

VietBridge Export dùng React SPA ở frontend và Express nguyên khối chia theo mô-đun ở backend. Các nhóm API dùng chung một máy chủ Node.js và lưu dữ liệu qua Mongoose.

```mermaid
flowchart LR
    Browser["Cửa hàng và các cổng nghiệp vụ"] -->|"REST và cookie phiên"| API["Express"]
    Browser <-->|Socket.IO| Realtime["Thông báo, hội thoại và sự kiện quản trị"]
    API --> Services["Dịch vụ nghiệp vụ"]
    Services --> Data[("MongoDB")]
    Services --> FX["Nguồn tỷ giá"]
    Services --> Files["Chứng từ PDF và tệp tải lên"]
    API -.->|"Phục vụ bản build và chèn thẻ SEO"| Browser
```

| Thành phần | Cách tổ chức |
| --- | --- |
| Tuyến giao diện | React Router tổ chức cửa hàng `/vi`, `/en` và ba cổng `/seller`, `/operator`, `/admin`. Các trang nghiệp vụ nạp theo tuyến. [App.jsx](../frontend/src/App.jsx) |
| Trạng thái cửa hàng | Context quản lý ngôn ngữ, tiền tệ, giỏ hàng, yêu thích, so sánh và theo dõi nguồn truy cập. Context xác thực quản lý phiên đăng nhập. [StorefrontContext.jsx](../frontend/src/features/storefront/StorefrontContext.jsx), [AuthContext.jsx](../frontend/src/features/auth/AuthContext.jsx) |
| API và dịch vụ | Express nhận yêu cầu, kiểm tra phiên và quyền. Các dịch vụ xử lý báo giá, thanh toán, chứng từ, phục hồi đơn, đối soát, tỷ giá và chỉ số BI. [Điểm khởi động backend](../backend/src/index.js), [Dịch vụ](../backend/src/services) |
| Dữ liệu | MongoDB lưu danh mục, người dùng, đơn hàng, chứng từ và sự kiện. Mongoose định nghĩa trường, trạng thái và chỉ mục. [Mô hình](../backend/src/models) |
| Tác vụ nền | Bộ lập lịch cập nhật trạng thái email đến hạn và gọi xử lý các bước còn dở sau khi tạo đơn. [emailScheduler.js](../backend/src/services/emailScheduler.js), [checkoutRecoveryService.js](../backend/src/services/checkoutRecoveryService.js) |
| Thời gian thực | Socket.IO dùng phiên đã xác thực để đưa thông báo và sự kiện vào phòng của người dùng phù hợp. Sự kiện quản trị đi vào phòng riêng của Admin. [Khởi tạo Socket.IO](../backend/src/index.js), [realtimeService.js](../backend/src/services/realtimeService.js) |

Khi phát triển, Vite và Express chạy riêng. Khi chạy bản build, Express phục vụ SPA, tài nguyên tĩnh và thẻ SEO theo URL. Cả hai cách chạy được hướng dẫn trong [README](../README.md#khởi-chạy-nhanh).
