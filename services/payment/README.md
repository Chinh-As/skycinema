# Payment — Nền giao dịch giả lập

## Đã triển khai local

- POST /api/v1/payments/transactions theo api.md Thái cung cấp và schema PR #2 ở commit 9e9cad07802947729579fcaa345c63dd5e26541a.
- GET /api/v1/payments/transactions/:id phục vụ tra cứu nội bộ có cùng service secret; route GET này là phần Payment cung cấp, chưa coi là hợp đồng frontend/Core đã duyệt.
- Migration cho payment_transactions, payment_refunds, payment_webhook_events; seed 3 giao dịch demo kết thúc, rerun không ghi đè.
- Tạo/tra cứu/idempotency/xử lý đồng thời, hết hạn, API hoàn tiền (`POST /api/v1/payments/transactions/:id/refund`), simulation nội bộ mặc định tắt và worker callback HMAC opt-in (kèm `refund-sender`), đã tích hợp với Core BFF và frontend.
- Chỉ tạo giao dịch pending từ số tiền Core gửi. API này không kiểm chứng booking bằng cách đọc DB Core và không nhận yêu cầu browser thay cho Core.

## Callback và demo

Xem [hướng dẫn callback HMAC/outbox/retry và Core giả lập](CALLBACK_DEMO.md). Phần callback đã triển khai và kiểm thử; refundRequired chỉ lưu cờ, không tự hoàn tiền.

## Chạy Docker local — CMD tại gốc repo

```cmd
set PAYMENT_SERVICE_SECRET=local-payment-service-secret-change-me
set PAYMENT_FRONTEND_URL=http://localhost:8080
docker compose up --build -d --wait payment payment-db
```

Hoặc bổ sung hai biến vào .env local theo .env.example; không ghi đè cấu hình đã có. Key ở trên chỉ là mẫu, không sử dụng khi deploy và không đưa vào VITE_*.

- Swagger: http://localhost:3002/docs; Authorize bằng X-Service-Secret.
- Health/readiness: /api/v1/health, /api/v1/ready.
- Chưa cấu hình secret thì API nghiệp vụ trả 503; thiếu/sai header trả 401.
- Đây là shared-secret header theo ghi chú Thái cho thử nội bộ; chưa thay thế yêu cầu Ed25519 service token/aud/scope/TTL của đề. Chưa deploy API này như bản bảo mật hoàn thiện.

## Tạo giao dịch

Đặt nội dung sau trong một JSON local, thay expiresAtIso thành thời điểm tương lai không quá 5 phút và không vượt hạn Core cấp. Timestamp trong mẫu tài liệu Thái là ví dụ, không dùng nguyên khi đã hết hạn.

```json
{
  "bookingRef": "SKC-DEMO-0001",
  "amountVnd": 305000,
  "currency": "VND",
  "expiresAtIso": "THAY_BANG_ISO_CO_MUI_GIO_TRONG_5_PHUT_TOI",
  "description": "SkyCinema SKC-DEMO-0001 - 2 ghe",
  "idempotencyKey": "tx-init:SKC-DEMO-0001"
}
```

```cmd
curl.exe -X POST http://localhost:3002/api/v1/payments/transactions -H "Content-Type: application/json" -H "X-Service-Secret: local-payment-service-secret-change-me" --data-binary "@payment-request.json"
curl.exe http://localhost:3002/api/v1/payments/transactions/THAY_TRANSACTION_UUID -H "X-Service-Secret: local-payment-service-secret-change-me"
```

| Mã  | Ý nghĩa                                                                                |
| --- | -------------------------------------------------------------------------------------- |
| 201 | Tạo mới, status pending                                                                |
| 200 | Replay cùng key/cùng payload hoặc GET giao dịch đã có                                  |
| 400 | Sai schema, số tiền ngoài miền integer PostgreSQL, deadline hết hạn hoặc xa hơn 5 phút |
| 401 | Không có service secret hợp lệ                                                         |
| 404 | ID không tìm thấy                                                                      |
| 409 | Cùng key nhưng payload khác                                                            |
| 503 | Chưa cấu hình service secret                                                           |

- Shape response giữ paymentTransactionId, bookingRef, amountVnd, currency, status, checkoutUrl và expiresAtIso theo Thái.
- ID Payment hiện là UUID; schema Thái nhận opaque string nên không yêu cầu prefix pay_tx_.
- bookingRef là bookings.booking_code (6–64 ký tự), không phải UUID booking và không phải FK xuyên database.
- Idempotency key nằm trong JSON theo hợp đồng; không dùng header Idempotency-Key của endpoint email demo.
- Tiền là integer VND từ 1 tới 2.147.483.647. Core là nguồn tiền, hạn và bookingRef tin cậy sau khi xác thực; không để browser tự tạo giao dịch.
- checkoutUrl dùng /payments?bookingRef=<bookingCode>, chỉ là URL điều hướng, không cấp quyền đọc/thay đổi giao dịch. Trang tuần 1 là preview với mã SKY-DEMO-0001, chưa đọc booking thật từ Core.
- Duplicate cùng request sau hạn trả giao dịch cũ với status expired, không tự tạo mới/gia hạn. Đổi hạn/số tiền/description với cùng key trả 409. Một giao dịch mới cho cùng booking cần Core quyết định key mới và quy tắc retry.
- GET hoặc replay cập nhật pending hết hạn thành expired. Khi PAYMENT_CALLBACK_ENABLED=true, worker xử lý cả giao dịch quá hạn dù khách đóng trang. Không dùng hàng này làm bằng chứng ghế còn giữ bên Core.

