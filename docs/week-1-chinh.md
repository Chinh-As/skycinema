# Bàn giao tuần 1 — Nguyễn Trung Chính

Phạm vi: Payment/Notification độc lập, giao diện mẫu, kiểm thử và chuẩn bị tích hợp. Không xác nhận đã ghép Core thật, hoàn tiền, email vé/QR, JWT hay deploy cloud.

## Sản phẩm và nơi làm tiếp

| Đầu việc                                  | Nơi triển khai                                                                    | Cách xác minh                                                                   |
| ----------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Thiết kế bảng Payment/Notification        | `docs/database/payments-notifications-reports.md`                                 | Đọc ERD, trạng thái, khóa và ownership                                          |
| Migration/seed nghiệp vụ                  | `services/payment/{migrations,seeds}`, `services/notification/{migrations,seeds}` | Integration test chạy migration/seed, kiểm tra ràng buộc và không reset dữ liệu |
| Tạo/tra cứu giao dịch                     | `services/payment/src/modules/transactions`                                       | Unit/HTTP + PostgreSQL integration                                              |
| Callback HMAC, outbox, retry hữu hạn      | `services/payment/src/modules/callbacks`                                          | Unit/HTTP + PostgreSQL integration + Core giả lập                               |
| Email mẫu vào Mailpit, lịch sử gửi        | `services/notification/src/modules/demo-email`                                    | Notification integration với SMTP Mailpit                                       |
| Giao diện thanh toán/kết quả 4 trạng thái | `apps/web/src/features/payments`                                                  | RTL + Playwright, đủ ba kích thước màn hình                                     |
| Swagger, README, demo                     | README từng service, `services/payment/CALLBACK_DEMO.md`, file này                | `/docs`, `/openapi.json`, các lệnh dưới                                         |
| Leader: PR/ERD và cấu hình triển khai     | PR nhóm; `apps/web/vercel.json`, Dockerfile, Compose, CI                          | Review đã báo trong chat; xác minh cấu hình local, chưa deploy cloud            |

## Demo giao diện — CMD

```cmd
npm run dev -w @skycinema/web
```

Mở `http://localhost:5173/payments?bookingRef=SKY-DEMO-0001`. Thử thành công → xác nhận → kết quả → tải lại. Thử tương tự với thất bại, hết hạn và chờ bằng bộ điều khiển mẫu. Trang kết quả không phát hành vé hay khẳng định đã thu tiền thật.

```cmd
set E2E_BASE_URL=http://localhost:5173
npm run test:e2e -- tests/e2e/payment-preview.spec.ts
```

## Demo backend và email — CMD

```cmd
docker compose up -d --wait payment-db notification-db mailpit
```

Tạo DB riêng cho test nếu chưa tồn tại (nếu đã có thì bỏ qua):

```cmd
docker compose exec -T payment-db createdb -U sky_payment sky_payment_test
docker compose exec -T payment-db createdb -U sky_payment sky_payment_callback_demo_test
docker compose exec -T notification-db createdb -U sky_notification sky_notification_test
npm run test:payment:integration
npm run test:notification:integration
npm run demo:payment:callback
npm run test:week1:coverage
```

Test dùng DB local đuôi `_test`, không dùng DB nghiệp vụ. Demo callback dùng Core giả lập, kiểm tra mất ACK → retry cùng event → Core chỉ xử lý một lần. Đọc kết quả thật khi chạy, không coi ví dụ này là kết quả đã đạt.

Demo gửi email qua HTTP/Swagger và xem hộp thư tại `http://localhost:8025`: làm theo `services/notification/README.md`. Bật các biến demo bằng env mẫu local; không cần tài khoản Gmail thật. Không commit `.env`.

## Hợp đồng áp dụng tuần 1

- Core → Payment: `X-Service-Secret`, tạo/đọc/simulate nội bộ. Frontend không gọi thẳng Payment.
- `checkoutUrl` là URL đầy đủ tới frontend, đường dẫn `/payments?bookingRef=<bookingCode>`; số tiền và hạn thanh toán do Core cấp.
- Schema tại `packages/contracts/src/payment.ts`, helper HMAC qua subpath riêng. Khi ghép PR Thái phải bỏ định nghĩa trùng trong index, giữ một nguồn chuẩn.
- Callback chỉ succeeded/failed, chữ ký raw body + timestamp giây, giữ nguyên event ID khi retry, lưu ACK/refund flag. Chưa tự hoàn tiền.
- Email tuần 1 là template demo; email vé và xác thực tài khoản thuộc bước tích hợp tiếp theo.

