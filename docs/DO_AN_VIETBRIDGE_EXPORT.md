# VietBridge Export

**Đề tài số 5 · Nền tảng TMĐT xuất khẩu vi mô xuyên biên giới (Cross-border Micro-export)**  
**Môn học · Thương mại điện tử (ECOM430984)**  
**Ngày rà soát · 17/12/2026**

## 1. Giới thiệu đề tài

VietBridge Export kết nối các xưởng và làng nghề Việt Nam với khách quốc tế mua lẻ và tiểu thương đặt lô nhỏ. Bài toán là giúp người mua biết trước tổng chi phí theo thị trường, đồng thời hỗ trợ xưởng và nhân viên vận hành xử lý đơn, chứng từ và theo dõi kết quả xuất khẩu.

Đề tài số 5 trong ảnh xác định ba nhóm chức năng chuyên biệt. PDF đính kèm gồm bốn trang quy định yêu cầu chung của môn học về dữ liệu, website, bảo mật, marketing, Dashboard, báo cáo và demo. Các nhận định triển khai bên dưới dựa trên mã nguồn hiện có, cùng kết quả kiểm tra ghi ở chương 7.

| Thành phần | Phạm vi VietBridge Export |
| --- | --- |
| Mô hình TMĐT | Marketplace xuất khẩu B2C là chính, có hỗ trợ một phần nhu cầu mua lô nhỏ bằng giá theo số lượng. |
| Khách hàng mục tiêu | Khách quốc tế mua thủ công mỹ nghệ, gốm sứ, cà phê/trà và lụa. |
| Chuỗi giá trị | Thu hút qua SEO hoặc chiến dịch UTM → chọn sản phẩm và thị trường → báo giá → checkout → chứng từ và theo dõi vận chuyển → hậu mãi và phân tích. |
| Dịch vụ tích hợp | Báo giá quốc tế, thanh toán mô phỏng và VietQR, chứng từ mẫu RSA/QR/barcode, bản đồ hành trình, gợi ý tận dụng nấc cân nặng và cập nhật thời gian thực. |
| Tiếp thị số | SEO quốc tế, landing page UTM, voucher theo thị trường, lập lịch email theo múi giờ và ghi nhận hành vi. |
| Trực quan hóa | Doanh thu theo quốc gia, phí ship và bỏ giỏ, thời gian thông quan/vận chuyển, xu hướng doanh thu, kênh marketing và an toàn vận hành. |

Danh mục demo dùng mã HS mẫu gồm mây tre đan (`4602.12`), gốm Bát Tràng và Chu Đậu (`6912.00`), cà phê và trà (`0901.21`, `0902.10`), lụa và thổ cẩm (`6214.10`). [Dữ liệu sản phẩm](../backend/src/seed/seedData.js)

## 2. Tổng quan lý thuyết và chỉ số

- **Landed cost** là chi phí ước tính của đơn xuyên biên giới. Trong mô hình của dự án, tổng thu tại checkout gồm tiền hàng, cước vận chuyển, phần thuế thu trước theo cấu hình DDP/DAP và khoản giảm giá. Các mức phí, ngưỡng và biểu thuế trong seed phục vụ mô phỏng đồ án.
- **International SEO** giúp hệ thống tìm kiếm nhận biết các trang tương đương theo ngôn ngữ/thị trường. VietBridge dùng URL `/en/…`, `/vi/…`, canonical, `hreflang`, Open Graph, JSON-LD và sitemap.
- **UTM attribution** gắn nguồn, phương tiện và tên chiến dịch vào lượt truy cập và đơn hàng. Khi đọc Dashboard, cần nêu quy tắc gán nguồn của hệ thống và kỳ thống kê.
- **Bỏ giỏ hàng** nên đo theo giỏ hoặc phiên có thêm hàng nhưng hết cửa sổ theo dõi mà chưa mua. Mã hiện tại tính số event `cart_abandoned` chia cho số event `add_to_cart`. Dashboard vì vậy phản ánh định nghĩa theo event và phụ thuộc mạnh vào dữ liệu mô phỏng.
- **Thời gian thông quan và vận chuyển** nên tính từ cặp mốc trạng thái tương ứng. API hiện lấy trung bình các trường `customsHours` và `transitHours`, có cả giá trị dự kiến hoặc mô phỏng.

