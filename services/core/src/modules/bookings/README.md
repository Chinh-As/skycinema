# bookings

Mô-đun **Đặt chỗ & Giữ ghế** thuộc `services/core` (phụ trách: Nguyễn Anh Thái).

## Đã triển khai (Mốc bàn giao 08/12)

- **Migration & Seed (`Core` DB)**:
  - `services/core/migrations/202612070001_bookings_core.cjs`: 9 bảng đặt chỗ, giữ ghế, chi tiết ghế/combo, vé, check-in, lịch sử trạng thái và nhật ký callback thanh toán kèm partial unique indexes chống giữ/bán trùng.
  - `services/core/seeds/002_bookings_showtimes.cjs`: dữ liệu ghế đã bán mẫu đồng bộ với `demo-showtime-01` và `demo-showtime-02`.
- **API & Ranh giới tích hợp**:
  - `GET /api/v1/showtimes/:showtimeId/seats`: đọc sơ đồ ghế qua `SeatLayoutProvider` (ưu tiên `CINEMAS_API_BASE_URL` của Việt khi cấu hình, fallback nội bộ `SeededSeatLayoutProvider`), lọc trạng thái theo đồng hồ server `NOW()` (độ trễ hết hạn 0 giây), cấp cookie `sky_guest_session` (`HttpOnly`, `SameSite=Strict`, lưu hash `SHA-256`).
  - `POST /api/v1/showtimes/:showtimeId/holds`: transaction nguyên tử (`pg_advisory_xact_lock` theo thứ tự ghế + lazy-expire + thay thế giữ cũ cùng suất + partial unique index), kiểm tra ngừng bán 15 phút, tối đa 8 chỗ, ghép đủ cặp ghế đôi, giá VND và `expiresAtIso` (`min(NOW() + 5m, starts_at - 15m)`) do server quyết định.
  - `DELETE /api/v1/holds/:holdId`: xác minh chủ sở hữu (`403` nếu sai), giải phóng ngay (`200` lũy đẳng nếu đã `released`/`expired`, `409` nếu đã `converted`).
- **Contracts & OpenAPI**:
  - Zod 4 schemas tại `packages/contracts/src/index.ts` + helper ký/verify `HMAC-SHA256` tại `@skycinema/contracts/payment-signature`, đăng ký OpenAPI 3.1 tại `services/core/src/openapi.ts`.

## Làm sau mốc 08/12 (Tuần 2)

- API tạo đơn đặt chỗ (`POST /api/v1/bookings`), áp dụng combo, tra cứu guest (`POST /api/v1/bookings/lookup`), hủy đơn & hoàn tiền giả lập, check-in 1 lần.
- Endpoint nhận callback từ `services/payment` (`POST /api/v1/internal/bookings/payment-callback`) theo hợp đồng đã chốt.
- Phát hành vé QR & gửi email qua `services/notification` và đồng bộ ghế thời gian thực qua WebSocket.