## Phần chưa nằm trong bản chạy tuần 1

Core proxy/nhận callback thật, xử lý hoàn tiền đầy đủ, email vé/QR, auth nghiệp vụ, báo cáo từ đơn thật và triển khai cloud. Không mở rộng sang tuần 2 chỉ để đánh dấu hoàn thành tuần 1. Trước khi ghép mới cần chốt các điểm liên mô-đun còn mở.

CI đã có kiểm tra typecheck, lint, format, coverage, build, audit, test DB/Mailpit và E2E trên Compose. File workflow chưa push nên chưa có kết quả CI cho thay đổi local này.

## Coverage và triển khai

- `npm run test:coverage` chỉ đo bộ test không cần DB, không đại diện coverage toàn bộ nghiệp vụ đã kiểm tra. Dùng `npm run test:week1:coverage` khi PostgreSQL/Mailpit đang chạy để đo cả unit/HTTP/component và integration. Báo cáo HTML/LCOV ở `coverage/week1`; CI Compose upload artifact riêng.
- `apps/web/vercel.json` còn URL Core Render mẫu `REPLACE-CORE-SERVICE`. Phải thay bằng URL thật khi deploy. Dockerfile/Compose và build local đã có, nhưng chưa tạo dịch vụ cloud, chưa có URL public và không coi kiểm tra cấu hình là đã deploy.

## Kết quả kiểm tra local — 08/12/2026

- Typecheck, lint, format và build production tất cả workspaces: đạt.
- Unit/HTTP/component: 73 test; Payment integration PostgreSQL: 23 test; Notification integration PostgreSQL/Mailpit: 9 test. Lệnh coverage gộp chạy 105/105 test, không bỏ qua test DB.
- Coverage gộp cho phạm vi cấu hình hiện tại: statements 72,42%, branches 71,76%, functions 65,65%, lines 73,42%. Báo cáo ở `coverage/week1/index.html` và `coverage/week1/lcov.info`. Đây không phải chứng nhận toàn bộ chức năng đồ án đã xong.
- Playwright: 6/6 test đạt, bao gồm khung/Core và preview thanh toán; kiểm tra 360/768/1280px, không tràn ngang, URL không giả thành công, tải lại giữ kết quả mẫu và không gọi API từ preview.
- Demo callback: 2 lần gửi HTTP, 1 event Core xử lý; event/raw body giữ nguyên, timestamp được ký lại; ACK lặp được ghi nhận.
- Audit dependency production: 0 vulnerability được báo ở lần kiểm tra này.
- Docker PostgreSQL/Mailpit đã khởi động và các test tích hợp đã chạy thành công. Tuy nhiên, lần `docker compose up --build` cuối bị Docker daemon ngắt kết nối (EOF) trong lúc xuất image; kiểm tra sau đó cho thấy ổ C còn 0 byte trống. Chưa xác minh thành công toàn bộ bản Compose production mới. Cần giải phóng dung lượng ổ C, khởi động lại Docker rồi chạy lại build/E2E Compose. Không xóa dữ liệu người dùng hoặc volume để vượt qua lỗi này.
- Giao diện được mở bằng Vite ở `http://localhost:5173/payments?bookingRef=SKY-DEMO-0001`. Docker/DB có thể cần khởi động lại sau lỗi dung lượng; preview không phụ thuộc DB.
- Chưa commit, push, merge PR hoặc triển khai cloud. Tích hợp thật với Core/refund/email vé vẫn để giai đoạn tiếp theo.

## Review bản sửa của An và đồng bộ giao diện — 08/12/2026

