# Thiết kế CSDL — Giữ ghế, đặt chỗ, vé và check-in

- Phụ trách: **Nguyễn Anh Thái**.
- Database: **Core** (`sky_core`, PostgreSQL 17).
- Trạng thái: **Đã triển khai đầy đủ schema đặt chỗ trên Core (11 bảng nghiệp vụ, đồng bộ tới migration `202612220002_booking_refund_events.cjs`)**.
- ERD mô-đun sử dụng Mermaid `erDiagram` trực tiếp tại mục 2 bên dưới (đồng bộ với Knex migration và hợp đồng Zod tại `packages/contracts`).

## 1. Phạm vi cần thiết kế

- Thiết kế đầy đủ 11 bảng nghiệp vụ đặt chỗ: giữ ghế tạm (`seat_holds`), chi tiết ghế giữ (`seat_hold_items`), đơn đặt chỗ (`bookings`), chi tiết ghế đặt (`booking_seats`), chi tiết combo đặt (`booking_combos`), vé điện tử (`tickets`), bản ghi check-in (`check_ins`), lịch sử trạng thái đơn (`booking_status_history`), nhật ký sự kiện thanh toán/lũy đẳng (`booking_payment_events`), hộp thư thông báo giao dịch (`core_notification_outbox`) và nhật ký sự kiện hoàn tiền (`booking_refund_events`).
- Dùng transaction PostgreSQL (`pg_advisory_xact_lock` theo thứ tự ghế tăng dần), lazy-expire độ trễ 0 giây theo đồng hồ server DB (`NOW()`) và partial unique indexes trên `(showtime_id, seat_id)` để bảo đảm tuyệt đối không bán/giữ trùng cùng ghế trong một suất chiếu.
- Tách bạch vòng đời **Phiên giữ ghế** (`active` → `released` | `expired` | `converted`) và **Đơn đặt chỗ** (chỉ khởi tạo khi sang bước thanh toán: `pending_payment` → `confirmed` | `cancelled` | `expired`); quy định rõ chính sách hủy đơn, hoàn tiền giả lập và check-in một lần.
- Hỗ trợ khách vãng lai (`user_id` nullable) qua cookie phiên `sky_guest_session` lưu mã băm `SHA-256` (`guest_session_hash`), đồng thời hỗ trợ tra cứu đơn bằng `booking_code` + `customer_email` và che PII khi hiển thị.
- Chốt với Nguyễn Trung Chính hợp đồng tạo giao dịch và callback xác thực chữ ký `HMAC-SHA256`; tuyệt đối **không** tạo foreign key sang database `Payment`.

## 2. ERD mô-đun

```mermaid
erDiagram
  SEAT_HOLDS {
    uuid id PK
    text showtime_id
    text holder_type
    text user_id
    text guest_session_hash
    text status
    timestamptz expires_at
    timestamptz released_at
    timestamptz converted_at
    timestamptz created_at
    timestamptz updated_at
  }

  SEAT_HOLD_ITEMS {
    uuid id PK
    uuid hold_id FK
    text showtime_id
    text seat_id
    text seat_code
    text seat_type
    integer seat_count
    integer unit_price_vnd
    boolean is_active
    timestamptz created_at
  }

  BOOKINGS {
    uuid id PK
    text booking_code UK
    uuid seat_hold_id FK
    text showtime_id
    jsonb showtime_snapshot
    text user_id
    text guest_session_hash
    text customer_name
    text customer_email
    text customer_phone
    integer seats_subtotal_vnd
    integer combos_subtotal_vnd
    integer total_vnd
    text status
    timestamptz hold_expires_at
    timestamptz confirmed_at
    timestamptz cancelled_at
    timestamptz expired_at
    text cancellation_reason
    text payment_transaction_ref
    text refund_status
    uuid refund_id
    timestamptz refunded_at
    uuid refunded_by
    timestamptz created_at
    timestamptz updated_at
  }

  BOOKING_SEATS {
    uuid id PK
    uuid booking_id FK
    text showtime_id
    text seat_id
    text seat_code
    text seat_type
    integer seat_count
    integer unit_price_vnd
    boolean is_active
    timestamptz created_at
  }

  BOOKING_COMBOS {
    uuid id PK
    uuid booking_id FK
    text combo_id
    text combo_name
    integer quantity
    integer unit_price_vnd
    integer line_total_vnd
    timestamptz created_at
  }

  TICKETS {
    uuid id PK
    uuid booking_id FK
    uuid booking_seat_id FK
    text ticket_code UK
    text qr_payload
    text status
    timestamptz issued_at
    timestamptz voided_at
  }

  CHECK_INS {
    uuid id PK
    uuid ticket_id FK
    uuid booking_id FK
    text cinema_id
    text showtime_id
    text checked_in_by
    timestamptz checked_in_at
  }

  BOOKING_STATUS_HISTORY {
    uuid id PK
    uuid booking_id FK
    text from_status
    text to_status
    text reason
    text actor_type
    text actor_id
    timestamptz created_at
  }

  BOOKING_PAYMENT_EVENTS {
    uuid id PK
    uuid booking_id FK
    text booking_code
    text payment_event_id UK
    text payment_transaction_id
    text callback_status
    integer amount_vnd
    text handling_outcome
    timestamptz confirmed_at
    timestamptz received_at
  }

  CORE_NOTIFICATION_OUTBOX {
    uuid id PK
    text idempotency_key UK
    text template_key
    text recipient_email
    text reference_type
    text reference_id
    jsonb payload
    text status
    integer attempt_count
    timestamptz next_attempt_at
    timestamptz locked_until
    text last_error_code
    timestamptz sent_at
    timestamptz created_at
    timestamptz updated_at
  }

  BOOKING_REFUND_EVENTS {
    uuid id PK
    uuid booking_id FK
    uuid refund_id
    uuid payment_event_id UK
    text status
    integer amount_vnd
    timestamptz confirmed_at
    timestamptz received_at
  }

  SEAT_HOLDS ||--o{ SEAT_HOLD_ITEMS : "contains"
  SEAT_HOLDS ||--o| BOOKINGS : "converts_to"
  BOOKINGS ||--o{ BOOKING_SEATS : "reserves"
  BOOKINGS ||--o{ BOOKING_COMBOS : "includes"
  BOOKINGS ||--o{ TICKETS : "issues"
  BOOKING_SEATS ||--o{ TICKETS : "admits"
  TICKETS ||--o| CHECK_INS : "verified_by"
  BOOKINGS ||--o{ CHECK_INS : "logs"
  BOOKINGS ||--o{ BOOKING_STATUS_HISTORY : "audits"
  BOOKINGS ||--o{ BOOKING_PAYMENT_EVENTS : "records"
  BOOKINGS ||--o{ BOOKING_REFUND_EVENTS : "refunds"
  BOOKINGS ||--o{ CORE_NOTIFICATION_OUTBOX : "notifies"
```

