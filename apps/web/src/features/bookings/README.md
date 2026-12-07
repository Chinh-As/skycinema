# bookings

Mô-đun **Đặt chỗ & Vé** do Nguyễn Anh Thái phụ trách.

## Đã triển khai

- **Màn hình chọn & giữ ghế (`/showtimes/:showtimeId/seats`) — Đã nối Core API thật (Mốc 08/12)**:
  - `seat-map-api.ts`: gọi trực tiếp `GET /api/v1/showtimes/:showtimeId/seats`, `POST /api/v1/showtimes/:showtimeId/holds`, `DELETE /api/v1/holds/:holdId` với `credentials: 'include'`, chuẩn hóa lỗi (`SHOWTIME_NOT_FOUND`, `ONLINE_SALES_CLOSED`, `SEAT_CONFLICT`), không fallback về dữ liệu mock khi lỗi.
  - `seat-selection-page.tsx`: đồng bộ bằng TanStack Query v5 (`refetchInterval: 12_000`), tự khôi phục `activeHold` và đồng hồ đếm ngược khi tải lại trang (F5).
  - `components/seat-map.tsx`, `seat-map-logic.ts`: phân biệt 3 loại ghế (`Thường`, `VIP`, `Ghế đôi = 2 chỗ`) và 4 trạng thái (`available`, `held_by_me`, `held_by_other`, `sold`), chọn tối đa 8 chỗ.
- **Các màn hình giao diện xem trước (sẵn sàng nối API ở đợt sau 08/12)**:
  - `/checkout/:bookingId`, `/bookings`, `/lookup`, `/bookings/:id`, `/admin/bookings`, `/admin/check-in`, `/admin/showtimes/:showtimeId/audience` hiện vẫn đọc fixture qua `bookings-api.ts` (sẽ nối Core API & Payment/Notification ở tuần sau).

## Làm sau mốc 08/12

- Nối `bookings-api.ts` sang Core API thật (tạo đơn, checkout, thanh toán giả lập với `services/payment`, nhận vé QR/email, hủy đơn, check-in) và bổ sung WebSocket cập nhật sơ đồ ghế thời gian thực.
