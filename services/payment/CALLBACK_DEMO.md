# Callback Payment → Core: triển khai và chạy thử local

## Phạm vi đã làm

- Ký HMAC-SHA256(secret, timestamp + '.' + rawBody), timestamp Unix **giây**, headers X-Payment-Timestamp và X-Payment-Signature dạng sha256=<hex lowercase>.
- X-Request-Id từ request ghi nhận kết quả được lưu và truyền sang Core; không ghi secret/chữ ký/raw body vào log.
- Ghi payment status và outbox event trong cùng transaction. Payload snapshot + raw_body bất biến, cùng paymentEventId qua retry; mỗi lần gửi ký timestamp mới.
- Worker claim bằng row lock/SKIP LOCKED, lease token ngăn worker cũ ghi đè kết quả khi lease đã được nhận lại. Gọi HTTP sau khi transaction claim đã đóng.
- Timeout áp dụng cả HTTP và đọc ACK; ACK tối đa 16 KiB, schema khớp bookingRef, accepted=true; không tự follow redirect.
- Lưu lịch sử vào payment_webhook_attempts. Mất kết nối/timeout/408/429/5xx được retry, lỗi 4xx khác/chữ ký sai/ACK sai dừng dead.
- Retry tối đa 5 lần mặc định: khoảng chờ 10s, 30s, 2 phút, 5 phút sau các lần thất bại; không gửi lại trước next_attempt_at.
- Khi worker chết, lease hết hạn được nhận lại; lần gửi cũ ghi lease_expired. Vẫn giới hạn tổng attempt, không retry vô hạn khi crash.
- ACK có refundRequired=true: lưu ack_payload/requires_refund để xử lý thủ công, **không tạo refund hoặc gọi API hoàn tiền**. delivered nghĩa là Core ACK hợp lệ, không nghĩa đã hoàn tiền.

Mục tiêu là giao **ít nhất một lần** với Core idempotent, không hứa exactly-once qua HTTP. Core phải có UNIQUE paymentEventId, trả outcome/refundRequired cũ khi nhận lặp. Trường hợp các giao dịch khác nhau cho cùng booking cần Core kiểm soát riêng.

## Các file chính

- [Helper ký/kiểm tra HMAC](../../packages/contracts/src/payment-signature.ts): export riêng @skycinema/contracts/payment-signature, Node-only; không re-export vào bundle trình duyệt.
- [Outbox và ghi nhận kết quả](src/modules/callbacks/service.ts).
- [HTTP sender](src/modules/callbacks/sender.ts).
- [Worker, backoff và lease](src/modules/callbacks/worker.ts).
- [Migration bổ sung](migrations/202612070002_callback_delivery.cjs).
- [Demo dùng Core giả lập](../../scripts/demo-payment-callback.ts).

## Cách demo không cần Core của Thái

Từ gốc repo trong CMD, Docker Desktop đang chạy:

```cmd
docker compose up -d --wait payment-db
docker compose exec -T payment-db createdb -U sky_payment sky_payment_callback_demo_test
npm run demo:payment:callback
```

createdb chỉ chạy lần đầu. Demo tự migrate trong database riêng, không truncate dữ liệu, không dùng Core thật hoặc đọc CSDL Core. Các lần chạy thêm giao dịch giả mới.

- Core giả lập mở cổng loopback ngẫu nhiên, xác minh HMAC và chỉ nhớ event ID trong bộ nhớ.
- Lần đầu Core giả lập xử lý rồi ngắt socket trước ACK. Payment ghi retry_wait.
- Demo tiến đồng hồ thử thêm 11 giây, worker tự gửi lại cùng event/body với timestamp/chữ ký mới.
- Core trả alreadyProcessed=true; kết quả in phải có httpDeliveries=2, uniqueCoreEvents=1, status=delivered và hai attempt.
- Đồng hồ mô phỏng chỉ nằm trong script/test; server Payment thực dùng giờ hệ thống.
- Script dừng worker/Core giả lập và đóng DB sau khi xong. Không gửi email, không thu/hoàn tiền, không tác động đơn/vé thật.
- Nếu thay DB password/port, dùng PAYMENT_CALLBACK_DEMO_DATABASE_URL; chỉ cho database local có đuôi _test.

## Test tự động

```cmd
npm test
npm run test:payment:integration
npm run typecheck
npm run lint
npm run build -w @skycinema/payment
```

Suite Payment integration dùng sky_payment_test riêng như [README](README.md), chạy với payment-db. Có test atomic rollback khi insert event lỗi, gửi đồng thời, timeout HTTP thật, mất ACK/replay, 503/retry exhausted, chữ ký sai, lease recovery/fencing và refund flag không tạo hoàn tiền. Không chạy integration bằng database vận hành.

## Endpoint nội bộ cho thử nghiệm

Swagger Payment /docs có hai API mới, đều yêu cầu X-Service-Secret:

| API                                             | Mục đích                                                                                 |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------- |
| POST /api/v1/payments/transactions/:id/simulate | Body {status: succeeded hoặc failed}; ghi kết quả giả lập và enqueue event; mặc định tắt |
| GET /api/v1/payments/callback-events/:id        | Trạng thái delivery, ACK, refundRequired và từng attempt; không trả raw body hoặc secret |

POST trả 201 khi mới ghi, 200 khi cùng kết quả đã ghi và giữ nguyên event ID, 409 khi giao dịch đã kết thúc khác trạng thái/hết hạn hoặc hàng lịch sử không có event. Bản ghi seed thành công không tự phát sinh callback lịch sử.

Worker và simulation tách flag: có thể enqueue để xem DB khi worker tắt. Đây là endpoint test nội bộ, **không phải hợp đồng frontend checkout**. Chưa cho browser chọn thành công hoặc đọc giao dịch chỉ bằng tx ID.

## Bật worker khi Core thật đã sẵn sàng

```text
PAYMENT_CALLBACK_ENABLED=true
PAYMENT_CALLBACK_URL=http://core:3001/api/v1/internal/bookings/payment-callback
PAYMENT_CALLBACK_SECRET=<secret riêng môi trường, tối thiểu 32 ký tự>
PAYMENT_CALLBACK_TIMEOUT_MS=5000
PAYMENT_CALLBACK_POLL_MS=1000
PAYMENT_CALLBACK_MAX_ATTEMPTS=5
PAYMENT_SIMULATION_ENABLED=false
```

URL phải đúng path đã thống nhất, lấy từ config chứ không nhận trong request; chỉ dùng hostname nội bộ tin cậy/HTTPS khi triển khai. Đặt secret giống phía Core. Không bật worker trỏ vào Core chưa có callback vì 404 sẽ đưa event vào dead.

- Callback signed raw body dùng exact bytes, không serialize lại payload sau khi ký. Không sửa raw_body/payload sau tạo event.
- HMAC xác minh nguyên vẹn và cửa sổ thời gian; service token Ed25519/aud/scope theo đề vẫn là phần bảo mật liên dịch vụ cần ghép tiếp trước deploy.
- Khi cấu hình/sửa lỗi xong, event dead cần operator kiểm tra và có quy trình requeue riêng; hiện chưa có API tự requeue/reset attempt. Không sửa DB mù quáng, không tạo event ID mới để tránh Core mất khả năng chống trùng.
- Polling/next_attempt/lease tồn tại trong DB nên restart không mất lịch. Nếu HTTP gửi thành công nhưng DB ghi ACK lỗi, retry có thể lặp; Core phải trả idempotent ACK.
- Core của Thái, hợp đồng refund và email vé vẫn chưa được sửa/merge hoặc tự xác nhận trong phần việc này.
