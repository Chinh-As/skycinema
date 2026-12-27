# Quy chuẩn biến môi trường SkyCinema

Tài liệu này là hướng dẫn chung cho mọi thành viên. Các `.env.example` là mẫu theo nơi chạy; không gộp ba DATABASE_URL, PORT của ba dịch vụ vào một file vì chúng trùng tên nhưng khác giá trị. File `.env` thật đã bị Git bỏ qua.

## Chọn đúng môi trường

| Cách chạy                   | Mẫu và file đích                                                                                      | Frontend                          | API/Database                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------- |
| Docker Compose toàn bộ      | `.env.example` → `.env` ở gốc                                                                         | localhost:8080                    | DNS `core`, `payment`, `notification` bên trong Docker                          |
| npm toàn bộ trên máy        | mỗi `services/<tên>/.env.example` → `.env` trong cùng dịch vụ; `apps/web/.env.example` → `.env.local` | localhost:5173                    | dịch vụ localhost:3001/3002/3003; DB localhost:5541/5542/5543                   |
| Frontend local + Core cloud | `docs/env/frontend-cloud/.env.example` → `apps/web/.env.local`                                        | localhost:5173                    | Vite proxy → https://skycinema.onrender.com                                     |
| Web cloud                   | cấu hình Vercel và Render riêng                                                                       | https://skycinema-ecru.vercel.app | Core https://skycinema.onrender.com; Payment/Notification chưa nghiệm thu cloud |

Không dùng `.env` ở gốc để cấu hình `npm run dev` của từng service. dotenv đọc `.env` theo thư mục làm việc; npm workspace chạy tại thư mục service. Compose không tự nạp `.env` trong service; nó dùng các giá trị được truyền trong compose.yaml. Biến môi trường đã có trong Terminal được ưu tiên hơn file env.

## Cổng thống nhất

| Thành phần               | npm trên máy | Trong Docker                |
| ------------------------ | ------------ | --------------------------- |
| Web                      | 5173         | 8080                        |
| Core                     | 3001         | core:3001                   |
| Payment                  | 3002         | payment:3002                |
| Notification             | 3003         | notification:3003           |
| Core DB                  | 5541         | core-db:5432                |
| Payment DB               | 5542         | payment-db:5432             |
| Notification DB          | 5543         | notification-db:5432        |
| Mailpit SMTP / giao diện | 1025 / 8025  | mailpit:1025 / mailpit:8025 |

Với npm, database và Mailpit có thể chạy bằng Compose; không cần đồng thời chạy thêm các container API cùng cổng. Các mật khẩu local trong root và URL mẫu dịch vụ khớp nhau. Nếu đổi mật khẩu DB, đồng bộ URL local; đổi env không tự đổi mật khẩu trong volume Postgres đã có.

## Tên biến và quy tắc URL

| Biến                          | Dùng ở đâu               | Quy ước                                                                               |
| ----------------------------- | ------------------------ | ------------------------------------------------------------------------------------- |
| VITE_API_URL                  | trình duyệt              | `/api/v1`; giữ proxy cùng origin                                                      |
| CORE_PROXY_TARGET             | Vite dev server          | origin Core, không thêm `/api/v1`; localhost:3001 hoặc https://skycinema.onrender.com |
| DATABASE_URL                  | riêng từng backend       | DB của chính service; không đưa xuống frontend                                        |
| APP_BASE_URL / APP_PUBLIC_URL | Core                     | URL web, npm 5173; Compose 8080; cloud domain Vercel                                  |
| PAYMENT_FRONTEND_URL          | Payment                  | cùng URL web ở trên                                                                   |
| PAYMENT_API_BASE_URL          | Core                     | origin Payment, không có `/api/v1`                                                    |
| NOTIFICATION_API_URL          | Core, email tài khoản    | URL Notification có hậu tố `/api/v1`                                                  |
| NOTIFICATION_API_BASE_URL     | Core, email giao dịch/vé | origin Notification, không có `/api/v1`                                               |
| PAYMENT_CALLBACK_URL          | Payment                  | URL Core đầy đủ kết thúc `/api/v1/internal/bookings/payment-callback`                 |
| PAYMENT_REFUND_CALLBACK_URL   | Payment                  | URL Core đầy đủ kết thúc `/api/v1/internal/bookings/refund-callback`                  |
| CORS_ORIGIN                   | backend                  | danh sách origin phân cách dấu phẩy, không chứa đường dẫn                             |
| TRUST_PROXY_HOPS              | backend                  | npm trực tiếp 0; Compose theo cấu hình hiện tại 1; cloud theo reverse proxy thực tế   |

