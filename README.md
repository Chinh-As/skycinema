# SkyCinema - Hệ thống đặt vé xem phim

SkyCinema là đồ án nhóm 5 thành viên, xây dựng một React SPA và ba dịch vụ Express theo SOA: **Core, Payment, Notification**. Hệ thống hỗ trợ guest/customer đặt vé, email QR, vận hành rạp, soát vé và báo cáo.

**Cập nhật 28/12/2026:** các luồng bắt buộc đã có mã nguồn và kiểm thử. Bản cloud đang hoạt động; các thay đổi hardening mới về Ed25519, Context/reducer, Redocly và hiệu năng đã kiểm chứng local, **chưa được coi là đã deploy lên cloud**. Xem [kết quả kiểm thử](docs/testing/acceptance-2026-12-28.md) để biết phạm vi và các giới hạn còn lại.

## Truy cập

| Thành phần           | Local Compose              | Cloud                                             |
| -------------------- | -------------------------- | ------------------------------------------------- |
| SPA                  | http://localhost:8080      | https://skycinema-ecru.vercel.app                 |
| Core Swagger         | http://localhost:3001/docs | https://skycinema.onrender.com/docs               |
| Payment Swagger      | http://localhost:3002/docs | https://skycinema-payment.onrender.com/docs       |
| Notification Swagger | http://localhost:3003/docs | https://skycinema-notification.onrender.com/docs  |
| Mailpit              | http://localhost:8025      | Chỉ dùng local; cloud gửi qua SMTP cấu hình riêng |

Mỗi service có `/api/v1/health`, `/api/v1/ready` và `/openapi.json`. SPA cloud gọi Core qua rewrite `/api/*` của Vercel. URL cloud không bảo đảm toàn bộ service đang chạy cùng commit; phải đối chiếu deployment khi nghiệm thu một bản phát hành cụ thể.

## Khởi động

Cần Git, Docker + Docker Compose; dùng Node.js **>=22.22.0** và npm nếu chạy công cụ ngoài container.

```sh
npm ci
docker compose up --build -d --wait
```

Compose tự tạo ba PostgreSQL, migrate, seed dữ liệu demo Core rồi mở server; không cần migrate/seed thủ công sau lệnh trên. Web chỉ mở khi các service cần thiết healthy. Database dùng volume riêng theo project.

Tài khoản demo local:

| Vai trò  | Email                     |
| -------- | ------------------------- |
| Admin    | `admin@skycinema.demo`    |
| Manager  | `manager@skycinema.demo`  |
| Staff    | `staff@skycinema.demo`    |
| Customer | `customer@skycinema.demo` |
| Guest    | Không cần tài khoản       |

Mật khẩu mẫu local: `SkyCinema@2026`; xem [Auth README](services/core/src/modules/auth/README.md) và seed để biết phạm vi rạp được gán. Đây là tài khoản dành cho demo, không dùng cho dữ liệu thật. Không công bố tài khoản/khóa production trong video.

Để thử **Ed25519 bắt buộc**, tạo khóa local riêng rồi truyền env:

```sh
node scripts/generate-service-keys.mjs
docker compose --env-file .env.service-auth.local up --build -d --wait
```

Không truyền env thì vẫn dùng `legacy` phục vụ chuyển đổi bản cũ. Muốn nghiệm thu Ed25519 phải dùng `SERVICE_AUTH_MODE=ed25519`. [Hướng dẫn khóa, scope và rollout Render](docs/service-auth-ed25519.md). Không seed/reset cloud hoặc dùng `down -v` với volume cần giữ.

Phát triển: cấu hình env từng service theo [.env.example](.env.example) và [hướng dẫn môi trường](docs/environment.md), chuẩn bị database local rồi chạy `npm run dev`. SPA dev mặc định http://localhost:5173.

## Thành viên và phạm vi phụ trách