## 3. Danh sách bảng

| Database | Tên bảng tiếng Anh         | Mục đích                                                           | Phạm vi                           | Người sở hữu    |
| -------- | -------------------------- | ------------------------------------------------------------------ | --------------------------------- | --------------- |
| Core     | `seat_holds`               | Phiên giữ ghế tạm thời (thành viên hoặc khách vãng lai)            | Triển khai tuần 1 (mốc 08/12)     | Nguyễn Anh Thái |
| Core     | `seat_hold_items`          | Chi tiết ghế trong phiên giữ + khóa chống giữ trùng                | Triển khai tuần 1 (mốc 08/12)     | Nguyễn Anh Thái |
| Core     | `bookings`                 | Đơn đặt chỗ (khởi tạo khi từ hold chuyển sang thanh toán)          | Migration tuần 1; API tuần 2      | Nguyễn Anh Thái |
| Core     | `booking_seats`            | Chi tiết ghế đặt kèm bản chụp giá VND & chống bán trùng            | Migration tuần 1; API tuần 2      | Nguyễn Anh Thái |
| Core     | `booking_combos`           | Chi tiết combo bắp nước kèm bản chụp giá VND                       | Migration tuần 1; API tuần 2      | Nguyễn Anh Thái |
| Core     | `tickets`                  | Vé điện tử theo từng lượt vào (1 vé/lượt) phục vụ phát hành QR     | Migration tuần 1; API tuần 2      | Nguyễn Anh Thái |
| Core     | `check_ins`                | Ghi nhận check-in một lần duy nhất cho từng vé                     | Migration tuần 1; API tuần 2      | Nguyễn Anh Thái |
| Core     | `booking_status_history`   | Nhật ký bất biến các lần chuyển trạng thái đơn                     | Migration tuần 1; API tuần 2      | Nguyễn Anh Thái |
| Core     | `booking_payment_events`   | Lưu sự kiện callback & khóa lũy đẳng từ Payment DB                 | Migration tuần 1; API tuần 2      | Nguyễn Anh Thái |
| Core     | `core_notification_outbox` | Hộp thư gửi email giao dịch bất đồng bộ (idempotency, retry/lease) | Migration 20/12; worker thông báo | Nguyễn Anh Thái |
| Core     | `booking_refund_events`    | Nhật ký sự kiện hoàn tiền bất biến theo từng giao dịch hoàn        | Migration 22/12; API hoàn tiền    | Nguyễn Anh Thái |

## 4. Chi tiết từng bảng

### Bảng `seat_holds`

