# Tích hợp Payment với Core — tuần 1

Mô-đun tích hợp liên dịch vụ giữa **Payment (`services/payment`)** và **Core Bookings (`services/core`)** — chờ Leader (Nguyễn Trung Chính) review PR.

## Hợp đồng dữ liệu đã thống nhất (Mốc 08/12)

- Đặc tả hợp đồng Zod 4 dùng chung xem tại [packages/contracts/src/payment.ts](../../../../../packages/contracts/src/payment.ts), helper chữ ký tại [packages/contracts/src/payment-signature.ts](../../../../../packages/contracts/src/payment-signature.ts) và OpenAPI schema tại [services/core/src/openapi.ts](../../../../core/src/openapi.ts).
- Schema Zod 4 dùng chung được xuất từ `@skycinema/contracts`:
  - Chiều đi (`Core -> Payment`): `paymentTransactionRequestSchema`, `paymentTransactionResponseSchema` (`bookingRef`, `amountVnd` nguyên VND do Core tính, `currency: 'VND'`, `expiresAtIso`, `description`, `idempotencyKey`).
  - Chiều về (`Payment -> Core` callback): `paymentCallbackPayloadSchema`, `paymentCallbackAckSchema` (`paymentTransactionId`, `bookingRef`, `paymentEventId`, `status`, `amountVnd`, `confirmedAtIso`).
- Bảo mật & toàn vẹn callback (`@skycinema/contracts/payment-signature`):
  - Ký bằng `HMAC-SHA256(PAYMENT_CALLBACK_SECRET, "${timestamp}.${rawBody}")`, gửi qua `X-Payment-Timestamp` và `X-Payment-Signature` (`sha256=<hex>`), cửa sổ thời gian hợp lệ ±300 giây, so sánh bằng `timingSafeEqual`.
- Quy tắc lũy đẳng & thanh toán về muộn:
  - Callback trùng `paymentEventId` trả kết quả lũy đẳng (`alreadyProcessed: true`), không phát hành trùng vé hoặc hoàn tiền trùng.
  - Callback `succeeded` về sau khi đơn đã `expired` hoặc `cancelled` **không** khôi phục đơn hay chiếm lại ghế; Core trả `outcome: 'late_payment_refund_required'` kèm `refundRequired: true` để đối soát. Core khởi động lời gọi refund API của Payment ở bước tích hợp tuần 2; Payment không tự hoàn tiền chỉ dựa trên ACK.

## Trạng thái triển khai và tích hợp

- Tạo/tra cứu giao dịch nội bộ, simulator và callback sender/worker đã được triển khai local; xem [README Payment](../../../README.md).
- Theo `proxy.md` của Thái: frontend chỉ gọi Core; Core kiểm tra chủ đơn. Core gọi Payment với `X-Service-Secret`; checkoutUrl là URL đầy đủ `/payments?bookingRef=<bookingCode>` trên frontend đã cấu hình. Không gửi secret xuống browser.
- Core tính số tiền/hạn thanh toán; Payment không đọc database Core. Schema dùng chung nằm trong `packages/contracts/src/payment.ts` và được xuất lại từ `@skycinema/contracts`, không định nghĩa trùng trong index.
- Callback HMAC-SHA256 theo raw body và timestamp giây, retry giữ event ID. Đã kiểm thử bằng Core giả lập; chưa ghép endpoint callback Core thật.
- Hoàn tiền: theo hợp đồng mới Core khởi động lời gọi refund API của Payment, không tự hoàn chỉ vì ACK có `refundRequired`. Refund và email vé thuộc tích hợp tuần 2; hiện worker chỉ lưu cờ để đối soát.
- UI tuần 1 dùng dữ liệu mẫu, không gọi Payment hay Core. Xem `apps/web/src/features/payments/README.md` và `docs/week-1-chinh.md`.

# Hoàn thiện đối soát — 27/12/2026

Core đã có hàng đợi hoàn tiền bền vững cho hủy vé, sự cố rạp, callback muộn và sai số tiền. Worker Core gọi refund API với idempotency key ổn định; Payment vẫn không tự hoàn chỉ dựa trên ACK. Xem [hướng dẫn vận hành](../../../../../docs/showtime-incidents-and-refunds.md). Các ghi chú “tích hợp tuần 2” bên dưới là lịch sử thiết kế.