## 3. Phân tích và thiết kế hệ thống

### Kiến trúc

```mermaid
flowchart LR
    U["Khách hàng, xưởng, vận hành, quản trị"] --> C["React + Vite + Tailwind"]
    C -->|REST và cookie xác thực| A["Express / Node.js"]
    A -->|Mongoose| D["MongoDB"]
    A -->|Tỷ giá USD| F["ExchangeRate-API"]
    A -->|HTML có thẻ SEO và sitemap| C
    A -->|Socket.IO| B["Dashboard quản trị"]
    C -->|Vẽ biểu đồ và bản đồ| B
```

| Khu vực | Thành phần chính |
| --- | --- |
| Frontend | [App.jsx](../frontend/src/App.jsx) khai báo routes. [StorefrontContext.jsx](../frontend/src/features/storefront/StorefrontContext.jsx) quản lý ngôn ngữ, tiền tệ, giỏ, UTM và tracking. `features/` chứa storefront, auth, xác minh chứng từ và ba cổng nội bộ. `layouts/` chứa khung điều hướng nội bộ. `components/`, `i18n/` và `utils/` chứa mã dùng chung. |
| Backend | [index.js](../backend/src/index.js) khởi tạo Express, API, Socket.IO, MongoDB và phục vụ bản build React. `routes/` chia theo auth, products, pricing, orders, documents, marketing, SEO và analytics. `services/` xử lý nghiệp vụ. `middleware/` phụ trách xác thực và kiểm tra request. |
| Dữ liệu và kiểm thử | `backend/src/models/` chứa schema Mongoose. [seedData.js](../backend/src/seed/seedData.js) tạo dữ liệu minh họa. [verify_e2e.mjs](../scripts/verify_e2e.mjs) là kịch bản kiểm tra API hiện có và mặc định trỏ vào cổng 5000. |

### Vai trò và nghiệp vụ

Mỗi khu vực có cổng đăng nhập và điều hướng riêng. Server kiểm tra vai trò trước khi cấp JWT qua cookie HttpOnly và kiểm lại quyền trên API. Tài khoản nội bộ thử nghiệm dùng các cổng `/admin/login`, `/seller/login`, `/operator/login`. Khách mua đăng nhập hoặc đăng ký từ `/vi/auth` và `/en/auth`.

| Vai trò | Thao tác điển hình |
| --- | --- |
| Khách vãng lai và `customer` | Xem/tra cứu sản phẩm, đổi thị trường, thêm vào giỏ, đăng nhập để checkout và xem đơn của mình. Có cổng xác minh chứng từ công khai. |
| `seller` | Quản lý sản phẩm của xưởng, theo dõi đơn và doanh thu các dòng hàng của xưởng từ `/seller`. |
| `operator` | Xem danh sách đơn, cập nhật các mốc đóng gói, thông quan và giao hàng tại `/operator`. |
| `admin` | Phân tích dữ liệu, quản lý tài khoản, cấu hình thị trường/thuế, lên lịch email, kiểm tra SEO và theo dõi nhật ký tại `/admin`. |

Luồng mua hàng có trang danh mục, chi tiết sản phẩm, giỏ riêng tại `/vi/cart` hoặc `/en/cart`, thanh toán và trang theo dõi đơn. Người mua có thể tìm kiếm, lọc theo ngành hàng, sắp xếp, điều chỉnh số lượng, chọn điểm đến và hãng vận chuyển, xem chi phí theo DDP/DAP, dùng mã ưu đãi và mở trực tiếp đơn vừa đặt để tải chứng từ.

