# bookings

Mô-đun **Đặt chỗ, Giữ ghế, Checkout & Tích hợp Thanh toán** thuộc `services/core` (phụ trách: Nguyễn Anh Thái).

## Danh sách API (`services/core` — Swagger tại `/docs`, OpenAPI JSON tại `/openapi.json`)

| Method & Path                                                    | Xác thực                                                    | Mục đích                                                                                       |
| :--------------------------------------------------------------- | :---------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| `GET /api/v1/showtimes/:showtimeId/seats`                        | `optionalAuth` + `sky_guest_session`                        | Đọc sơ đồ & trạng thái ghế thật (0 giây hết hạn)                                               |
| `POST /api/v1/showtimes/:showtimeId/holds`                       | `optionalAuth` + `sky_guest_session`                        | Giữ/thay thế ghế nguyên tử (tối đa 8 chỗ, cặp ghế đôi, hạn `min(NOW+5m, starts_at-15m)`)       |
| `GET /api/v1/holds/:holdId`                                      | `optionalAuth` + `sky_guest_session`                        | Đọc chi tiết phiên giữ ghế đang còn hạn (hỗ trợ Q2 Guest→Customer)                             |
| `DELETE /api/v1/holds/:holdId`                                   | `optionalAuth` + `sky_guest_session`                        | Giải phóng phiên giữ ghế thuộc chủ sở hữu (`200` lũy đẳng)                                     |
| `GET /api/v1/bookings/combos`                                    | Công khai                                                   | Danh mục cho suất demo. Với suất thật, dùng `GET /api/v1/combos?cinemaId={uuid}` của đúng rạp. |
| `POST /api/v1/bookings`                                          | `optionalAuth` + `sky_guest_session`                        | Tạo đơn `pending_payment` từ phiên giữ ghế; tính tổng tiền VND tại server                      |
| `POST /api/v1/bookings/lookup`                                   | Công khai (rate limit 15/15m)                               | Tra cứu bằng `bookingCode` + `email`, che PII, cấp cookie `sky_booking_lookup`                 |
| `GET /api/v1/bookings/:bookingId`                                | `optionalAuth` / `sky_guest_session` / `sky_booking_lookup` | Đọc chi tiết đơn theo UUID/`bookingCode`; trả `full` hoặc `masked` theo quyền                  |
| `POST /api/v1/bookings/:bookingId/payments`                      | Chủ đơn gốc                                                 | Core proxy tạo giao dịch sang Payment (`X-Service-Secret`), retry sau `failed` còn hạn         |
| `GET /api/v1/bookings/:bookingId/payments/:paymentTransactionId` | Chủ đơn / Lookup / Admin / Staff-Manager đúng rạp           | Core proxy đọc trạng thái giao dịch thuộc đơn (chống IDOR)                                     |
| `POST /api/v1/internal/bookings/payment-callback`                | HMAC-SHA256 (`X-Payment-Timestamp`, `X-Payment-Signature`)  | Nhận kết quả thanh toán từ Payment, chống trùng `paymentEventId`, cấp 1 vé `tickets`           |

## Quy tắc bảo mật & Cơ chế nổi bật

- **Tính tiền tại server**. `POST /api/v1/bookings` chỉ nhận mã combo và số lượng. Với suất thật, Core lấy rạp từ sơ đồ của suất đang giữ, đọc và khóa các combo đang bán của rạp trong transaction tạo đơn. Giá ghế lấy từ `seat_hold_items`. Đơn lưu tên, số lượng và đơn giá tại thời điểm đặt. Mã mẫu, combo khác rạp hoặc đã ngừng bán trả 400 và phiên giữ ghế còn hiệu lực vẫn dùng lại được.
- **Chuyển giao Guest → Customer (Q2)**: Khi cùng trình duyệt vừa mang `Authorization: Bearer` vừa mang cookie `sky_guest_session` khớp phiên giữ gốc, `POST /api/v1/bookings` tự động gắn đơn vào `user_id` của thành viên.
- **Thử thanh toán lại trong hạn giữ ghế (Q1)**: Khi callback báo `failed` mà đơn vẫn còn hạn, đơn giữ nguyên `pending_payment` và ghế đang khóa; chủ đơn có thể gọi lại `POST /api/v1/bookings/:bookingId/payments` với `idempotencyKey` mới.
- **Callback HMAC-SHA256 (Q4)**: Xác minh chữ ký trên `req.rawBody` UTF-8 gốc với cửa sổ `±300s`, hỗ trợ 3 trạng thái `succeeded`, `failed`, `expired`. Thành công đúng hạn & khớp tiền sẽ chuyển `confirmed` và phát hành đúng 1 bản ghi `tickets` (`qr_payload` không chứa PII). `failed` hoặc `expired` khi đơn lõi còn hạn giữ nguyên `pending_payment` và khóa ghế; nếu đơn lõi đã quá `hold_expires_at` thì chuyển `expired` và giải phóng ghế. Về muộn sau khi đơn `expired`/`cancelled` hoặc lệch số tiền sẽ trả `refundRequired: true`.
- **Tra cứu & Phân quyền chi tiết (Q3)**: `POST /api/v1/bookings/lookup` hỗ trợ tra cứu cả 4 trạng thái (`pending_payment`, `confirmed`, `cancelled`, `expired`), không đưa email/token lên URL, phát cookie `sky_booking_lookup` (`HttpOnly`, `SameSite=Strict`, ký HMAC, TTL 30 phút). Phiên tra cứu và `admin`/`manager`/`staff` nhận dữ liệu PII đã che một phần (`visibility: 'masked'`); mã vé/QR chỉ hiển thị khi đơn ở trạng thái `confirmed`.

