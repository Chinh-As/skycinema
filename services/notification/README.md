# Notification — Email mẫu qua Mailpit

## Trạng thái

Đã triển khai local: migration `notification_jobs`/`notification_attempts`, seed demo không gửi thư, API email thử nghiệm (`POST/GET /api/v1/demo-emails` khi `DEMO_EMAIL_ENABLED=true`), API email xác thực tài khoản nội bộ (`POST /api/v1/internal/auth-emails`), API email giao dịch & vé QR (`POST /api/v1/notifications/emails` kèm worker retry và mã hóa payload AES-256-GCM), SMTP Mailpit và bộ kiểm thử unit/integration.

Các endpoint nội bộ hiện dùng shared-secret (`X-Service-Secret` / `X-Service-Token`) cho tích hợp cục bộ; không dùng endpoint `/api/v1/demo-emails` trên môi trường thật.

## Chạy bằng Docker — CMD tại gốc repo

Docker Desktop phải chạy. Các key sau chỉ là giá trị mẫu local, không dùng lại khi deploy.

```cmd
set DEMO_EMAIL_ENABLED=true
set DEMO_EMAIL_API_KEY=local-demo-notification-key-change-me
set DEMO_PAYLOAD_KEY=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
docker compose up --build -d --wait notification notification-db mailpit
```

Demo mặc định tắt trong code/Compose nếu không opt-in; có thể dùng .env local với các biến trên. Không ghi đè .env đang có. SMTP demo chỉ chấp nhận localhost/127.0.0.1/::1/mailpit; không hỗ trợ gửi tới Gmail/SMTP bên ngoài.

- Swagger: http://localhost:3003/docs (Authorize bằng X-API-Key).
- Mailpit: http://localhost:8025.
- Schema JSON: http://localhost:3003/openapi.json.
- Health /api/v1/health; database readiness /api/v1/ready.
- Container backend không tự chạy migration/seed khi khởi động (`Dockerfile` chỉ chạy `npm run start`); chạy `npm run db:migrate -w @skycinema/notification` và `npm run db:seed -w @skycinema/notification` riêng. Dữ liệu seed không tự gửi thư.

## Gửi email mẫu

```cmd
curl.exe -X POST http://localhost:3003/api/v1/demo-emails -H "Content-Type: application/json" -H "X-API-Key: local-demo-notification-key-change-me" -H "Idempotency-Key: demo-email-001" --data-binary "@services/notification/examples/demo-email.json"
```

File [demo-email.json](examples/demo-email.json) chứa email test và họ tên giả lập. API không nhận HTML, đường dẫn file, URL attachment hoặc template tùy ý. Template demo không phải vé và không có token tài khoản.

Kết quả 201 có data.id, status=sent, attemptCount=1; dùng data.id để đọc lại:

```cmd
curl.exe http://localhost:3003/api/v1/demo-emails/THAY_JOB_ID -H "X-API-Key: local-demo-notification-key-change-me"
```

Sau đó mở Mailpit để xem subject “SkyCinema — Email thử nghiệm”, nội dung tiếng Việt và tên người nhận. SMTP accepted không đồng nghĩa người dùng đã đọc email.

## Hợp đồng demo

| API                         | Input                                                                                         | Kết quả                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| POST /api/v1/demo-emails    | JSON email/fullName; X-API-Key; Idempotency-Key 8–128 ký tự ASCII chữ/số/gạch dưới/gạch ngang | 201 gửi mới, 200 key cũ/cùng nội dung và trạng thái hiện có, 400 input sai, 401 sai key, 404 demo tắt, 409 key cũ/khác nội dung, 502 SMTP lỗi |
| GET /api/v1/demo-emails/:id | UUID và X-API-Key                                                                             | 200 trạng thái demo job, 400 ID sai, 401 sai key, 404 không có job thuộc local-demo/demo                                                      |

DTO không trả recipient, payload mã hóa hoặc hash. API có no-store/rate limit từ app. Không gửi tên/email/khóa/body SMTP vào log. Họ tên trong HTML được escape.

## CSDL và xử lý lỗi

- Job + attempt được tạo atomic trước SMTP. Unique(caller_service,idempotency_key) ngăn double-submit; cùng key không tự gửi lần hai, kể cả job đã failed.
- Payload tên được mã hóa AES-256-GCM với nonce mới; sau kết quả gửi, xóa ciphertext và key version. Chỉ giữ thông tin cần tra cứu. Worker dọn payload/retention và khôi phục lease chưa triển khai.
- SMTP thành công: job sent, attempt accepted. Bị từ chối: job failed, attempt rejected. Timeout/mất kết nối: job failed, attempt unknown, không khẳng định thư chưa được nhận.
- Không tự retry để tránh nhân đôi email khi kết quả không chắc chắn. Muốn thử một email mới dùng key mới sau khi đã kiểm tra Mailpit; cùng key/khác nội dung luôn 409.
- Nếu tiến trình chết hoặc CSDL lỗi sau SMTP, job có thể còn sending; cần xem Mailpit/log/request ID và xử lý thủ công, không chạy lại mù quáng. Đây là phạm vi demo đồng bộ, chưa phải hàng đợi gửi thư vận hành hoàn chỉnh.
- Seed chỉ thêm một job cancelled cố định nếu chưa có; không reset job đang tồn tại hoặc giả tạo dữ liệu sent. Không thêm thư vào Mailpit khi seed.

## Chạy Node local

Copy services/notification/.env.example thành services/notification/.env nếu chưa có; dùng SMTP_HOST=localhost, SMTP_PORT=1025, DB local cổng 5543. Từ gốc repo:

```cmd
docker compose up -d --wait notification-db mailpit
npm run db:migrate -w @skycinema/notification
npm run db:seed -w @skycinema/notification
npm run dev -w @skycinema/notification
```

Không chạy Node và container Notification cùng chiếm cổng 3003.

## Kiểm thử

```cmd
npm test
npm run typecheck
npm run lint
npm run build -w @skycinema/notification
```

Integration test dùng database riêng sky_notification_test trên port 5543; cần Mailpit đang chạy. Tạo database này một lần (nếu đã có thì bỏ qua lệnh createdb):

```cmd
docker compose exec -T notification-db createdb -U sky_notification sky_notification_test
npm run test:notification:integration
```

Test chỉ cho host local và tên DB kết thúc _test; có truncate/rollback trong DB test. Không dùng DATABASE_URL của môi trường thật. Khi đổi mật khẩu/cổng local, cấu hình NOTIFICATION_TEST_DATABASE_URL trong terminal. Bộ test chạy migration/seed hai lần, SMTP thật với Mailpit, concurrency, key conflict, lỗi SMTP và rollback. Không gọi dịch vụ email bên ngoài.

## Điểm dừng cần xác nhận

- Nhật: template key, recipient/name, dữ liệu token/link và deadline, gửi lại/token cũ, định danh/scopes cho Core và request/response nội bộ.
- Thái: dữ liệu vé/QR đã được cấp quyền, khi nào gửi và khóa chống trùng cho một lần phát hành/hủy.
- Chưa tự mở endpoint email nghiệp vụ hoặc tự quyết schema của thành viên khác.

Thiết kế chi tiết: [Payment/Notification](../../docs/database/payments-notifications-reports.md).

## Deploy cloud

Dùng Docker Command `node /app/services/notification/start-cloud.cjs`. Script chạy migration của đúng service, đóng kết nối migration rồi mới khởi động server; lỗi migration thì không khởi động. Không tự chạy seed, reset hoặc sửa database Core. Hướng dẫn cấu hình tại [Payment/Notification trên Render](../../docs/deploy-payment-notification.md).