| Cột                  | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                 | Ý nghĩa                                      |
| -------------------- | --------------- | -------- | ------------------- | ------------------------------------------------------------------ | -------------------------------------------- |
| `id`                 | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                               | Mã phiên giữ ghế                             |
| `showtime_id`        | `TEXT`          | Không    | —                   | `INDEX`                                                            | Mã suất chiếu (tham chiếu `cinemas`)         |
| `holder_type`        | `TEXT`          | Không    | —                   | `CHECK (holder_type IN ('user', 'guest'))`                         | Chủ thể giữ là user hay guest                |
| `user_id`            | `TEXT`          | Có       | `NULL`              | `CHECK` đồng bộ với `holder_type`                                  | Mã tài khoản thành viên                      |
| `guest_session_hash` | `TEXT`          | Có       | `NULL`              | `CHECK` đồng bộ với `holder_type`                                  | SHA-256 của token cookie `sky_guest_session` |
| `status`             | `TEXT`          | Không    | `'active'`          | `CHECK (status IN ('active', 'converted', 'released', 'expired'))` | Trạng thái phiên giữ                         |
| `expires_at`         | `TIMESTAMPTZ`   | Không    | —                   | `CHECK (expires_at > created_at)`                                  | Mốc hết hạn do server quyết định             |
| `released_at`        | `TIMESTAMPTZ`   | Có       | `NULL`              | —                                                                  | Thời điểm giải phóng chủ động/thay thế       |
| `converted_at`       | `TIMESTAMPTZ`   | Có       | `NULL`              | —                                                                  | Thời điểm chuyển thành `bookings`            |
| `created_at`         | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                                  | Thời điểm tạo phiên giữ                      |
| `updated_at`         | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                                  | Thời điểm cập nhật gần nhất                  |

### Bảng `seat_hold_items`

| Cột              | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                   | Ý nghĩa                              |
| ---------------- | --------------- | -------- | ------------------- | -------------------------------------------------------------------- | ------------------------------------ |
| `id`             | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                                 | Mã chi tiết ghế giữ                  |
| `hold_id`        | `UUID`          | Không    | —                   | `FK -> seat_holds(id) ON DELETE CASCADE`, `INDEX`                    | Phiên giữ cha                        |
| `showtime_id`    | `TEXT`          | Không    | —                   | `INDEX`                                                              | Mã suất chiếu                        |
| `seat_id`        | `TEXT`          | Không    | —                   | `UNIQUE (hold_id, seat_id)`, partial unique `(showtime_id, seat_id)` | Mã ghế                               |
| `seat_code`      | `TEXT`          | Không    | —                   | —                                                                    | Mã hiển thị ghế (e.g. `E5`, `H3-H4`) |
| `seat_type`      | `TEXT`          | Không    | —                   | `CHECK (seat_type IN ('standard', 'vip', 'couple'))`                 | Loại ghế                             |
| `seat_count`     | `INTEGER`       | Không    | —                   | `CHECK (seat_count IN (1, 2))`                                       | Số chỗ (`1` hoặc `2`)                |
| `unit_price_vnd` | `INTEGER`       | Không    | —                   | `CHECK (unit_price_vnd >= 0)`                                        | Bản chụp đơn giá VND                 |
| `is_active`      | `BOOLEAN`       | Không    | `TRUE`              | —                                                                    | Cờ khóa ghế khi hold đang `active`   |
| `created_at`     | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                                    | Thời điểm tạo                        |

### Bảng `bookings`

| Cột                       | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                               | Ý nghĩa                                                           |
| ------------------------- | --------------- | -------- | ------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `id`                      | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                                             | Mã đơn đặt chỗ                                                    |
| `booking_code`            | `TEXT`          | Không    | —                   | `UNIQUE`                                                                         | Mã tra cứu khó đoán                                               |
| `seat_hold_id`            | `UUID`          | Không    | —                   | `UNIQUE`, `FK -> seat_holds(id) ON DELETE RESTRICT`                              | Phiên giữ nguồn                                                   |
| `showtime_id`             | `TEXT`          | Không    | —                   | `INDEX`                                                                          | Mã suất chiếu                                                     |
| `showtime_snapshot`       | `JSONB`         | Có       | `NULL`              | —                                                                                | Bản chụp thông tin suất chiếu, phim, rạp, phòng tại thời điểm đặt |
| `user_id`                 | `TEXT`          | Có       | `NULL`              | `INDEX`                                                                          | Mã thành viên (NULL nếu guest)                                    |
| `guest_session_hash`      | `TEXT`          | Có       | `NULL`              | —                                                                                | Hash phiên guest khi đặt                                          |
| `customer_name`           | `TEXT`          | Không    | —                   | —                                                                                | Tên người nhận vé                                                 |
| `customer_email`          | `TEXT`          | Không    | —                   | —                                                                                | Email nhận vé & tra cứu                                           |
| `customer_phone`          | `TEXT`          | Không    | —                   | —                                                                                | Số điện thoại liên hệ                                             |
| `seats_subtotal_vnd`      | `INTEGER`       | Không    | —                   | `CHECK (seats_subtotal_vnd >= 0)`                                                | Tiền ghế (VND nguyên)                                             |
| `combos_subtotal_vnd`     | `INTEGER`       | Không    | `0`                 | `CHECK (combos_subtotal_vnd >= 0)`                                               | Tiền combo (VND nguyên)                                           |
| `total_vnd`               | `INTEGER`       | Không    | —                   | `CHECK (total_vnd = seats_subtotal_vnd + combos_subtotal_vnd)`                   | Tổng thanh toán                                                   |
| `status`                  | `TEXT`          | Không    | `'pending_payment'` | `CHECK (status IN ('pending_payment', 'confirmed', 'cancelled', 'expired'))`     | Trạng thái đơn                                                    |
| `hold_expires_at`         | `TIMESTAMPTZ`   | Không    | —                   | —                                                                                | Hạn thanh toán kế thừa từ `seat_holds`                            |
| `confirmed_at`            | `TIMESTAMPTZ`   | Có       | `NULL`              | —                                                                                | Thời điểm xác nhận thanh toán                                     |
| `cancelled_at`            | `TIMESTAMPTZ`   | Có       | `NULL`              | —                                                                                | Thời điểm hủy đơn                                                 |
| `expired_at`              | `TIMESTAMPTZ`   | Có       | `NULL`              | —                                                                                | Thời điểm hết hạn                                                 |
| `cancellation_reason`     | `TEXT`          | Có       | `NULL`              | —                                                                                | Lý do hủy                                                         |
| `payment_transaction_ref` | `TEXT`          | Có       | `NULL`              | —                                                                                | Mã tham chiếu giao dịch Payment                                   |
| `refund_status`           | `TEXT`          | Không    | `'none'`            | `CHECK (refund_status IN ('none', 'required', 'pending', 'refunded', 'failed'))` | Trạng thái hoàn tiền của đơn                                      |
| `refund_id`               | `UUID`          | Có       | `NULL`              | —                                                                                | Mã giao dịch hoàn tiền bên Payment                                |
| `refunded_at`             | `TIMESTAMPTZ`   | Có       | `NULL`              | —                                                                                | Thời điểm hoàn tiền được xác nhận                                 |
| `refunded_by`             | `UUID`          | Có       | `NULL`              | `FK -> users(id) ON DELETE SET NULL`                                             | Người kích hoạt hoàn tiền                                         |
| `created_at`              | `TIMESTAMPTZ`   | Không    | `NOW()`             | `INDEX`                                                                          | Thời điểm tạo đơn                                                 |
| `updated_at`              | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                                                | Thời điểm cập nhật gần nhất                                       |

