# Dashboard BI

Dashboard ở `/admin` dành cho quản trị. Giao diện ECharts lấy số liệu từ `GET /api/analytics/dashboard`, mở danh sách đơn qua `/api/analytics/drilldown` và hỗ trợ xuất CSV. [Giao diện dashboard](../frontend/src/features/admin/AdminDashboardPage.jsx), [tuyến tổng hợp](../backend/src/routes/analytics.js)

## Bộ lọc và trực quan hóa

Bộ lọc gồm khoảng thời gian, thị trường nhận hàng, danh mục và nguồn UTM. Một số biểu đồ cho phép chọn thị trường hoặc kênh để lọc chéo. Bản đồ giữ các thị trường có dữ liệu theo khoảng thời gian, danh mục và nguồn truy cập để quản trị có thể chuyển thị trường ngay trên bản đồ.

| Nhóm biểu đồ | Nội dung |
| --- | --- |
| Thị trường | Bản đồ doanh thu và số đơn theo quốc gia nhận hàng. |
| Bỏ giỏ | Tỷ lệ bỏ giỏ và tỷ lệ cước từ các phiên có báo giá phù hợp, theo thị trường. |
| Thời gian xử lý | Thời gian thông quan và vận chuyển theo thị trường hoặc hãng, kèm số mẫu khi có dữ liệu thực đo. |
| Xu hướng | Doanh thu ròng, số đơn và giá trị đơn trung bình theo kỳ. |
| Nguồn UTM | Doanh thu, số đơn và chỉ số chuyển đổi theo nguồn. |
| Tiền tệ | Cơ cấu doanh thu ròng theo tiền thanh toán. |
| Chuyển đổi | Số phiên theo từng nhóm sự kiện, từ xem trang đến mua hàng. |
| Email | Bản đồ nhiệt theo giờ địa phương và múi giờ, dựa trên các trạng thái được ghi trong hệ thống. |

## Quy tắc tính số liệu

- **Doanh thu ròng.** Tổng đơn trừ khoản hoàn đã ghi nhận, với mức thấp nhất bằng 0. Tập đơn tính doanh thu và số đơn hợp lệ loại các đơn chờ thanh toán, đơn đã hủy và đơn thất lạc. Khi lọc theo danh mục, doanh thu được phân bổ theo tỷ trọng tiền hàng của danh mục trong đơn.
- **Giá trị đơn trung bình.** Doanh thu ròng chia cho số đơn hợp lệ trong tập đã lọc.
- **Tỷ lệ bỏ giỏ.** Ghép sự kiện theo phiên trước khi áp bộ lọc thị trường, danh mục hoặc nguồn. Trong tập phiên có thao tác thêm vào giỏ hoặc bắt đầu thanh toán, phiên có giao dịch mua được tính đã chuyển đổi. Phiên chưa mua và quá cửa sổ bất hoạt được tính bỏ giỏ. Mặc định cửa sổ này là 30 phút. Phiên còn hoạt động được tách khỏi mẫu tính tỷ lệ.
- **Thông quan và vận chuyển thực đo.** Tính từ hai cặp mốc `customs_clearance → cleared` và `in_transit → delivered`. Chỉ các cặp thời điểm hợp lệ được đưa vào mẫu. Dashboard trình bày riêng số đo theo hành trình, giờ lưu trên đơn dùng cho nhóm ước tính và mục tiêu thông quan.
- **Tỷ lệ mở và nhấp email.** Tính trên trạng thái của các bản ghi email trong nhóm đang xem. Trạng thái này là dữ liệu theo dõi nội bộ của phiên bản hiện tại.

Dashboard còn hiển thị nhật ký và cảnh báo vận hành. Một số bộ đếm bảo mật là số liệu toàn hệ thống. Các quy tắc tổng hợp nằm trong [analytics.js](../backend/src/routes/analytics.js) và [analyticsService.js](../backend/src/services/analyticsService.js).
