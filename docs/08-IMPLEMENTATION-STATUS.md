# Tình trạng triển khai

| Khu vực | Phạm vi hiện tại |
| --- | --- |
| Cửa hàng | Giao diện VI và EN, danh mục và tìm kiếm, địa chỉ giao hàng, mua ngay, giỏ hàng theo phân loại, đặt sỉ và theo dõi đơn. |
| Xưởng và vận hành | Quản lý sản phẩm, mã HS theo danh mục, tồn kho, chuẩn bị đơn nhiều xưởng, thông quan, vận đơn, đổi trả và chứng từ. |
| Quản trị | Quản lý tài khoản, kiểm duyệt, đối soát, cấu hình thị trường, ưu đãi, đối tác giới thiệu, email và BI. |
| Tiền tệ | Tỷ giá được đồng bộ từ nguồn bên ngoài khi khả dụng. Hệ thống có bản lưu và dữ liệu dự phòng. |
| Thanh toán và chi trả | Giao diện thẻ và VietQR phục vụ luồng đặt hàng mô phỏng. Hoàn tiền và chi trả cho xưởng được ghi nhận trong sổ nội bộ. Bản hiện tại chưa tích hợp thu tiền hoặc chuyển khoản thật. |
| Email | Có nội dung email, lịch theo múi giờ và hàng đợi xử lý nội bộ. Bản hiện tại chưa tích hợp dịch vụ chuyển thư đến hộp thư người nhận. |
| Dữ liệu và ảnh | Hỗ trợ MongoDB và môi trường in-memory. Hình ảnh tải qua ứng dụng được lưu trong vùng tệp của máy chủ. |
| Chứng từ và SEO | Sinh PDF và tra cứu chứng từ theo mã. Express chèn thẻ SEO và phục vụ sitemap khi chạy bản build, theo cấu hình URL của môi trường. |

Các luồng chính có bộ kiểm thử trong [scripts](../scripts). Quy trình chạy và cấu hình nằm trong [README](../README.md).