### Bảng `booking_seats`

| Cột              | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                      | Ý nghĩa                                          |
| ---------------- | --------------- | -------- | ------------------- | ----------------------------------------------------------------------- | ------------------------------------------------ |
| `id`             | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                                    | Mã dòng ghế đặt                                  |
| `booking_id`     | `UUID`          | Không    | —                   | `FK -> bookings(id) ON DELETE CASCADE`, `INDEX`                         | Đơn đặt chỗ cha                                  |
| `showtime_id`    | `TEXT`          | Không    | —                   | `INDEX`                                                                 | Mã suất chiếu                                    |
| `seat_id`        | `TEXT`          | Không    | —                   | `UNIQUE (booking_id, seat_id)`, partial unique `(showtime_id, seat_id)` | Mã ghế                                           |
| `seat_code`      | `TEXT`          | Không    | —                   | —                                                                       | Mã hiển thị ghế                                  |
| `seat_type`      | `TEXT`          | Không    | —                   | `CHECK (seat_type IN ('standard', 'vip', 'couple'))`                    | Bản chụp loại ghế                                |
| `seat_count`     | `INTEGER`       | Không    | —                   | `CHECK (seat_count IN (1, 2))`                                          | Số chỗ                                           |
| `unit_price_vnd` | `INTEGER`       | Không    | —                   | `CHECK (unit_price_vnd >= 0)`                                           | Bản chụp đơn giá ghế                             |
| `is_active`      | `BOOLEAN`       | Không    | `TRUE`              | —                                                                       | `TRUE` khi đơn đang chờ thanh toán / đã xác nhận |
| `created_at`     | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                                       | Thời điểm ghi nhận                               |

### Bảng `booking_combos`

| Cột              | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                   | Ý nghĩa                         |
| ---------------- | --------------- | -------- | ------------------- | ---------------------------------------------------- | ------------------------------- |
| `id`             | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                 | Mã dòng combo đặt               |
| `booking_id`     | `UUID`          | Không    | —                   | `FK -> bookings(id) ON DELETE CASCADE`, `INDEX`      | Đơn đặt chỗ cha                 |
| `combo_id`       | `TEXT`          | Không    | —                   | `UNIQUE (booking_id, combo_id)`                      | Mã combo (tham chiếu `cinemas`) |
| `combo_name`     | `TEXT`          | Không    | —                   | —                                                    | Bản chụp tên combo              |
| `quantity`       | `INTEGER`       | Không    | —                   | `CHECK (quantity > 0)`                               | Số lượng                        |
| `unit_price_vnd` | `INTEGER`       | Không    | —                   | `CHECK (unit_price_vnd >= 0)`                        | Bản chụp đơn giá combo          |
| `line_total_vnd` | `INTEGER`       | Không    | —                   | `CHECK (line_total_vnd = quantity * unit_price_vnd)` | Thành tiền dòng                 |
| `created_at`     | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                    | Thời điểm ghi nhận              |