| MSSV     | Thành viên         | Phạm vi phụ trách                                                                     |
| -------- | ------------------ | ------------------------------------------------------------------------------------- |
| 24120403 | Nguyễn Lê Đức Nhật | Auth, hồ sơ, quản trị tài khoản, JWT/refresh, RBAC, Google OAuth                      |
| 24120253 | Đặng Quốc An       | Phim/thể loại, trang chủ, lịch chiếu công khai, SSR chia sẻ, trợ lý                   |
| 24120244 | Phan Văn Việt      | Rạp/phòng/ghế, suất chiếu, giá vé, combo, vận hành rạp                                |
| 24120224 | Nguyễn Anh Thái    | Chọn/giữ ghế, checkout, vé/tra cứu/hủy, check-in, đồng bộ ghế                         |
| 24120271 | Nguyễn Trung Chính | Payment/Notification, tích hợp và triển khai, điều phối báo cáo/kiểm thử; trưởng nhóm |

Bảng là phạm vi phụ trách, không gán toàn bộ lịch sử một module cho một người. Các thành viên có sửa tích hợp chéo. Không tự suy giờ làm hoặc điểm từ số commit.

## Chức năng và các màn hình chính

- Khách: `/`, `/movies`, `/movies/:movieId`, `/showtimes`; tìm không dấu/autocomplete, lọc rạp/ngày/định dạng/khung giờ.
- Đặt vé: `/showtimes/:showtimeId/seats`, `/checkout/:holdId`, `/payments`, `/bookings/:bookingId`, `/lookup`, `/bookings`; guest checkout, combo, QR và lịch sử.
- Tài khoản: `/register`, `/verify-email`, `/login`, `/forgot-password`, `/reset-password`, `/profile`; đăng nhập Google khi môi trường đã cấu hình.
- Quản trị: `/admin`, `/admin/movies`, `/admin/genres`, `/admin/cinemas`, `/admin/cinemas/:cinemaId/rooms`, `/admin/rooms/:roomId/seats`, `/admin/showtimes`, `/admin/pricing`, `/admin/combos`, `/admin/bookings`, `/admin/check-in`, `/admin/users`, `/admin/reports`.
- SSR chỉ dùng `/share/movies/:movieId`; phần chính là CSR SPA. Trợ lý Mây chỉ tra cứu dữ liệu công khai; không tự đặt/hủy/thanh toán.

Các route có tham số dùng ID thật từ API, không tự ghép UUID mẫu vào cloud. Manager/staff bị giới hạn phạm vi rạp ở server, không chỉ bằng nút trên UI.

## Kiến trúc và công nghệ

```mermaid
flowchart LR
  Browser[React SPA / Vercel] -->|REST JSON| Core[Core / Express]
  Core --> CoreDB[(Core PostgreSQL)]
  Core -->|API key + service JWT khi bật strict| Payment[Payment / Express]
  Core -->|API key + service JWT khi bật strict| Notification[Notification / Express]
  Payment --> PaymentDB[(Payment PostgreSQL)]
  Notification --> NotificationDB[(Notification PostgreSQL)]
  Payment -->|Callback HMAC| Core
  Notification --> SMTP[Mailpit local / SMTP cloud]
```

- React 19, Vite, TypeScript, Router 8 Data Mode, TanStack Query 5; route object/lazy/loader/action và route lồng nhau.
- Tailwind CSS 4, component shadcn/ui tùy biến, Recharts; react-hook-form + Zod 4.
- Context + reducer thuần cho chọn ghế: state/dispatch qua provider; effect/API/timer nằm ngoài reducer. AuthContext giữ access token trong bộ nhớ.
- Node.js 22+, Express 5 ESM, PostgreSQL 17, Knex 3, Zod-to-OpenAPI 3.1.
- JWT/refresh rotation, cookie bảo vệ, role/ownership/cinema scope; API key, service JWT Ed25519 opt-in theo rollout, callback HMAC và idempotency.
- Pino/request ID, health/readiness, timeout/pool/rate limit, worker outbox/refund/email; Nodemailer + QR.

[ERD tổng hợp 34 bảng](docs/database/skycinema-erd.md) và [snapshot schema/index/constraint](docs/database/schema-snapshot.json). Chỉ Core đọc/ghi DB Core, tương tự hai dịch vụ còn lại; không có FK xuyên database.