### Mô hình MongoDB

```mermaid
erDiagram
    USER ||--o{ PRODUCT : owns
    USER ||--o{ ORDER : places
    ORDER ||--|{ ORDER_ITEM : embeds
    PRODUCT ||--o{ ORDER_ITEM : snapshot
    ORDER ||--o{ CUSTOMS_DOCUMENT : references
    USER o|--o{ EVENT_LOG : generates
    PRODUCT o|--o{ EVENT_LOG : concerns
```

`Order` lưu các dòng hàng, timeline, thanh toán và UTM ở dạng nhúng. `OrderItem` trong sơ đồ là tài liệu con, lưu snapshot SKU, tên, giá, số lượng và thông tin xưởng tại thời điểm mua. Quan hệ với chứng từ mô tả khả năng của schema. Nghiệp vụ dự kiến dùng một bộ chứng từ cho mỗi đơn.

| Collection theo model | Dữ liệu chính |
| --- | --- |
| `User`, `Product` | Tài khoản, vai trò, xưởng, ngôn ngữ/cấu hình người mua. Sản phẩm có tên song ngữ, HS Code, cân nặng, kích thước, tồn kho và giá theo bậc. |
| `Order`, `CustomsDocument` | Đơn hàng, quốc gia, tiền tệ và tỷ giá lúc đặt, trạng thái, dữ liệu invoice/packing list, hash và chữ ký RSA. |
| `CountryConfig`, `ExchangeRate`, `Voucher` | Cấu hình thị trường và bảng cước, tỷ giá cache, mã giảm giá và điều kiện dùng. |
| `EventLog`, `EmailCampaign`, `AuditLog` | Sự kiện web và UTM, lịch email/giờ UTC, nhật ký thao tác và tín hiệu an toàn vận hành. |

**Nguồn dữ liệu.** Dữ liệu minh họa do seed tự tạo. Mã dự kiến tạo 64 sản phẩm thuộc 4 ngành hàng, 8 xưởng, 450 đơn trong khoảng 180 ngày và hàng nghìn event. Web còn có đường ghi event khi người dùng thao tác. Tỷ giá có đường gọi API ngoài, cache MongoDB và dữ liệu dự phòng. Khi hoàn thiện báo cáo, trích số đếm thực tế theo collection, ngày đầu/cuối, quốc gia, danh mục, tình trạng đơn và loại event. Ghi rõ đâu là số liệu seed và đâu là các phiên thao tác kiểm thử.

## 4. Xây dựng hệ thống và tích hợp dịch vụ