### Bảng `tickets`

| Cột               | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                    | Ý nghĩa                            |
| ----------------- | --------------- | -------- | ------------------- | ----------------------------------------------------- | ---------------------------------- |
| `id`              | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                  | Mã vé nội bộ                       |
| `booking_id`      | `UUID`          | Không    | —                   | `INDEX`, `FK -> bookings(id) ON DELETE RESTRICT`      | Đơn đã xác nhận                    |
| `booking_seat_id` | `UUID`          | Không    | —                   | `INDEX`, `FK -> booking_seats(id) ON DELETE RESTRICT` | Lượt vào tương ứng (1 vé mỗi lượt) |
| `ticket_code`     | `TEXT`          | Không    | —                   | `UNIQUE`                                              | Mã vé soát QR                      |
| `qr_payload`      | `TEXT`          | Không    | —                   | —                                                     | Nội dung mã QR (không PII thô)     |
| `status`          | `TEXT`          | Không    | `'valid'`           | `CHECK (status IN ('valid', 'used', 'voided'))`       | Trạng thái sử dụng                 |
| `issued_at`       | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                     | Thời điểm phát hành                |
| `voided_at`       | `TIMESTAMPTZ`   | Có       | `NULL`              | —                                                     | Thời điểm vô hiệu khi hủy          |

### Bảng `check_ins`

| Cột             | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                               | Ý nghĩa                            |
| --------------- | --------------- | -------- | ------------------- | ------------------------------------------------ | ---------------------------------- |
| `id`            | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                             | Mã lượt check-in                   |
| `ticket_id`     | `UUID`          | Không    | —                   | `UNIQUE`, `FK -> tickets(id) ON DELETE RESTRICT` | Bảo đảm 1 vé check-in tối đa 1 lần |
| `booking_id`    | `UUID`          | Không    | —                   | `FK -> bookings(id) ON DELETE RESTRICT`, `INDEX` | Đơn đặt chỗ                        |
| `cinema_id`     | `TEXT`          | Không    | —                   | `INDEX`                                          | Cụm rạp soát vé                    |
| `showtime_id`   | `TEXT`          | Không    | —                   | `INDEX`                                          | Suất chiếu soát vé                 |
| `checked_in_by` | `TEXT`          | Không    | —                   | —                                                | Nhân viên soát vé                  |
| `checked_in_at` | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                | Thời điểm vào rạp                  |

### Bảng `booking_status_history`

| Cột           | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                                        | Ý nghĩa            |
| ------------- | --------------- | -------- | ------------------- | ----------------------------------------------------------------------------------------- | ------------------ |
| `id`          | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                                                      | Mã nhật ký         |
| `booking_id`  | `UUID`          | Không    | —                   | `FK -> bookings(id) ON DELETE CASCADE`, `INDEX`                                           | Đơn đặt chỗ        |
| `from_status` | `TEXT`          | Có       | `NULL`              | `CHECK` (`NULL` hoặc trạng thái hợp lệ)                                                   | Trạng thái cũ      |
| `to_status`   | `TEXT`          | Không    | —                   | `CHECK (to_status IN ('pending_payment', 'confirmed', 'cancelled', 'expired'))`           | Trạng thái mới     |
| `reason`      | `TEXT`          | Không    | —                   | —                                                                                         | Lý do chuyển đổi   |
| `actor_type`  | `TEXT`          | Không    | —                   | `CHECK (actor_type IN ('user', 'guest', 'staff', 'admin', 'system', 'payment_callback'))` | Tác nhân           |
| `actor_id`    | `TEXT`          | Có       | `NULL`              | —                                                                                         | Định danh tác nhân |
| `created_at`  | `TIMESTAMPTZ`   | Không    | `NOW()`             | `INDEX`                                                                                   | Thời điểm chuyển   |

### Bảng `booking_payment_events`

| Cột                      | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                                                                                                 | Ý nghĩa                                     |
| ------------------------ | --------------- | -------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `id`                     | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                                                                                                               | Mã sự kiện                                  |
| `booking_id`             | `UUID`          | Có       | `NULL`              | `FK -> bookings(id) ON DELETE SET NULL`, `INDEX`                                                                                                   | Đơn liên quan                               |
| `booking_code`           | `TEXT`          | Không    | —                   | `INDEX`                                                                                                                                            | Mã tham chiếu đơn                           |
| `payment_event_id`       | `TEXT`          | Không    | —                   | `UNIQUE`                                                                                                                                           | Khóa lũy đẳng callback                      |
| `payment_transaction_id` | `TEXT`          | Không    | —                   | `INDEX`                                                                                                                                            | Mã giao dịch bên Payment                    |
| `callback_status`        | `TEXT`          | Không    | —                   | `CHECK (callback_status IN ('succeeded', 'failed', 'expired'))`                                                                                    | Trạng thái callback (gồm giao dịch hết hạn) |
| `amount_vnd`             | `INTEGER`       | Không    | —                   | `CHECK (amount_vnd >= 0)`                                                                                                                          | Số tiền VND                                 |
| `handling_outcome`       | `TEXT`          | Không    | —                   | `CHECK (handling_outcome IN ('confirmed', 'failed_expired_or_cancelled', 'late_payment_refund_required', 'amount_mismatch', 'booking_not_found'))` | Kết quả xử lý tại Core                      |
| `confirmed_at`           | `TIMESTAMPTZ`   | Không    | —                   | —                                                                                                                                                  | Thời điểm Payment xác nhận                  |
| `received_at`            | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                                                                                                                  | Thời điểm Core tiếp nhận                    |

