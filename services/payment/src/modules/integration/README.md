# integration

Mô-đun tích hợp liên dịch vụ giữa **Payment (`services/payment`)** và **Core Bookings (`services/core`)** — chờ Leader (Nguyễn Trung Chính) review PR.

## Hợp đồng dữ liệu đã thống nhất (Mốc 08/12)

- Đặc tả hợp đồng Zod 4 dùng chung xem tại [packages/contracts/src/index.ts](../../../../packages/contracts/src/index.ts), helper chữ ký tại [packages/contracts/src/payment-signature.ts](../../../../packages/contracts/src/payment-signature.ts) và OpenAPI schema tại [services/core/src/openapi.ts](../../../core/src/openapi.ts).
- Schema Zod 4 dùng chung được xuất từ `@skycinema/contracts`:
  - Chiều đi (`Core -> Payment`): `paymentTransactionRequestSchema`, `paymentTransactionResponseSchema` (`bookingRef`, `amountVnd` nguyên VND do Core tính, `currency: 'VND'`, `expiresAtIso`, `description`, `idempotencyKey`).
  - Chiều về (`Payment -> Core` callback): `paymentCallbackPayloadSchema`, `paymentCallbackAckSchema` (`paymentTransactionId`, `bookingRef`, `paymentEventId`, `status`, `amountVnd`, `confirmedAtIso`).
- Bảo mật & toàn vẹn callback (`@skycinema/contracts/payment-signature`):
  - Ký bằng `HMAC-SHA256(PAYMENT_CALLBACK_SECRET, "${timestamp}.${rawBody}")`, gửi qua `X-Payment-Timestamp` và `X-Payment-Signature` (`sha256=<hex>`), cửa sổ thời gian hợp lệ ±300 giây, so sánh bằng `timingSafeEqual`.
- Quy tắc lũy đẳng & thanh toán về muộn:
  - Callback trùng `paymentEventId` trả kết quả lũy đẳng (`alreadyProcessed: true`), không phát hành trùng vé hoặc hoàn tiền trùng.
  - Callback `succeeded` về sau khi đơn đã `expired` hoặc `cancelled` **không** khôi phục đơn hay chiếm lại ghế; Core trả `outcome: 'late_payment_refund_required'` kèm `refundRequired: true` để Payment thực hiện hoàn tiền giả lập toàn bộ.

Chưa triển khai API nghiệp vụ thực thi luồng thanh toán (thuộc phạm vi tuần 2 sau mốc 08/12).
