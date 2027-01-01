# Tiếp thị số và SEO quốc tế

## Tìm kiếm và chia sẻ trang

- Bản build của cửa hàng được Express phục vụ theo URL. Với các tuyến được hỗ trợ, backend chèn tiêu đề, mô tả, canonical, liên kết ngôn ngữ `hreflang`, Open Graph và dữ liệu có cấu trúc trong phần đầu HTML.
- Trang sản phẩm có dữ liệu `Product` và thông tin đánh giá tổng hợp khi có đánh giá. `/sitemap.xml` cung cấp các URL cửa hàng và sản phẩm. `/robots.txt` khai báo hướng dẫn thu thập dữ liệu.
- Việc chuyển trang trong SPA cập nhật thông tin trang phía trình duyệt. Thẻ SEO dành cho lần truy cập trực tiếp vào URL được tạo ở Express khi phục vụ bản build. [seo.js](../backend/src/routes/seo.js), [StorefrontContext.jsx](../frontend/src/features/storefront/StorefrontContext.jsx)

## Chiến dịch và nguồn truy cập

| Tính năng | Cách hoạt động |
| --- | --- |
| Trang chiến dịch | Tuyến `/:locale/campaigns/:slug` hiển thị sản phẩm liên quan và ưu đãi của chiến dịch. [CampaignLandingPage.jsx](../frontend/src/features/storefront/pages/CampaignLandingPage.jsx) |
| UTM | Cửa hàng giữ nguồn, phương tiện và chiến dịch theo phiên. Sự kiện và đơn hàng dùng dữ liệu nguồn để tổng hợp hiệu quả kênh. [StorefrontContext.jsx](../frontend/src/features/storefront/StorefrontContext.jsx), [marketing.js](../backend/src/routes/marketing.js) |
| Đối tác giới thiệu | Tham số `ref` nhận diện đối tác. Hệ thống ghi nhận lượt nhấp, lọc lưu lượng bất thường và liên kết đơn đủ điều kiện với hoa hồng. [affiliates.js](../backend/src/routes/affiliates.js) |
| Mã ưu đãi | Voucher có phạm vi áp dụng, thời hạn, giá trị đơn tối thiểu và giới hạn lượt dùng. Quản trị quản lý mã của sàn, người bán quản lý mã của xưởng. Giá cuối được kiểm tra ở máy chủ. [pricing.js](../backend/src/routes/pricing.js), [landedCostService.js](../backend/src/services/landedCostService.js) |
| Email | Quản trị chọn đối tượng và giờ địa phương. Dịch vụ chuyển lịch theo múi giờ, lưu nội dung và xử lý trạng thái trong hàng đợi nội bộ. [emailService.js](../backend/src/services/emailService.js), [emailScheduler.js](../backend/src/services/emailScheduler.js) |

Số liệu email hiện lấy từ bản ghi nội bộ. Xem cách sử dụng dữ liệu này trong [Dashboard BI](06-BI-DASHBOARD-SPEC.md).