| Yêu cầu đề tài số 5 | Triển khai trong repository | Phần cần xác minh hoặc hoàn thiện |
| --- | --- | --- |
| Website VI/EN và đa tiền tệ động | Routes song ngữ, bảng dịch React, 11 đồng tiền, API tỷ giá có cache 6 giờ, tùy chọn refresh và fallback. [Nguồn mã](../backend/src/services/exchangeRateService.js) | Chụp cùng một sản phẩm ở VI/EN và USD/JPY. Kiểm tra nhãn chưa dịch ở checkout và cổng nội bộ, đối chiếu nguồn tỷ giá live/cache/fallback. |
| Tự ước tính thuế và ship theo nước | 12 thị trường, bảng giá cho DHL/FedEx/UPS/EMS, cân quy đổi và bậc 0,5 kg, HS Code/ngưỡng thuế/VAT, voucher và DDP/DAP. [Nguồn mã](../backend/src/services/landedCostService.js) | Lập ca kiểm thử đổi quốc gia, hãng, mốc khối lượng, mã ưu đãi, DDP/DAP. Gắn nhãn các biểu phí/thuế là dữ liệu minh họa. |
| Invoice và Packing List mẫu có chữ ký số | PDFKit dựng bộ chứng từ, có QR, barcode Code128 và dấu RSA. Server ký payload chứng từ được chuẩn hóa và đối chiếu hash/chữ ký tại cổng xác minh. [Nguồn mã](../backend/src/services/documentService.js) | Tải, mở và kiểm tra đủ hai trang với giỏ demo. Chứng minh QR mở đúng trang xác minh. Mô tả chữ ký ở mức payload nghiệp vụ, vì PDF được dựng từ dữ liệu và kiểm tra qua cổng của dự án. |
| Thanh toán và tích hợp hỗ trợ | Thanh toán thẻ được mô phỏng nội bộ. VietQR tạo QR theo số tiền quy đổi sang VND. Hệ thống tính lại tổng tiền ở server, có HMAC, nhật ký, bản đồ và gợi ý thêm sản phẩm trong phần cân dư. [Nguồn mã](../backend/src/routes/orders.js) | Trình bày rõ ranh giới mô phỏng. Việc xác thực giao dịch qua cổng thanh toán và đối soát là phần mở rộng nếu đưa hệ thống vào sử dụng. |
| International SEO và quảng bá quốc tế | Canonical, `hreflang`, metadata, sitemap, ba landing page theo thị trường có UTM và voucher. [SEO](../backend/src/routes/seo.js) · [Chiến dịch](../backend/src/routes/marketing.js) | Kiểm tra HTML từ Express sau build. Thu minh chứng traffic bằng phiên truy cập có UTM và đơn thử. Trình bày Google Ads, Meta, Pinterest là kênh mục tiêu của chiến dịch mẫu. |
| Email theo múi giờ | Luxon tính giờ gửi địa phương và UTC. Có lưu lịch, preview HTML và mô phỏng trạng thái gửi/mở/bấm. [Nguồn mã](../backend/src/services/emailService.js) | Demo giờ địa phương khác nhau ở Mỹ, Đức và Nhật. Nếu cần chứng minh email tới hộp thư, tích hợp bộ gửi sandbox và job xử lý email đến hạn. |
| Dashboard theo quốc gia và tiền tệ | ECharts có choropleth, xu hướng theo tháng, đối chiếu ship/bỏ giỏ, thông quan/vận chuyển, UTM/email và nhật ký. Có lọc chéo, drill-down và Socket.IO. [Frontend](../frontend/src/features/admin/AdminDashboardPage.jsx) · [API](../backend/src/routes/analytics.js) | Sửa cách đo bỏ giỏ và thời gian thực tế. Giải thích bản đồ tô màu theo USD, tooltip quy đổi theo tiền của thị trường bằng tỷ giá hiện tại. Khi cần doanh thu theo tiền giao dịch, gom theo `currency` và cộng `totalLocal` cùng loại tiền. |

### Luồng báo giá và đặt đơn

```mermaid
flowchart LR
    B["Người mua"] -->|"Giỏ, quốc gia, tiền tệ, UTM"| Q["Báo giá và checkout"]
    P[("Product, CountryConfig, Voucher, ExchangeRate")] -->|"Giá, tồn kho, phí và tỷ giá"| Q
    Q -->|"Báo giá và xác nhận đơn"| B
    Q -->|"Đơn, thông tin thanh toán và timeline"| O[("Order")]
    Q -->|"Payload, hash và chữ ký RSA"| I[("CustomsDocument")]
    Q -->|"Lịch xác nhận"| M[("EmailCampaign")]
    Q -->|"Sự kiện mua"| E[("EventLog")]
    B -->|"Sự kiện duyệt và giỏ"| E
    O --> S["API phân tích"]
    E --> S
    S --> A["Dashboard quản trị"]
```

