# VietBridge Export

VietBridge Export là đồ án môn **Thương mại điện tử (ECOM430984)** về xuất khẩu vi mô xuyên biên giới. Website kết nối các xưởng và làng nghề Việt Nam với khách quốc tế mua lẻ hoặc đặt lô nhỏ.

## Tính năng

- **Cửa hàng VI/EN** có tìm kiếm, lọc danh mục, giỏ hàng, giá theo số lượng và hiển thị giá bằng nhiều đồng tiền.
- **Thanh toán mô phỏng** có báo giá theo nước nhận, hãng vận chuyển, điều kiện DDP/DAP và mã ưu đãi.
- **Theo dõi đơn xuất khẩu** từ đóng gói đến giao hàng. Người mua có thể tải Commercial Invoice và Packing List dạng PDF, rồi xác minh chữ ký qua QR.
- **Tiếp thị và phân tích** gồm chiến dịch UTM, SEO quốc tế, lập lịch email theo múi giờ và dashboard về doanh thu, bỏ giỏ và vận chuyển.

## Các khu vực sử dụng

| Khu vực | Đường dẫn | Chức năng |
| --- | --- | --- |
| Khách mua | `/vi`, `/en` | Xem sản phẩm, tạo tài khoản, mua hàng và theo dõi đơn cá nhân |
| Seller | `/seller/login` | Quản lý sản phẩm, tồn kho và đơn hàng của xưởng |
| Ops | `/operator/login` | Xử lý đơn xuất khẩu, cập nhật vận chuyển, thông quan và xác minh chứng từ |
| Admin | `/admin/login` | Xem dashboard, quản lý tiếp thị, cấu hình và phân quyền |

## Chạy trên máy local

Cần có Node.js, npm và MongoDB. Từ thư mục gốc, cài thư viện bằng `npm run install:all`. Tạo `backend/.env` từ [file cấu hình mẫu](backend/.env.example) rồi kiểm tra `MONGODB_URI`. Backend tự nạp dữ liệu minh họa khi cơ sở dữ liệu chưa có sản phẩm.

```bash
npm run dev
```

- Cửa hàng chạy tại [localhost:5173/vi](http://localhost:5173/vi).
- API chạy tại [localhost:5000/api/health](http://localhost:5000/api/health).
- Có thể chạy riêng từng phần bằng `npm run dev:frontend` và `npm run dev:backend`.

Để chạy bản build qua Express, dùng `npm run build` rồi `npm start`. Cửa hàng sẽ có tại [localhost:5000/vi](http://localhost:5000/vi).

## Cấu trúc mã nguồn

| Thư mục | Nội dung |
| --- | --- |
| [`frontend/`](frontend) | React, Vite và Tailwind CSS. Các tính năng storefront, auth, admin, seller, ops và chứng từ nằm trong `src/features/`. |
| [`backend/`](backend) | Express, MongoDB và Socket.IO. API, nghiệp vụ và mô hình dữ liệu nằm trong `src/`. |
| [`docs/`](docs) | Tài liệu đồ án, sơ đồ và kịch bản bảo vệ. |
| [`scripts/`](scripts) | Kịch bản kiểm tra tích hợp API. |

Xem thiết kế và phạm vi triển khai trong [tài liệu đồ án VietBridge Export](docs/DO_AN_VIETBRIDGE_EXPORT.md).
