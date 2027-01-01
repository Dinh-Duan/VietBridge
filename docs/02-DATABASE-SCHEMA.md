# Mô hình dữ liệu MongoDB

Sơ đồ sau mô tả các quan hệ chính. Chi tiết trường, chỉ mục và giá trị mặc định nằm trong [các mô hình Mongoose](../backend/src/models).

```mermaid
erDiagram
    USER ||--o{ PRODUCT : "xưởng quản lý"
    USER ||--o{ ORDER : "người mua đặt"
    ORDER ||--|{ ORDER_ITEM : "nhúng"
    PRODUCT ||--o{ ORDER_ITEM : "được tham chiếu"
    ORDER ||--o| CUSTOMS_DOCUMENT : "có bộ chứng từ"
    ORDER ||--o{ RETURN_REQUEST : "phát sinh khiếu nại"
    USER ||--o{ PAYOUT_REQUEST : "xưởng yêu cầu"
    PRODUCT ||--o{ WHOLESALE_INQUIRY : "được hỏi giá"
    USER ||--o{ CONVERSATION : "tham gia"
    CONVERSATION ||--o{ DIRECT_MESSAGE : "chứa"
```

| Nhóm | Mô hình và dữ liệu chính |
| --- | --- |
| Tài khoản | `User` lưu vai trò, sở thích và sổ địa chỉ. `RefreshToken` lưu phiên làm mới. `WorkshopApplication` lưu hồ sơ đăng ký và kết quả duyệt. |
| Danh mục | `Product` có tên và mô tả song ngữ, ảnh, SKU, mã HS, tồn kho, phân loại và bảng giá sỉ theo số lượng. `Review` và `ProductQuestion` theo dõi đánh giá và hỏi đáp. |
| Giao dịch | `Order` ghi các dòng hàng, tiền, địa chỉ nhận, trạng thái hậu xử lý và hành trình. `WholesaleInquiry` lưu yêu cầu và báo giá theo người mua, xưởng và sản phẩm. `CustomsDocument` lưu dữ liệu hóa đơn và phiếu đóng gói gắn với đơn. |
| Hậu mãi và chi trả | `ReturnRequest` lưu mặt hàng khiếu nại, bằng chứng, phản hồi xưởng và khoản hoàn được ghi nhận. `PayoutRequest` lưu yêu cầu chi trả của xưởng và trạng thái đối soát. |
| Trao đổi | `Conversation` lưu cặp người mua và xưởng. `DirectMessage` lưu tin nhắn theo hội thoại. `Notification` lưu thông báo theo người nhận. |
| Giá và tiếp thị | `CountryConfig`, `ExchangeRate`, `Voucher`, `EmailCampaign`, `AffiliatePartner` và `AffiliateClick` lưu cấu hình thị trường, tỷ giá, ưu đãi và nguồn giới thiệu. |
| Theo dõi | `EventLog` lưu sự kiện dùng cho BI. `AuditLog` lưu sự kiện bảo mật và thao tác nghiệp vụ. |

## Các ràng buộc quan trọng

- Mỗi dòng hàng trong `Order.items` giữ tên, SKU, giá, số lượng và xưởng tại thời điểm mua. Lịch sử đơn giữ mẫu dữ liệu này khi thông tin sản phẩm hiện tại thay đổi. [Order.js](../backend/src/models/Order.js)
- Mã đơn, SKU, slug sản phẩm và mã chứng từ có ràng buộc duy nhất. Đơn hàng có chỉ mục theo thời gian tạo, xưởng của từng dòng hàng, và ràng buộc theo cặp người mua và khóa chống gửi trùng. [Order.js](../backend/src/models/Order.js), [Product.js](../backend/src/models/Product.js), [CustomsDocument.js](../backend/src/models/CustomsDocument.js)
- Một cặp người mua và xưởng có một hội thoại. Tin nhắn có chỉ mục theo hội thoại và thời điểm tạo. Phiên làm mới có chỉ mục hết hạn. [Conversation.js](../backend/src/models/Conversation.js), [DirectMessage.js](../backend/src/models/DirectMessage.js), [RefreshToken.js](../backend/src/models/RefreshToken.js)

`ORDER_ITEM` là dữ liệu nhúng trong đơn hàng. Bộ chứng từ là bản ghi riêng, được tạo sau khi đơn đã được lưu.