1. Đọc sản phẩm, số lượng, trọng lượng và kích thước. Áp bậc giá theo lượng, tính trọng lượng thực và quy đổi theo thể tích, lấy trọng lượng tính cước theo nấc 0,5 kg.
2. Tính báo giá cho các hãng theo nước đến. Áp cấu hình HS Code, ngưỡng, VAT/GST và voucher. Theo mô hình dự án, DDP thu trước thuế ước tính, DAP hiển thị phần thuế ước tính nhưng loại khỏi tổng thu ngay.
3. Khi checkout, server làm lại báo giá, kiểm tra toàn vẹn dữ liệu số tiền, kiểm tồn kho, cập nhật tồn và lưu đơn. Sau đó sinh chứng từ, tạo lịch email và ghi sự kiện mua hàng dùng cho Dashboard.
4. Nhân viên vận hành cập nhật timeline từ xử lý, đóng gói, thông quan đến giao hàng. Khách theo dõi lịch sử đơn và chứng từ đặt hàng.

### An toàn và các việc cần rà trước khi công khai

- Mã xác thực dùng bcrypt, JWT/cookie, phân quyền API, Helmet, giới hạn request, kiểm tra origin và ghi nhật ký. Phần checkout cần kiểm tra rằng bước chuẩn bị và xác thực thanh toán được bắt buộc đối với luồng được chọn, đồng thời xử lý gửi lặp hoặc lỗi giữa bước trừ kho và lưu đơn.
- Tuyến tải và lấy dữ liệu chứng từ kiểm quyền theo chủ đơn hoặc vai trò Admin/Ops. Cổng xác minh công khai trả trạng thái chữ ký và thông tin định danh chứng từ. Seller xem các dòng hàng của xưởng trong cổng riêng.
- Workspace hiện có `backend/.env` và khóa RSA riêng trong `backend/.keys/`. Khi tạo gói nộp hoặc repository chia sẻ, sử dụng `.env.example`, loại file cấu hình thật và khóa riêng, đồng thời tạo khóa và bí mật riêng cho môi trường chạy.

## 5. Tiếp thị số và phát triển traffic

| Hoạt động | Minh chứng cho báo cáo |
| --- | --- |
| Technical SEO | Chụp mã nguồn HTML của một cặp trang sản phẩm VI/EN và `sitemap.xml`. Chụp Lighthouse Mobile cho trang chủ và một trang sản phẩm từ bản Express đã build. |
| Chiến dịch UTM | Mở landing page Mỹ cho mây tre đan, Đức cho cà phê hoặc Nhật cho gốm. Chụp URL gắn UTM, event trong hệ thống và đơn xuất hiện dưới nguồn tương ứng trên Dashboard. |
| Voucher | Chọn voucher hợp lệ trong đúng thị trường. Ghi giá trước/sau, điều kiện áp dụng và bằng chứng đơn có mã voucher. |
| Email theo múi giờ | Lập cùng một giờ địa phương cho hai thị trường. Chụp lịch UTC khác nhau và preview email. Ghi rõ chỉ số mở/bấm tạo từ kịch bản mô phỏng. |

## 6. Dashboard tương tác

| Thành phần | Câu hỏi kinh doanh khi bảo vệ |
| --- | --- |
| Bản đồ thế giới | Thị trường nào có tổng giá trị đơn cao? Tooltip có hiển thị USD và giá trị quy đổi theo tiền của thị trường? |
| Phí ship và bỏ giỏ | Thị trường hoặc nhóm giỏ nào đồng thời có tỷ lệ cước cao và tỷ lệ bỏ giỏ cao? Đọc số lượt đủ điều kiện và ghi rõ mối liên hệ quan sát được trên dữ liệu mô phỏng. |
| Thời gian thông quan/vận chuyển | Thị trường và hãng nào có thời gian trung bình cao? Thời lượng nào là dự kiến, thời lượng nào được đo từ đơn đã hoàn thành? |
| Doanh thu và UTM | Doanh thu thay đổi thế nào theo tháng? Nguồn chiến dịch nào mang lại nhiều đơn trong cửa sổ đã chọn? |
| Email và an toàn vận hành | Trạng thái chiến dịch mô phỏng ra sao? Những loại sự kiện đăng nhập, thanh toán, hủy đơn hoặc traffic bất thường nào được ghi nhận? |

