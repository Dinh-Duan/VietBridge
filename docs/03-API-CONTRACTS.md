# Hợp đồng API

Các tuyến nghiệp vụ dùng tiền tố `/api` và trao đổi JSON, trừ API tải ảnh và tải PDF. Phiên đăng nhập được giữ bằng cookie. Các nhóm API yêu cầu vai trò tương ứng và kiểm tra quyền đối với bản ghi. Xem [đăng ký tuyến](../backend/src/index.js) và [middleware xác thực](../backend/src/middleware/auth.js).

## Cửa hàng và phiên đăng nhập

| API | Quyền | Yêu cầu và kết quả |
| --- | --- | --- |
| `POST /api/auth/login/:portal` | Công khai | Nhận `email` và `password`. Kiểm tra tài khoản thuộc cổng tương ứng và thiết lập phiên. |
| `GET /api/auth/session` | Công khai | Trả `authenticated`, `user` và `canRefresh`. |
| `GET /api/products` | Công khai | Hỗ trợ `category`, `search`, `sort`, `originProvince`, `minRating`, `minPrice`, `maxPrice`, `page` và `limit`. Trả `products`, `facets` và `pagination`. Giá lọc được gửi theo USD. |
| `GET /api/products/:slugOrId` | Công khai | Trả chi tiết sản phẩm và danh sách sản phẩm liên quan. |
| `GET /api/workshops/:sellerId` | Công khai | Trả hồ sơ xưởng và thông tin liên quan trong danh bạ. |
| `GET /api/pricing/countries`, `GET /api/pricing/exchange-rates` | Công khai | Trả cấu hình thị trường và tỷ giá để hiển thị giá theo lựa chọn của người mua. |

## Báo giá, đặt hàng và vận chuyển

| API | Quyền | Yêu cầu và kết quả |
| --- | --- | --- |
| `POST /api/pricing/estimate` | Công khai | Nhận các dòng hàng cùng quốc gia, hãng vận chuyển, tiền tệ, mã ưu đãi và điều kiện thuế. Trả báo giá cùng thành phần tiền và thông tin vận chuyển. |
| `POST /api/orders/prepare-payment` | Người mua | Tạo báo giá đã xác thực theo lựa chọn thanh toán và trả thông tin tham chiếu để gửi đặt đơn. |
| `POST /api/orders/checkout` | Người mua | Nhận lựa chọn đặt hàng, địa chỉ và thông tin từ bước chuẩn bị thanh toán. Trả `order`, `customsDocument` nếu đã sẵn sàng và `postCheckoutStatus`. |
| `GET /api/orders/mine`, `GET /api/orders/seller` | Người mua, người bán theo tuyến | Danh sách đơn của người mua hoặc phần hàng thuộc xưởng đang đăng nhập. |
| `GET /api/orders` | Vận hành, quản trị | Lọc bằng `status`, `country`, `search` và `queue`. Gửi `page` và `limit` để nhận `pagination` kèm danh sách đơn. |
| `PATCH /api/orders/:id/seller-ready` | Người bán | Xác nhận xưởng đã chuẩn bị phần hàng của mình. |
| `PATCH /api/orders/:id/status` | Vận hành | Nhận trạng thái mới, `expectedStatus` nếu cần kiểm tra trạng thái đang xem, và dữ liệu hành trình. Máy chủ kiểm tra chuyển trạng thái hợp lệ. |
| `POST /api/orders/track` | Công khai | Nhận `orderNumber` và `emailOrPostal`. Trả thông tin vận chuyển khi dữ liệu khớp. |
| `GET /api/documents/verify/:docNumber` | Công khai | Trả tóm tắt chứng từ, kết quả xác minh, tình trạng đơn và quyền tải PDF. |
| `GET /api/documents/:docNumber/pdf` | Người mua của đơn, vận hành, quản trị | Tải hóa đơn thương mại và phiếu đóng gói khi chứng từ có thể tải. |

Mỗi dòng gửi báo giá có `productId`, `qty` và `variantSku` khi chọn phân loại. Tạo đơn mới thành công trả `201`. Gửi lại cùng khóa `Idempotency-Key` trên đơn đã tạo trả `200` cùng kết quả hiện tại. Lỗi thiếu hàng trả `400` với mã `INSUFFICIENT_STOCK`. [Tuyến giá](../backend/src/routes/pricing.js), [tuyến đơn hàng](../backend/src/routes/orders.js), [tuyến chứng từ](../backend/src/routes/documents.js)

## Báo giá sỉ, hậu mãi và quản trị

| API | Quyền | Chức năng |
| --- | --- | --- |
| `POST /api/inquiries`, `PATCH /api/inquiries/:id/respond` | Người mua | Gửi yêu cầu hoặc phản hồi báo giá của xưởng. |
| `PATCH /api/inquiries/:id/quote` | Người bán | Gửi báo giá cho yêu cầu thuộc xưởng của mình. |
| `POST /api/returns` | Người mua | Tạo yêu cầu hậu mãi cho đơn thuộc tài khoản. |
| `POST /api/returns/:id/seller-response` | Người bán | Gửi phản hồi cho khiếu nại liên quan đến xưởng. |
| `PATCH /api/returns/:id` | Vận hành, quản trị | Cập nhật kết quả xử lý và số tiền hoàn được ghi nhận. |
| `GET /api/payouts/seller/summary`, `POST /api/payouts/seller/request` | Người bán | Xem đối soát và gửi yêu cầu chi trả. |
| `GET /api/payouts`, `PATCH /api/payouts/:id` | Quản trị | Xem và xử lý yêu cầu chi trả. |
| `GET /api/analytics/dashboard`, `GET /api/analytics/drilldown` | Quản trị | Lấy chỉ số tổng hợp và danh sách đơn khớp bộ lọc. |

Các tuyến còn lại được tổ chức theo nhóm trong [backend/src/routes](../backend/src/routes).