### Bảng `core_notification_outbox`

| Cột               | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                                                                             | Ý nghĩa                     |
| ----------------- | --------------- | -------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| `id`              | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                                                                                           | Mã bản ghi outbox           |
| `idempotency_key` | `VARCHAR(128)`  | Không    | —                   | `UNIQUE`                                                                                                                       | Khóa chống gửi trùng        |
| `template_key`    | `VARCHAR(40)`   | Không    | —                   | `CHECK (template_key IN ('verify_email', 'reset_password', 'booking_ticket', 'booking_cancelled', 'payment_refund_required'))` | Mẫu email giao dịch         |
| `recipient_email` | `VARCHAR(254)`  | Không    | —                   | —                                                                                                                              | Email người nhận            |
| `reference_type`  | `VARCHAR(24)`   | Không    | —                   | `CHECK (reference_type IN ('user', 'booking'))`                                                                                | Loại thực thể tham chiếu    |
| `reference_id`    | `VARCHAR(128)`  | Không    | —                   | —                                                                                                                              | Mã thực thể tham chiếu      |
| `payload`         | `JSONB`         | Không    | —                   | —                                                                                                                              | Dữ liệu mẫu email           |
| `status`          | `VARCHAR(16)`   | Không    | `'pending'`         | `CHECK (status IN ('pending', 'sending', 'retry_wait', 'sent', 'dead'))`                                                       | Trạng thái gửi              |
| `attempt_count`   | `INTEGER`       | Không    | `0`                 | `CHECK (attempt_count >= 0)`                                                                                                   | Số lần thử gửi              |
| `next_attempt_at` | `TIMESTAMPTZ`   | Không    | `NOW()`             | partial `INDEX (status, next_attempt_at)`                                                                                      | Lịch thử lại kế tiếp        |
| `locked_until`    | `TIMESTAMPTZ`   | Có       | `NULL`              | partial `INDEX (locked_until)`                                                                                                 | Hạn khóa xử lý của worker   |
| `last_error_code` | `VARCHAR(64)`   | Có       | `NULL`              | —                                                                                                                              | Mã lỗi lần gửi gần nhất     |
| `sent_at`         | `TIMESTAMPTZ`   | Có       | `NULL`              | —                                                                                                                              | Thời điểm gửi thành công    |
| `created_at`      | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                                                                                              | Thời điểm tạo               |
| `updated_at`      | `TIMESTAMPTZ`   | Không    | `NOW()`             | —                                                                                                                              | Thời điểm cập nhật gần nhất |

### Bảng `booking_refund_events`

| Cột                | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                             | Ý nghĩa                            |
| ------------------ | --------------- | -------- | ------------------- | ------------------------------------------------------------------------------ | ---------------------------------- |
| `id`               | `UUID`          | Không    | `gen_random_uuid()` | `PK`                                                                           | Mã sự kiện hoàn tiền               |
| `booking_id`       | `UUID`          | Không    | —                   | `FK -> bookings(id) ON DELETE CASCADE`, `INDEX (booking_id, received_at DESC)` | Đơn được hoàn tiền                 |
| `refund_id`        | `UUID`          | Không    | —                   | `INDEX`                                                                        | Mã giao dịch hoàn tiền bên Payment |
| `payment_event_id` | `UUID`          | Không    | —                   | `UNIQUE`                                                                       | Khóa lũy đẳng sự kiện hoàn tiền    |
| `status`           | `VARCHAR(16)`   | Không    | —                   | `CHECK (status IN ('succeeded', 'failed'))`                                    | Kết quả hoàn tiền                  |
| `amount_vnd`       | `INTEGER`       | Không    | —                   | `CHECK (amount_vnd > 0)`                                                       | Số tiền hoàn (VND)                 |
| `confirmed_at`     | `TIMESTAMPTZ`   | Không    | —                   | —                                                                              | Thời điểm Payment xác nhận         |
| `received_at`      | `TIMESTAMPTZ`   | Không    | `clock_timestamp()` | —                                                                              | Thời điểm Core tiếp nhận           |

## 5. Quan hệ, chỉ mục, sơ đồ trạng thái và quy tắc

### 5.1 Ràng buộc chống giữ/bán trùng & giới hạn giữ ghế