## Mã lỗi chuẩn (`errorSchema`)

| HTTP          | `error.code`                                                                                                                                         | Ý nghĩa & cách xử lý                                                                                                             |
| :------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| `400`         | `VALIDATION_ERROR`                                                                                                                                   | Payload/params sai định dạng Zod 4 (bao gồm trường giá lạ gửi từ client theo `.strict()`).                                       |
| `400`         | `INVALID_SEAT_SELECTION` / `COUPLE_SEAT_INCOMPLETE` / `SEAT_LIMIT_EXCEEDED`                                                                          | Chọn ghế không tồn tại, lẻ cặp ghế đôi hoặc vượt quá 8 chỗ.                                                                      |
| `400`         | `INVALID_COMBO_SELECTION`                                                                                                                            | Combo không tồn tại, đã ngừng bán hoặc vượt quá 10 phần/loại.                                                                    |
| `401`         | `UNAUTHORIZED`                                                                                                                                       | Thiếu JWT hoặc cookie phiên sở hữu hợp lệ.                                                                                       |
| `401`         | `PAYMENT_SIGNATURE_INVALID`                                                                                                                          | Callback thiếu chữ ký, sai HMAC-SHA256 hoặc timestamp lệch ngoài ±300s.                                                          |
| `403`         | `FORBIDDEN` / `HOLD_FORBIDDEN`                                                                                                                       | Không phải chủ sở hữu phiên giữ/đơn đặt chỗ hoặc nhân sự ngoài phạm vi `cinemaIds`.                                              |
| `404`         | `SHOWTIME_NOT_FOUND` / `HOLD_NOT_FOUND` / `BOOKING_NOT_FOUND` / `PAYMENT_NOT_FOUND`                                                                  | Không tìm thấy suất chiếu, phiên giữ, đơn hoặc giao dịch thuộc đơn.                                                              |
| `404`         | `BOOKING_LOOKUP_FAILED`                                                                                                                              | Thông báo chung khi `bookingCode` hoặc `email` tra cứu không khớp.                                                               |
| `409`         | `SEAT_CONFLICT` / `SEAT_UNAVAILABLE` / `HOLD_EXPIRED` / `HOLD_ALREADY_CONVERTED` / `BOOKING_EXPIRED` / `BOOKING_NOT_PAYABLE` / `ONLINE_SALES_CLOSED` | Xung đột giữ ghế, ghế bảo trì không khả dụng, hết hạn giữ ghế/thanh toán, đơn đã chốt hoặc suất đóng bán online (trước 15 phút). |
| `429`         | `RATE_LIMITED`                                                                                                                                       | Vượt ngưỡng giới hạn tần suất (tra cứu `POST /api/v1/bookings/lookup` tối đa 15 lần / 15 phút).                                  |
| `502` / `503` | `PAYMENT_SERVICE_ERROR` / `PAYMENT_NOT_CONFIGURED` / `UPSTREAM_CINEMAS_UNAVAILABLE`                                                                  | Dịch vụ Payment hoặc nguồn sơ đồ Rạp tạm gián đoạn/chưa cấu hình.                                                                |

## Hướng dẫn chạy & kiểm chứng nhanh

Xem thêm [hướng dẫn callback Payment → Core](../../../../payment/CALLBACK_DEMO.md):

1. `docker compose up --build -d --wait` (đảm bảo `PAYMENT_CALLBACK_ENABLED=true`, `PAYMENT_SERVICE_SECRET` và `PAYMENT_CALLBACK_SECRET` khớp giữa `core` và `payment`).
2. Mở `/showtimes/<showtime-uuid-thật>/seats` (chọn suất chiếu thật từ `GET /api/v1/showtimes`) → chọn ghế (ghế bảo trì hiển thị `Không khả dụng`) → giữ ghế → chuyển `/checkout/:holdId` → chọn combo thật từ bảng `combos` & nhập thông tin → tạo đơn (`POST /api/v1/bookings`) → nhận callback (`succeeded`/`failed`/`expired`) → tra cứu vé tại `/lookup` (`POST /api/v1/bookings/lookup`).
3. Xem Swagger UI tại `http://localhost:3001/docs` để thử nghiệm trực tiếp các endpoint.
4. Chạy bộ kiểm thử tự động: `npm run check:quiet` (nhanh), `npm test` và `npm run test:coverage`.
