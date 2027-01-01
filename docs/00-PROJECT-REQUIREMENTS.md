# Phạm vi và yêu cầu nghiệp vụ

VietBridge Export kết nối xưởng thủ công và nhà sản xuất đặc sản Việt Nam với người mua quốc tế. Cửa hàng hỗ trợ tiếng Việt và tiếng Anh, chọn quốc gia nhận hàng và đổi tiền hiển thị. Báo giá cho biết tiền hàng, cước và thuế dự kiến trước khi đặt đơn.

## Vai trò

| Vai trò | Điểm vào | Nghiệp vụ |
| --- | --- | --- |
| Khách truy cập | `/vi`, `/en` | Xem và tìm sản phẩm, xem xưởng và ưu đãi, tra cứu đơn bằng mã đơn kèm thông tin xác nhận, kiểm tra mã chứng từ. |
| Người mua (`customer`) | `/vi/auth` | Quản lý giỏ hàng, địa chỉ, danh sách yêu thích, đánh giá, hỏi đáp, nhắn tin với xưởng, yêu cầu báo giá sỉ. Đặt hàng, theo dõi giao hàng và gửi yêu cầu hủy hoặc đổi trả. |
| Người bán (`seller`) | `/seller/login` | Quản lý hồ sơ xưởng, sản phẩm, phân loại, tồn kho và ưu đãi của xưởng. Trả lời báo giá, chuẩn bị hàng, phản hồi khiếu nại, theo dõi đối soát và gửi yêu cầu rút tiền. |
| Vận hành (`operator`) | `/operator/login` | Xem hàng đợi đơn xuất khẩu, kiểm tra chứng từ, cập nhật các mốc thông quan và vận chuyển, xử lý hồ sơ đổi trả. |
| Quản trị (`admin`) | `/admin/login` | Quản lý tài khoản, duyệt hồ sơ đối tác, kiểm duyệt sản phẩm và đánh giá, quản lý thuế, tỷ giá, chiến dịch, ưu đãi, đối soát và dashboard BI. |

## Vòng đời đơn hàng

1. Người mua chọn sản phẩm và phân loại. Đơn sỉ có thể dùng giá theo số lượng hoặc báo giá cụ thể đã chốt với xưởng.
2. Hệ thống tính tổng theo quốc gia nhận hàng, hãng vận chuyển, mã ưu đãi và điều kiện nộp thuế. Khi đặt đơn, máy chủ tính lại giá và kiểm tra tồn kho.
3. Mỗi xưởng xác nhận phần hàng mình phụ trách. Với đơn nhiều xưởng, đơn chuyển sang đã đóng gói khi tất cả xưởng liên quan đã sẵn sàng.
4. Khi đủ điều kiện bàn giao và chứng từ, vận hành cập nhật **Đang thông quan → Đã thông quan → Đang vận chuyển → Đã giao**. Người mua xem được tiến độ và mã vận đơn nếu đã ghi nhận.
5. Hủy, thu hồi, đổi trả và hoàn tiền có quy tắc theo trạng thái thực tế. Đối soát giữ ranh giới giữa số tiền của người mua, phần doanh thu của từng xưởng và các khoản khấu trừ.

Hệ thống hỗ trợ mây tre và thủ công, gốm sứ mỹ nghệ, cà phê và trà đặc sản, lụa và thổ cẩm. Người bán chọn mã HS theo danh mục hỗ trợ khi quản lý sản phẩm. Chi tiết về các tích hợp hiện có nằm ở [Tình trạng triển khai](08-IMPLEMENTATION-STATUS.md).