## Migration, seed, kiểm thử

Container backend không tự chạy migration/seed khi khởi động (`Dockerfile` chỉ chạy `npm run start`). Chạy riêng `npm run db:migrate -w @skycinema/payment` và `npm run db:seed -w @skycinema/payment` (khi chạy Node, tạo `.env` của Payment từ mẫu và dùng DB `localhost:5542`).

Seed không gửi callback, không hoàn tiền, không gọi Core. Dữ liệu đã có được giữ nguyên. Bảng refund chỉ chuẩn bị cấu trúc; event được tạo atomic khi simulation ghi succeeded/failed. Khi quá hạn, worker, thao tác đọc hoặc mô phỏng muộn chuyển giao dịch sang expired và tạo một sự kiện payment.expired trong cùng transaction. Worker gửi lại cùng mã sự kiện nếu cần.

```cmd
npm test
npm run typecheck
npm run lint
npm run build -w @skycinema/payment
docker compose exec -T payment-db createdb -U sky_payment sky_payment_test
npm run test:payment:integration
```

createdb chỉ chạy lần đầu. Integration test chỉ chấp nhận host local và database đuôi _test, có truncate/rollback trong database test riêng. Khi thay mật khẩu/cổng, cấu hình PAYMENT_TEST_DATABASE_URL. Không chạy bằng database thật.

Test bao gồm schema/auth, concurrent duplicate, key conflict, deadline, ràng buộc DB, seed rerun và rollback. CI Compose được bổ sung chạy suite này; chưa push nên chưa có kết quả GitHub Actions cho thay đổi local.

## Hợp đồng mới từ proxy.md và phạm vi tuần 1

- Đã chốt: frontend gọi qua Core BFF, Core kiểm tra chủ đơn, dùng X-Service-Secret, checkoutUrl dùng bookingRef, schema gom trong contracts/src/payment.ts. Không cần hỏi lại các quyết định này.
- Code Payment và test đã dùng header mới; không tiếp tục nhận header X-Service-Token cũ. URL trả là URL đầy đủ trên PAYMENT_FRONTEND_URL với query bookingRef; vẫn khớp schema z.string().url().
- Core gọi `POST /api/v1/payments/transactions/:id/refund` (kèm `Idempotency-Key` và `X-Service-Secret`) khi hủy đơn hoặc hoàn tiền về muộn; Payment gửi callback hoàn tiền ký HMAC về Core.
- Tuần 1 có giao diện preview độc lập tại apps/web/src/features/payments; không gọi API Payment từ trình duyệt và không mang secret vào bundle.
- Khi ghép PR Thái, giữ một bản schema, bỏ định nghĩa trùng trong index. Hợp đồng đầy đủ cho Core proxy, refund và email vé sẽ bổ sung ở bước tích hợp; không ngăn hoàn thành demo độc lập tuần 1.
- Service token Ed25519 theo đề vẫn thuộc bước bảo mật tích hợp; shared secret + callback HMAC hiện chưa thay thế đầy đủ yêu cầu đó.

Xem [bàn giao và demo tuần 1](../../docs/week-1-chinh.md), [giao diện mẫu](../../apps/web/src/features/payments/README.md) và [callback demo](CALLBACK_DEMO.md).

## Thử thanh toán từ trang đặt vé

Trong môi trường demo, cấu hình PAYMENT_SIMULATION_ENABLED=true và PAYMENT_CALLBACK_ENABLED=true cho cả Core và Payment. Dùng cùng PAYMENT_SERVICE_SECRET giữa hai dịch vụ và một PAYMENT_CALLBACK_SECRET riêng cho HMAC. Khởi động lại hai dịch vụ sau khi đổi cấu hình. Tắt mô phỏng khi dùng cổng thanh toán thực.

Chủ đơn chọn kết quả trên trang thanh toán. Core nhận POST /api/v1/bookings/:bookingId/payments/:paymentTransactionId/simulate với JSON {"status":"succeeded"} hoặc {"status":"failed"}. Phản hồi 202 cho biết Payment đã ghi nhận yêu cầu. Chỉ khi Core xác nhận đơn qua callback, web mới hiển thị vé. Khi giao dịch thất bại, quay lại chi tiết đơn để thử lại trong hạn giữ ghế.

## Deploy cloud

Dùng Docker Command `node /app/services/payment/start-cloud.cjs`. Script chạy migration của đúng service, đóng kết nối migration rồi mới khởi động server; lỗi migration thì không khởi động. Không tự chạy seed, reset hoặc sửa database Core. Hướng dẫn cấu hình tại [Payment/Notification trên Render](../../docs/deploy-payment-notification.md).