Dashboard đã có bộ lọc theo số ngày, quốc gia, danh mục và nguồn UTM, cùng thao tác click biểu đồ để lọc và mở danh sách đơn. Khi nghiệm thu, chọn một thị trường rồi đối chiếu KPI, tooltip và drill-down với các đơn có cùng bộ lọc. Số liệu mẫu cần được ghi chú trên màn hình hoặc ảnh báo cáo.

## 7. Kiểm thử, đánh giá và demo

### Kết quả rà soát hiện tại

- `npm.cmd run build` thành công với Node.js 22.14.0. Vite cảnh báo bundle JS chính khoảng 1,54 MB sau minify. Dùng Lighthouse để đo tác động trước khi quyết định tách bundle.
- Backend chạy trên MongoDB thử nghiệm riêng. Lần seed đầu tạo 64 sản phẩm, 450 đơn, 3.610 event, 120 bản ghi email và 42 audit log. API health, sản phẩm, quốc gia và chiến dịch trả HTTP 200. Bản build Express trả HTTP 200 và có `hreflang` trên `/en`, `/vi` và `/sitemap.xml`.
- Luồng API với sản phẩm gốm giao sang Nhật bằng JPY đã trả báo giá, chuẩn bị thanh toán mô phỏng và tạo đơn thành công. Tải được PDF hai trang, cổng xác minh trả chữ ký RSA hợp lệ. Tài khoản vận hành đổi được trạng thái sang `packed`. Dashboard và drill-down tìm được đơn mới theo bộ lọc Nhật Bản và Pinterest. API đơn của người mua, của xưởng và danh sách email cũng trả HTTP 200.
- Trong lần chạy này, API tỷ giá ngoài không phản hồi thành công và server chuyển sang bộ tỷ giá dự phòng. Tích hợp live cần được thử lại trên mạng dùng khi bảo vệ.
- Kết quả đọc mã xác nhận có các luồng website, dịch vụ, marketing và BI nêu trên. Chất lượng bản dịch, giao diện mobile, các vai trò và toàn bộ demo từ đầu đến cuối cần kiểm bằng trình duyệt.
- Chưa có điểm Lighthouse, số đo độ trễ hay video HD trong bộ tài liệu project ở thời điểm rà soát.

### Chạy ứng dụng

1. Bảo đảm có Node.js, npm và MongoDB. Nếu thiếu dependencies, từ thư mục gốc chạy `npm.cmd run install:all`. Dùng `backend/.env.example` làm mẫu cấu hình khi cài trên máy mới.
2. Dùng `npm.cmd run dev` để phát triển. Mặc định Vite dùng `localhost:5173`, API dùng `localhost:5000`.
3. Để quay demo và đo SEO, chạy `npm.cmd run build`, sau đó `npm.cmd start`. Mở `http://localhost:5000/en` hoặc `/vi`. Khi trình diễn qua Express, cấu hình `CLIENT_URL` và `PUBLIC_BASE_URL` theo đúng địa chỉ demo để QR và SEO trỏ đúng.
4. Dùng các cổng đăng nhập theo vai trò trong [README](../README.md). Chuẩn bị cơ sở dữ liệu demo riêng vì backend tự seed khi chưa có sản phẩm và script kiểm tra hiện có tạo dữ liệu thử.

### Kịch bản bảo vệ

