# Quy trình phát triển

Repository có nhánh tích hợp `main` và các nhánh theo từng nhóm công việc. Tên nhánh trong lịch sử dùng các tiền tố như `feat/`, `fix/`, `perf/` và `docs/`. Tên commit dùng các nhóm tương ứng để phân biệt tính năng, sửa lỗi, hiệu năng và tài liệu.

## Cách làm việc trong repository

1. Khi thực hiện một thay đổi, dùng nhánh theo phạm vi công việc và giữ commit tập trung vào thay đổi đó.
2. Với thay đổi giao diện hoặc cấu hình build, kiểm tra bản build. Với thay đổi nghiệp vụ, chạy bộ kiểm thử liên quan trên cơ sở dữ liệu riêng.
3. Cập nhật trang `docs` tương ứng nếu thay đổi API, schema, quy tắc nghiệp vụ hoặc cách tính chỉ số.

| Tác vụ | Điểm vào |
| --- | --- |
| Cài đặt và khởi chạy | [Khởi chạy nhanh](../README.md#khởi-chạy-nhanh) |
| Chạy Vite và Express ở chế độ phát triển | `npm run dev` |
| Tạo bản build frontend | `npm run build` |
| Chạy Express cùng bản build | `npm start` |
| Kiểm tra nghiệp vụ và dữ liệu | [Hướng dẫn kiểm thử](../README.md#phát-triển-và-kiểm-thử), [scripts](../scripts) |

Cấu hình cục bộ lấy từ [tệp môi trường mẫu](../backend/.env.example). File cấu hình riêng, khóa ứng dụng và tệp tải lên do môi trường chạy quản lý. MongoDB in-memory phục vụ phát triển với dữ liệu tạm thời.
