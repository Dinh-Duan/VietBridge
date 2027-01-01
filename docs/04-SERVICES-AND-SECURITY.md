# Dịch vụ nghiệp vụ và bảo mật

## Báo giá và thanh toán

- **Báo giá.** Máy chủ lấy giá sản phẩm hoặc giá sỉ đã chốt, kiểm tra số lượng, xác định trọng lượng tính cước theo số lớn hơn giữa cân thực và cân quy đổi, rồi tính cước theo bậc. Thuế dự kiến dựa trên mã HS và cấu hình thị trường. DDP tính khoản thuế dự kiến vào tổng thanh toán. Với DAP, khoản dự kiến nộp khi nhận hàng được hiển thị riêng. [landedCostService.js](../backend/src/services/landedCostService.js)
- **Xác nhận đặt hàng.** Máy chủ kiểm tra thông tin thanh toán đã ký, tính lại tổng và trừ tồn kho theo sản phẩm hoặc phân loại. Khóa chống gửi trùng gắn với người mua và đơn để một yêu cầu gửi lại có thể lấy kết quả hiện có. [paymentService.js](../backend/src/services/paymentService.js), [orders.js](../backend/src/routes/orders.js)
- **Phục hồi.** Nếu lỗi xảy ra trước khi lưu đơn, backend hoàn tác các thay đổi tồn kho và lượt dùng ưu đãi đã thực hiện. Nếu đơn đã lưu và bước tạo chứng từ hoặc lập lịch email còn dở, tác vụ phục hồi tiếp tục xử lý đơn đó. [checkoutRecoveryService.js](../backend/src/services/checkoutRecoveryService.js)

## Vận chuyển, chứng từ và đối soát

- Xưởng chỉ xác nhận phần hàng của mình. Vận hành cập nhật mốc theo trạng thái được phép và điều kiện bàn giao. Sau khi đã giao hoặc hủy, đơn được giữ ở trạng thái kết thúc. [orderLifecycle.js](../backend/src/services/orderLifecycle.js)
- Dịch vụ chứng từ tạo dữ liệu hóa đơn thương mại và phiếu đóng gói, ký số và xuất PDF kèm QR. Tra cứu công khai cung cấp kết quả xác minh và tóm tắt. PDF yêu cầu quyền truy cập đơn phù hợp. [documentService.js](../backend/src/services/documentService.js), [documents.js](../backend/src/routes/documents.js)
- Hệ thống tính tiền đối soát theo đơn vị cent và phân bổ hoàn tiền, phí sàn, hoa hồng theo từng xưởng. Yêu cầu đổi trả đang xử lý có thể giữ một phần số dư khả dụng. Quản trị kiểm tra lại số dư khi duyệt hoặc ghi nhận chi trả. [settlementService.js](../backend/src/services/settlementService.js), [returns.js](../backend/src/routes/returns.js), [payouts.js](../backend/src/routes/payouts.js)

## Kiểm soát truy cập và dữ liệu

| Phạm vi | Cơ chế đang dùng |
| --- | --- |
| Phiên và mật khẩu | Mật khẩu được băm với bcrypt. Cookie phiên dùng `HttpOnly`, token làm mới được xoay vòng và có thể thu hồi. [auth.js](../backend/src/routes/auth.js), [RefreshToken.js](../backend/src/models/RefreshToken.js) |
| Phân quyền | Backend kiểm tra vai trò và quyền trên bản ghi. Ví dụ, người mua truy cập đơn của mình, người bán truy cập phần hàng và khiếu nại thuộc xưởng, quản trị truy cập BI và duyệt chi. [Middleware xác thực](../backend/src/middleware/auth.js) |
| Yêu cầu HTTP | Express cấu hình Helmet, CORS, hạn mức yêu cầu, kiểm tra nguồn gốc yêu cầu thay đổi dữ liệu và lọc dữ liệu đầu vào. [index.js](../backend/src/index.js), [Middleware](../backend/src/middleware) |
| Tải ảnh | API yêu cầu đăng nhập và kiểm tra định dạng thực của ảnh, dung lượng và số ảnh mỗi lần tải. [uploads.js](../backend/src/routes/uploads.js) |
| Nhật ký | Hệ thống ghi sự kiện nghiệp vụ và cảnh báo bảo mật để quản trị theo dõi. [auditService.js](../backend/src/services/auditService.js) |

Xem [Tình trạng triển khai](08-IMPLEMENTATION-STATUS.md) để biết ranh giới giữa ghi nhận nội bộ và giao dịch với dịch vụ bên ngoài.