Hai URL Notification là hai hợp đồng đang dùng trong code, không đổi tên hoặc gộp chúng chỉ trong file env. `GOOGLE_REDIRECT_URI` phải nằm cùng origin với `APP_BASE_URL` (đi qua proxy frontend `/api/v1/auth/google/callback`, ví dụ `https://skycinema-ecru.vercel.app/api/v1/auth/google/callback` trên cloud — không trỏ thẳng domain `onrender.com`, để cookie `sky_oauth_state` và `sky_refresh_token` nằm cùng domain; nếu bỏ trống hoặc cấu hình lệch origin, Core sẽ tự chuẩn hóa về `${APP_BASE_URL}/api/v1/auth/google/callback`) và phải khớp Authorized redirect URI đã đăng ký trên Google Cloud Console. Không dùng key Gemini/TMDB/Google trong VITE_*.

## Khóa nào cần khớp giữa dịch vụ

| Biến                        | Những bên cùng giá trị                           |
| --------------------------- | ------------------------------------------------ |
| PAYMENT_SERVICE_SECRET      | Core và Payment                                  |
| PAYMENT_CALLBACK_SECRET     | Core và Payment                                  |
| NOTIFICATION_SERVICE_TOKEN  | Core và Notification — email tài khoản           |
| NOTIFICATION_SERVICE_SECRET | Core và Notification — email giao dịch/vé        |
| NOTIFICATION_PAYLOAD_KEY    | chỉ Notification; đúng 64 ký tự hex              |
| JWT_ACCESS_SECRET           | chỉ Core                                         |
| METRICS_TOKEN               | từng backend; có thể dùng token riêng khi deploy |
| TMDB_READ_ACCESS_TOKEN      | CLI import phim của Core; không cần cho frontend |
| GEMINI_API_KEY              | Core, do leader cấu hình riêng                   |

Mẫu chỉ chứa khóa local công khai. Khi deploy phải sinh khóa mới, tối thiểu 32 ký tự theo schema; không sao chép khóa production vào tài liệu. Root `.env.example` dùng chung khóa local cho Compose. Ví dụ service npm dùng đúng cùng khóa để tích hợp.

PAYMENT_SIMULATION_ENABLED và PAYMENT_CALLBACK_ENABLED mặc định false ở cả Core/Payment. Khi demo local tích hợp cần chủ động bật ở cả hai rồi khởi động lại. DEMO_EMAIL_ENABLED=true trong mẫu local chỉ dùng Mailpit; tắt khi đổi sang nhà cung cấp email cloud. Không tự bật simulator trên cloud khi chưa kiểm tra quyền và luồng tích hợp.

## Link dùng chung hiện có

- Web: https://skycinema-ecru.vercel.app
- Core API: https://skycinema.onrender.com/api/v1
- Swagger: https://skycinema.onrender.com/docs
- Readiness: https://skycinema.onrender.com/api/v1/ready

Không cần chia sẻ DATABASE_URL cloud hoặc secret để thành viên làm frontend. Với bản đang ở main trước khi có cập nhật loadEnv của Vite, có thể đặt `$env:CORE_PROXY_TARGET="https://skycinema.onrender.com"` trước khi chạy npm dev. Chi tiết tại [hướng dẫn cloud cho nhóm](team-cloud-env.md).

## Bắt đầu cho từng người

- An làm frontend/film, Nhật làm auth, Việt làm cinema, Thái làm booking: dùng frontend local + Core local khi sửa API; chỉ dùng Core cloud khi muốn xem giao diện với dữ liệu chung.
- Chính cấu hình Payment/Notification và secrets production riêng trong dashboard của nhà cung cấp.
- Không chạy reset/seed/E2E có ghi dữ liệu tùy ý lên database cloud dùng chung. Không ghi đè file `.env` thật đang có; đối chiếu từng biến còn thiếu.