1. Vào landing page `/en/campaigns/jp-artisan-ceramics` qua link gắn UTM rồi tìm một sản phẩm gốm. Đổi VI/EN và USD/JPY để xem sự thay đổi.
2. Thêm hàng, so sánh hai báo giá, chọn thị trường Nhật và áp voucher phù hợp. Thanh toán bằng luồng mô phỏng và ghi lại mã đơn.
3. Mở đơn, tải và mở Invoice/Packing List, xác minh qua QR. Dùng tài khoản vận hành xem đơn và cập nhật mốc xuất khẩu.
4. Vào Dashboard bằng tài khoản quản trị, tìm đơn vừa tạo, click Nhật trên bản đồ, đọc tương quan phí ship/bỏ giỏ và mở drill-down.
5. Xem dữ liệu UTM, lập lịch email theo hai múi giờ, mở HTML sản phẩm để chỉ ra `hreflang`. Chốt bằng bảng kết quả kiểm thử, một nhận định kinh doanh và giới hạn dữ liệu.

### Thứ tự làm tiếp

| Ưu tiên | Việc | Xong khi |
| --- | --- | --- |
| P0 · Chạy demo ổn định | Chạy một lượt từ landing page → buyer checkout → chứng từ → operator → Dashboard. Kiểm thêm seller, quản trị, giao diện mobile, tải PDF và QR. | Có cả mã đơn và bằng chứng đơn đi hết luồng. Ghi trạng thái đạt/chưa đạt cho từng ca theo vai trò. |
| P0 · Làm đúng KPI bỏ giỏ và vận chuyển | Suy ra bỏ giỏ theo giỏ/phiên có cửa sổ chờ, loại trùng và liên kết với event mua. Hiển thị số mẫu và tỷ lệ cước theo cùng tập giỏ. Dùng mốc timeline để tính thời lượng trên đơn đủ dữ liệu, giữ thời lượng báo giá để so sánh. | Một phiên mua và một phiên hết hạn cho ra đúng kết quả. Một đơn có đủ mốc cho ra đúng thời gian thông quan và giao hàng. |
| P0 trước khi chia sẻ bản chạy | Thử quyền chứng từ theo tài khoản trên môi trường nộp. Rà khóa/cấu hình, xử lý đơn lặp và các bước ghi đơn, tồn kho, chứng từ. | Người mua xem đúng đơn của mình. Chứng từ công khai chỉ hiện trường xác minh. Thử gửi lại thao tác đặt hàng mà chỉ sinh một đơn và trừ kho một lần. |
| P1 · Bổ sung minh chứng | Chụp Lighthouse Mobile, chụp web/BI, xuất thống kê MongoDB, kiểm thử thực tế tính phí, email, SEO, quyền truy cập và đo độ trễ của báo giá/checkout/Dashboard. | Có bảng gồm ca, dữ liệu đầu vào, kỳ vọng, thực tế, trạng thái và ảnh/log. Chỉ ghi số đo đã thu được. |
| P1 · Đóng gói báo cáo và demo | Hoàn thiện báo cáo 8 chương, sơ đồ kiến trúc/luồng/collection, ảnh UI, cách tính, phân tích KPI, trích dẫn IEEE và video demo HD có thuyết minh hoặc phụ đề. | Báo cáo từ 40 trang theo PDF, chưa tính mục lục và phụ lục code. Demo trực tiếp chạy được và có video dự phòng. |

## 8. Tài liệu tham khảo và hồ sơ nộp

- Đề bài môn Thương mại điện tử ECOM430984, 4 trang. Yêu cầu chung nằm ở mục I. Nội dung chuyên biệt đề tài số 5 lấy từ ảnh chụp đính kèm.
- [README của VietBridge Export](../README.md) cung cấp cách chạy và đường dẫn vào từng khu vực. Các đường dẫn mã nguồn ở trên là căn cứ xác nhận triển khai hiện tại.
- Ở bản nộp, lập danh mục IEEE cho tài liệu công nghệ và nguồn dữ liệu thực sự sử dụng, thêm trích dẫn tương ứng trong các chương. Bổ sung bảng thống kê mô tả, ảnh Lighthouse, kết quả kiểm thử và video HD trước ngày bảo vệ.