- `uq_seat_hold_items_active_seat`: `CREATE UNIQUE INDEX ... ON seat_hold_items (showtime_id, seat_id) WHERE is_active = TRUE` — bảo đảm mỗi ghế trong suất chỉ nằm trong tối đa 1 hold active.
- `uq_booking_seats_active_seat`: `CREATE UNIQUE INDEX ... ON booking_seats (showtime_id, seat_id) WHERE is_active = TRUE` — bảo đảm mỗi ghế trong suất chỉ thuộc tối đa 1 đơn đang chờ thanh toán / đã xác nhận.
- `uq_seat_holds_active_holder_user` & `uq_seat_holds_active_holder_guest`: mỗi thành viên hoặc phiên khách vãng lai chỉ có tối đa 1 hold `active` trong cùng suất chiếu; giữ mới sẽ tự động giải phóng hold cũ trong cùng transaction (rollback bảo toàn hold cũ nếu ghế mới bị `409`).
- Transaction giữ ghế dùng `SELECT pg_advisory_xact_lock(hashtextextended(..., 0))` theo thứ tự khóa tăng dần, kiểm tra xung đột trên cả `seat_hold_items` và `booking_seats`.

### 5.2 Sơ đồ trạng thái & cơ chế hết hạn giữ ghế (độ trễ 0 giây)

```mermaid
stateDiagram-v2
  [*] --> active: "POST giữ ghế (server tính expires_at)"
  active --> released: "Khách hủy giữ / thay thế giữ / đổi suất"
  active --> expired: "NOW() >= expires_at (lazy-expire 0s)"
  active --> converted: "Tạo đơn pending_payment (Tuần 2)"
  released --> [*]
  expired --> [*]
  converted --> [*]
```

```mermaid
stateDiagram-v2
  [*] --> pending_payment: "Chuyển từ seat_holds(active)"
  pending_payment --> confirmed: "Callback succeeded đúng hạn & khớp số tiền"
  pending_payment --> expired: "NOW() >= hold_expires_at hoặc callback failed"
  pending_payment --> cancelled: "Hủy đơn chưa thanh toán"
  confirmed --> cancelled: "Hủy >= 60 phút trước suất & chưa check-in (hoàn tiền giả lập)"
  confirmed --> [*]: "Check-in 1 lần (tickets.status = used)"
  expired --> [*]: "Callback về muộn -> hoàn tiền giả lập"
  cancelled --> [*]: "Callback về muộn -> hoàn tiền giả lập"
```

- **Thời hạn giữ ghế do server quyết định:** `LEAST(NOW() + interval '5 minutes', starts_at - interval '15 minutes')` (cấm giữ khi `starts_at - NOW() <= 15 minutes`).
- **Hết hạn độ trễ 0 giây:** Mọi truy vấn đọc sơ đồ lọc `h.status = 'active' AND h.expires_at > NOW()`; mọi transaction ghi chạy lazy-expire `expires_at <= NOW()` trước khi kiểm tra xung đột.

#### Bảng quy tắc chuyển đổi trạng thái hợp lệ & bị cấm

| Thực thể     | Từ trạng thái                        | Sang trạng thái         | Hợp lệ?           | Điều kiện & Tác động ghế                                                                                                                                            |
| ------------ | ------------------------------------ | ----------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `seat_holds` | `active`                             | `released`              | Có                | Đúng chủ sở hữu hoặc tự động thay thế khi khách gửi hold mới cùng suất → set `is_active = false` ngay                                                               |
| `seat_holds` | `active`                             | `expired`               | Có                | `server_now >= expires_at` → set `is_active = false` ngay trong transaction                                                                                         |
| `seat_holds` | `active`                             | `converted`             | Có                | `server_now < expires_at`, chuyển quyền giữ ghế từ `seat_hold_items` sang `booking_seats` trong 1 transaction                                                       |
| `seat_holds` | `released` / `expired` / `converted` | Bất kỳ                  | **Cấm**           | Trạng thái kết thúc (terminal); muốn giữ lại phải tạo phiên mới                                                                                                     |
| `bookings`   | `pending_payment`                    | `confirmed`             | Có                | Callback hợp lệ khi `server_now <= hold_expires_at` và `amount_vnd = total_vnd`; cấp 1 `tickets` (`valid`)                                                          |
| `bookings`   | `pending_payment`                    | `pending_payment`       | Có                | Callback `failed` khi `server_now < hold_expires_at`: giữ nguyên `pending_payment` & `booking_seats.is_active = true` để khách thử thanh toán lại (không gia hạn)   |
| `bookings`   | `pending_payment`                    | `cancelled` / `expired` | Có                | Hủy hoặc quá `hold_expires_at` → set `booking_seats.is_active = false` giải phóng ghế ngay                                                                          |
| `bookings`   | `confirmed`                          | `cancelled`             | Có                | Chưa có bản ghi `check_ins` và `starts_at - server_now >= 60 phút` → vô hiệu vé (`voided`), set `booking_seats.is_active = false`, kích hoạt hoàn tiền giả lập 100% |
| `bookings`   | `confirmed`                          | `cancelled`             | **Cấm**           | Nếu đã check-in hoặc còn < 60 phút trước giờ chiếu                                                                                                                  |
| `bookings`   | `expired` / `cancelled`              | `confirmed`             | **Cấm tuyệt đối** | Thanh toán về muộn chỉ ghi `booking_payment_events (late_payment_refund_required)` và kích hoạt hoàn tiền giả lập                                                   |