- PR #3 tại `6c874ed`: seed dùng `onConflict().ignore()`, lấy `RETURNING id` để tạo liên kết cho phim mới, không còn xóa/ghi đè phim, thể loại hay liên kết cũ. Đã đối chiếu mã và CI, chưa chạy lại seed trên PostgreSQL do Docker/ổ C đang lỗi dung lượng.
- PR #5 tại `c7f74ab`: featuredRank 1–20, input min/max khớp, test 20/21/trống đã có. Chạy lại riêng bản An: 39 test, lint, typecheck và build web đạt; CI cả hai PR xanh.
- Mã suất đã đổi thành hai chữ số, nhưng chưa khớp nội dung với Thái: `demo-showtime-01` của An là Qua Tầng Mây/IMAX, của Thái là Đào, Phở và Piano/2D; `demo-showtime-02` của An là Gió Đầu Mùa, của Thái là Mai. Chưa coi đây là luồng chọn ghế tích hợp đúng dữ liệu. Cần một bộ fixture chung hoặc UUID từ Core.
- Bản local đã dùng nền frontend của An (SkyBand, Fraunces, ba chế độ trời, component/token/format chung), giữ nguyên backend và phần Payment. Chưa merge PR trên Git/GitHub, chưa commit/push.
- Sau đồng bộ: 108 test không cần DB đạt, typecheck/lint/format/build web đạt; 9 E2E Payment đạt, bao gồm 360/768/1280px, day/dawn/dusk và layout remount khi storage bị chặn. Không chạy lại DB/Compose vì ổ C vẫn đầy; kết quả 105 test tích hợp phía trên là lần chạy trước khi Docker gặp lỗi.
- Ảnh mới ở `test-results/payment-an-day.png`, `payment-an-dawn.png`, `payment-an-dusk.png` và các ảnh theo kích thước. Web xem tại `http://localhost:5173/payments?bookingRef=SKY-DEMO-0001`.

## Kiểm thử trước merge hai PR An — 08/12/2026

Đã kiểm thử đúng PR #3 `6c874ed` và PR #5 `c7f74ab` trong các bản sao riêng, không ghi đè hoặc commit phần đang làm. Cả hai đạt typecheck, lint, format, build tất cả workspace và production audit (0 vulnerability). Test hiện có: PR #3 4/4, PR #5 39/39; E2E gốc mỗi PR 1/1 với Core kết nối PostgreSQL thật. Bổ sung 31 ca UI cho 6 màn hình, 3 kích thước, 3 theme, tìm kiếm/bàn phím, bộ lọc, trạng thái lỗi/rỗng/tải, form featuredRank, XSS và CRUD thể loại; các ca đều đạt sau khi sửa selector của test để không chọn chữ trên poster đang ẩn.

Đã tải PostgreSQL 17.12 portable chính thức, xác minh SHA-256 và chạy riêng trên ổ D/cổng localhost 15541 do Docker đang treo. Regression DB đạt 9/10: migrate/rollback, 7 thể loại/12 phim/15 liên kết, giữ chỉnh sửa sau seed lại (kể cả giả lập sau 30 ngày), khôi phục phim bị xóa, constraint/FK/search đều đạt. Một ca thất bại: thể loại tam-ly có sẵn bằng UUID khác thì phim Mùa Hoa Đá được thêm nhưng không có liên kết thể loại, vì seed bỏ qua genre xung đột rồi lọc bỏ liên kết theo UUID mặc định. Vị trí: services/core/seeds/003_movies_demo.cjs, dòng 209–225 của PR #3.

Chưa merge PR nào theo điều kiện test trước merge. Chưa sửa hoặc push vào nhánh An. Môi trường PostgreSQL/Core/web test riêng đã dừng; web đang làm của Chính tại port 5173 được giữ nguyên.

## Kiểm tra trước khi push — 09/12/2026

- Đã ghép thay đổi trên `main` tại `1d1c312`, có PR phim của An và PR rạp/phòng của Việt.
- Typecheck, lint, format và build tất cả workspaces: đạt.
- Unit/HTTP/component: 114 test đạt; 33 test CSDL của mô-đun rạp không chạy trong lệnh này vì chưa cấp biến CSDL tương ứng.
- Payment integration trên PostgreSQL 17 riêng: 23/23 test đạt.
- Giao diện preview thanh toán Playwright: 9/9 test đạt.
- Chưa chạy lại Notification/Mailpit và toàn bộ Compose production trong lần kiểm tra này; kết quả ngày 08/12 ở trên là lịch sử kiểm tra.
- Phạm vi commit là nền tảng Payment, callback, email mẫu và giao diện thanh toán mẫu; báo cáo doanh thu, vé/email thật và tích hợp Core vẫn theo các giới hạn đã nêu.