## Chính sách nghiệp vụ

- Giữ ghế tối đa 5 phút, tối đa 8 chỗ; ghế đôi tương ứng 2 chỗ; server quyết định thời hạn và tổng tiền.
- Ngừng bán online trước giờ chiếu 15 phút; thời hạn giữ không vượt mốc đóng bán.
- Giá lưu snapshot theo đơn. Phân biệt loại ghế vật lý với nhóm vé Người lớn/HSSV-U22, đơn/đôi.
- Hủy đơn chưa trả tiền giải phóng ghế; khách tự hủy đơn đã trả tiền trước giờ chiếu ít nhất 60 phút và chưa check-in thì hoàn toàn bộ theo chính sách demo.
- Hủy suất do sự cố rạp dừng bán/check-in, vô hiệu vé, hoàn cả vé và combo, kể cả sát giờ hoặc vé đã check-in. [Chi tiết](docs/showtime-incidents-and-refunds.md).
- Callback trùng/đến muộn không tạo vé/hoàn tiền trùng hoặc làm sống lại đơn hết hạn/hủy.
- Mỗi lượt vào có vé QR check-in một lần; tra cứu kiểm tra mã + email và che thông tin theo quyền.

**Dự án chỉ dùng thanh toán giả lập.** Phần MoMo Sandbox đã được loại khỏi phạm vi theo yêu cầu nhóm; không cần đăng ký/cấp khóa MoMo. Giữ lịch sử migration đã áp dụng để database cũ vẫn nâng cấp được.

## Kiểm thử và chất lượng

```sh
npm run typecheck
npm run lint -- --quiet
npm run format:check
npm run check:migrations
npm run build
npm run openapi-lint
npm run test:coverage
```

Bộ đầy đủ cần các URL database test riêng (`CORE_TEST_DATABASE_URL`, `CINEMAS_TEST_DATABASE_URL`, `MOVIES_TEST_DATABASE_URL`, `PAYMENT_TEST_DATABASE_URL`, `NOTIFICATION_TEST_DATABASE_URL`) và Mailpit; đặt `REQUIRE_PG_TESTS=1`, chạy `npm run test:week1:coverage`. Không trỏ URL test vào database cloud/dữ liệu cần giữ. Xem [báo cáo kiểm thử](docs/testing/acceptance-2026-12-28.md) và workflow CI để tái hiện.

Sau khi Compose healthy:

```sh
npx playwright install chromium
npm run test:e2e
```

Các ca operations cần database test riêng như workflow; mặc định Playwright mở http://localhost:8080. Có thể đặt `E2E_BASE_URL`, `CORE_API_URL`, `MAILPIT_API_URL` khi dùng cổng khác.

Kết quả local mới nhất: **1.255 test / 98 file qua; 64 E2E qua trên Compose; coverage lines 84,86%**. Lighthouse Docker ba lượt **69/95/99**, trung vị **95**; còn dao động, chưa phải kết quả cloud sau deploy. Redocly lint thật qua ở cả legacy và Ed25519. [Bằng chứng tổng hợp](docs/evidence/hardening-20261228.json).

CI chạy typecheck/lint/format, build/audit, lint OpenAPI hai chế độ, test/coverage và Compose E2E. Kết quả local không thay thế trạng thái GitHub Actions của commit được nộp.

## Tài liệu bàn giao và demo

- [Mục lục tài liệu](docs/README.md).
- [ERD tổng hợp](docs/database/skycinema-erd.md).
- [Kết quả kiểm thử và giới hạn](docs/testing/acceptance-2026-12-28.md).

Báo cáo PDF cuối và video chưa được tạo trong đợt này theo phạm vi Chính yêu cầu. Nhóm còn phải chốt giờ làm thực tế, tỷ lệ đóng góp, mã nhóm, quyền truy cập repo của giảng viên và liên kết nộp video. Không tự điền số mẫu trong template vào dữ liệu thật.