#### Quy tắc khách vãng lai, tra cứu đơn và che PII

- Khách vãng lai không cần tài khoản (`bookings.user_id` cho phép `NULL`); phiên giữ ghế được gắn với `holder_type = 'guest'` và `guest_session_hash` (`SHA-256` của token cookie `sky_guest_session` cờ `HttpOnly`, `SameSite=Strict`, `Secure` theo môi trường, không lưu ở `localStorage` hay query string).
- Tra cứu đơn khách vãng lai yêu cầu kết hợp `booking_code` (khó đoán) và `customer_email` khớp không phân biệt hoa thường (tối ưu bởi chỉ mục `idx_bookings_code_email_lower`) kèm rate limit; tuyệt đối không truyền email qua query string khi chuyển trang.
- Kết quả tra cứu công khai phải che một phần thông tin cá nhân: email hiển thị dạng che ký tự phần cục bộ (ví dụ `kh***@skycinema.local`) và số điện thoại chỉ giữ các chữ số đầu/cuối (ví dụ `090***0001`).

## 6. Phụ thuộc và câu hỏi cần review

- **Phan Văn Việt (`cinemas`)**: `showtime_id`, `seat_id`, `cinema_id`, `combo_id` hiện dùng `TEXT` qua ranh giới `SeatLayoutProvider` ([seat-layout-provider.ts](../../services/core/src/modules/bookings/seat-layout-provider.ts)) để ưu tiên lấy sơ đồ từ API Việt khi có (`CINEMAS_API_BASE_URL`) và không tự tạo bảng của `cinemas`.
- **Nguyễn Lê Đức Nhật (`auth`)**: `user_id` hiện là `TEXT NULL` để hỗ trợ cả thành viên và khách vãng lai (`sky_guest_session`).
- **Nguyễn Trung Chính (`payment` & Leader)**: Đã thống nhất cấu trúc `PaymentTransactionRequest`, `PaymentCallbackPayload` (ký `HMAC-SHA256`, cửa sổ ±300s) và 4 kịch bản lũy đẳng/về muộn tại [packages/contracts/src/index.ts](../../packages/contracts/src/index.ts), [packages/contracts/src/payment-signature.ts](../../packages/contracts/src/payment-signature.ts) và [services/payment/src/modules/integration/README.md](../../services/payment/src/modules/integration/README.md); không có FK sang `payment` DB.

## 7. Migration và seed

- Migration tuần 1 (9 bảng nền): [202612070001_bookings_core.cjs](../../services/core/migrations/202612070001_bookings_core.cjs)
- Bản chụp suất chiếu trên đơn: [202612140001_bookings_showtime_snapshot.cjs](../../services/core/migrations/202612140001_bookings_showtime_snapshot.cjs)
- Hỗ trợ callback `expired`: [202612180001_booking_payment_event_expired.cjs](../../services/core/migrations/202612180001_booking_payment_event_expired.cjs)
- Outbox thông báo & cột hoàn tiền trên đơn: [202612200002_outbox_and_refund_tracking.cjs](../../services/core/migrations/202612200002_outbox_and_refund_tracking.cjs)
- Chỉ mục báo cáo đơn đã xác nhận: [202612200003_reporting_indexes.cjs](../../services/core/migrations/202612200003_reporting_indexes.cjs)
- Vé theo từng lượt vào (`tickets.booking_seat_id`, bỏ `UNIQUE(booking_id)`): [202612220001_tickets_per_admission.cjs](../../services/core/migrations/202612220001_tickets_per_admission.cjs)
- Sự kiện hoàn tiền bất biến: [202612220002_booking_refund_events.cjs](../../services/core/migrations/202612220002_booking_refund_events.cjs)
- Chỉ mục tối ưu truy vấn đặt chỗ & suất chiếu: [202612240001_bookings_perf_indexes.cjs](../../services/core/migrations/202612240001_bookings_perf_indexes.cjs)
- Seed suất chiếu & ghế bán mẫu: [002_bookings_showtimes.cjs](../../services/core/seeds/002_bookings_showtimes.cjs)

## 8. Checklist bàn giao tuần 1 — 02–08/12/2026

- [x] Có ERD mô-đun và danh sách bảng.
- [x] Có cột, kiểu, khóa, quan hệ, ràng buộc và index.
- [x] Các phụ thuộc đã trao đổi và chuẩn hóa ranh giới bằng tài liệu + Zod contracts với thành viên liên quan.
- [ ] Leader đã review, ghi rõ điểm còn mở (chờ Chính review PR).
- [x] Có migration/seed phần được giao triển khai tuần này (`seat_holds`, `seat_hold_items` & đủ 9 bảng nền); phần tuần sau (`bookings` checkout, thanh toán đầy đủ, vé QR/email, WebSocket) được ghi rõ.
