# ERD tổng hợp SkyCinema

Cập nhật 28/12/2026 từ schema thực của bộ Docker local đã migrate main 8b72642; thay đổi hardening không thêm bảng. Không lấy mô tả tuần 1 thay cho schema hiện hành.

**34 bảng nghiệp vụ: Core 28, Payment 4, Notification 2.** Loại khỏi sơ đồ các bảng scaffold/migration kỹ thuật. [Snapshot cột, constraint và index](schema-snapshot.json) là nguồn chi tiết; không có dữ liệu người dùng hoặc khóa bí mật.

## Ranh giới database

```mermaid
flowchart LR
  SPA[React SPA] --> Core[Core API]
  Core --> CoreDB[(Core PostgreSQL)]
  Core -->|API key và JWT Ed25519 khi bật strict| Payment[Payment API]
  Core -->|API key và JWT Ed25519 khi bật strict| Notification[Notification API]
  Payment --> PaymentDB[(Payment PostgreSQL)]
  Notification --> NotificationDB[(Notification PostgreSQL)]
  Payment -->|Callback HMAC| Core
```

Không có foreign key xuyên ba database. `booking_ref`, reference ID trong email và payment transaction reference là mã tham chiếu qua hợp đồng API.

## Cách đọc

- Đường liền bên dưới chỉ vẽ **FK thực** đọc từ PostgreSQL. PK/FK trong thuộc tính cũng theo constraint thật.
- Chỉ hiện cột khóa và một số cột nghiệp vụ để sơ đồ đọc được. Kiểu là tên kiểu PostgreSQL, ví dụ `int4` là integer, `timestamptz` là timestamp with time zone. Snapshot chứa tất cả cột và index.
- Cột tham chiếu dạng text không có FK không được tự vẽ thành FK. Các liên hệ đó được ghi riêng cuối file, đặc biệt snapshot lịch sử Booking.
- Nhãn 0..1/0..n mô tả khả năng tồn tại ở DB; quy tắc ứng dụng có thể chặt hơn.

## Database core

```mermaid
erDiagram
  booking_combos {
    uuid id PK
    uuid booking_id FK
  }
  booking_payment_events {
    uuid id PK
    uuid booking_id FK
    int4 amount_vnd
  }
  booking_refund_events {
    uuid id PK
    uuid booking_id FK
    varchar status
    int4 amount_vnd
  }
  booking_seats {
    uuid id PK
    uuid booking_id FK
    text showtime_id
    int4 seat_count
    bool is_active
  }
  booking_status_history {
    uuid id PK
    uuid booking_id FK
  }
  bookings {
    uuid id PK
    uuid seat_hold_id FK
    text showtime_id
    text user_id
    int4 total_vnd
    text status
    text payment_transaction_ref
    uuid refunded_by FK
  }
  check_ins {
    uuid id PK
    uuid ticket_id FK
    uuid booking_id FK
    text showtime_id
  }
  cinema_default_prices {
    uuid cinema_id PK, FK
  }
  cinemas {
    uuid id PK
    varchar name
    bool is_active
  }
  combos {
    uuid id PK
    uuid cinema_id FK
    varchar name
    bool is_active
  }
  core_notification_outbox {
    uuid id PK
    varchar template_key
    varchar reference_id
    varchar status
  }
  core_refund_jobs {
    uuid id PK
    uuid booking_id FK
    int4 amount_vnd
    text status
  }
  genres {
    uuid id PK
    varchar name
  }
  movie_genres {
    uuid movie_id PK, FK
    uuid genre_id PK, FK
  }
  movies {
    uuid id PK
    varchar title
    varchar status
  }
  price_rules {
    uuid showtime_id PK, FK
    varchar seat_type PK
  }
  refresh_tokens {
    uuid id PK
    uuid user_id FK
    uuid replaced_by_token_id FK
  }
  roles {
    varchar code PK
    varchar name
  }
  rooms {
    uuid id PK
    uuid cinema_id FK
    varchar name
    bool is_active
  }
  seat_hold_items {
    uuid id PK
    uuid hold_id FK
    text showtime_id
    int4 seat_count
    bool is_active
  }
  seat_holds {
    uuid id PK
    text showtime_id
    text user_id
    text status
  }
  seats {
    uuid id PK
    uuid room_id FK
  }
  showtimes {
    uuid id PK
    uuid room_id FK
    uuid movie_id FK
    timestamptz starts_at
    timestamptz ends_at
    varchar status
  }
  tickets {
    uuid id PK
    uuid booking_id FK
    text status
    uuid booking_seat_id FK
  }
  user_action_tokens {
    uuid id PK
    uuid user_id FK
  }
  user_cinema_assignments {
    uuid id PK
    uuid user_id FK
    uuid cinema_id FK
    uuid assigned_by FK
  }
  user_oauth_accounts {
    uuid id PK
    uuid user_id FK
  }
  users {
    uuid id PK
    varchar role FK
    varchar status
  }
  bookings ||--o{ booking_combos : "booking_id"
  bookings o|--o{ booking_payment_events : "booking_id"
  bookings ||--o{ booking_refund_events : "booking_id"
  bookings ||--o{ booking_seats : "booking_id"
  bookings ||--o{ booking_status_history : "booking_id"
  users o|--o{ bookings : "refunded_by"
  seat_holds ||--o| bookings : "seat_hold_id"
  bookings ||--o{ check_ins : "booking_id"
  tickets ||--o| check_ins : "ticket_id"
  cinemas ||--o| cinema_default_prices : "cinema_id"
  cinemas ||--o{ combos : "cinema_id"
  bookings ||--o{ core_refund_jobs : "booking_id"
  genres ||--o{ movie_genres : "genre_id"
  movies ||--o{ movie_genres : "movie_id"
  showtimes ||--o{ price_rules : "showtime_id"
  refresh_tokens o|--o{ refresh_tokens : "replaced_by_token_id"
  users ||--o{ refresh_tokens : "user_id"
  cinemas ||--o{ rooms : "cinema_id"
  seat_holds ||--o{ seat_hold_items : "hold_id"
  rooms ||--o{ seats : "room_id"
  movies ||--o{ showtimes : "movie_id"
  rooms ||--o{ showtimes : "room_id"
  bookings ||--o{ tickets : "booking_id"
  booking_seats ||--o{ tickets : "booking_seat_id"
  users ||--o{ user_action_tokens : "user_id"
  cinemas ||--o{ user_cinema_assignments : "cinema_id"
  users o|--o{ user_cinema_assignments : "assigned_by"
  users ||--o{ user_cinema_assignments : "user_id"
  users ||--o{ user_oauth_accounts : "user_id"
  roles ||--o{ users : "role"
```

| Bảng                       | Số cột | FK thực | Index |
| -------------------------- | -----: | ------: | ----: |
| `booking_combos`           |      8 |       1 |     3 |
| `booking_payment_events`   |     10 |       1 |     5 |
| `booking_refund_events`    |      8 |       1 |     4 |
| `booking_seats`            |     11 |       1 |     5 |
| `booking_status_history`   |      8 |       1 |     3 |
| `bookings`                 |     26 |       2 |    10 |
| `check_ins`                |      7 |       2 |     5 |
| `cinema_default_prices`    |      6 |       1 |     1 |
| `cinemas`                  |      7 |       0 |     2 |
| `combos`                   |     10 |       1 |     2 |
| `core_notification_outbox` |     15 |       0 |     4 |
| `core_refund_jobs`         |     13 |       1 |     4 |
| `genres`                   |      5 |       0 |     3 |
| `movie_genres`             |      2 |       2 |     2 |
| `movies`                   |     18 |       0 |     5 |
| `price_rules`              |      6 |       1 |     1 |
| `refresh_tokens`           |     11 |       2 |     4 |
| `roles`                    |      4 |       0 |     1 |
| `rooms`                    |      8 |       1 |     2 |
| `seat_hold_items`          |     11 |       1 |     5 |
| `seat_holds`               |     11 |       0 |     5 |
| `seats`                    |      9 |       1 |     3 |
| `showtimes`                |     15 |       2 |     5 |
| `tickets`                  |      8 |       2 |     5 |
| `user_action_tokens`       |      8 |       1 |     3 |
| `user_cinema_assignments`  |      5 |       3 |     3 |
| `user_oauth_accounts`      |      6 |       1 |     3 |
| `users`                    |     13 |       1 |     3 |

## Database payment

```mermaid
erDiagram
  payment_refunds {
    uuid id PK
    uuid payment_id FK
    int4 amount_vnd
    varchar status
  }
  payment_transactions {
    uuid id PK
    varchar booking_ref
    int4 amount_vnd
    varchar status
  }
  payment_webhook_attempts {
    uuid id PK
    uuid event_id FK
    varchar status
  }
  payment_webhook_events {
    uuid id PK
    uuid payment_id FK
    uuid refund_id FK
  }
  payment_transactions ||--o| payment_refunds : "payment_id"
  payment_webhook_events ||--o{ payment_webhook_attempts : "event_id"
  payment_transactions ||--o{ payment_webhook_events : "payment_id"
  payment_refunds o|--o{ payment_webhook_events : "refund_id"
```

| Bảng                       | Số cột | FK thực | Index |
| -------------------------- | -----: | ------: | ----: |
| `payment_refunds`          |     18 |       1 |     5 |
| `payment_transactions`     |     23 |       0 |     5 |
| `payment_webhook_attempts` |      9 |       1 |     2 |
| `payment_webhook_events`   |     21 |       2 |     6 |

## Database notification

```mermaid
erDiagram
  notification_attempts {
    uuid id PK
    uuid job_id FK
    varchar status
  }
  notification_jobs {
    uuid id PK
    varchar template_key
    varchar reference_id
    varchar status
  }
  notification_jobs ||--o{ notification_attempts : "job_id"
```

| Bảng                    | Số cột | FK thực | Index |
| ----------------------- | -----: | ------: | ----: |
| `notification_attempts` |      9 |       1 |     3 |
| `notification_jobs`     |     23 |       0 |     7 |

## Tham chiếu logic và dữ liệu lịch sử

| Liên hệ                                      | Hình thức thực tế                                    | Lưu ý                                                                                      |
| -------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Booking / hold / ghế đặt → showtime          | `showtime_id` dạng text, không phải FK tới showtimes | Hỗ trợ ID lịch sử/demo. Không tự thêm FK chỉ để sơ đồ đẹp.                                 |
| Booking → thông tin phim/rạp/phòng/giờ chiếu | `showtime_snapshot` JSONB                            | Đọc vé lịch sử khi dữ liệu danh mục thay đổi; không xóa phim/suất đang có vé còn hiệu lực. |
| Booking → customer                           | `user_id` là tham chiếu logic, nullable cho guest    | Quyền sở hữu kiểm tra ở ứng dụng; guest dùng hash phiên/tra cứu.                           |
| Payment → booking Core                       | `booking_ref`                                        | Không join hoặc FK sang database Core từ Payment.                                          |
| Notification → booking/user Core             | `reference_type`, `reference_id`                     | Core gửi payload theo API; Notification không đọc DB Core.                                 |
| Core refund/outbox → Payment/Notification    | Mã giao dịch/refund, idempotency key                 | Worker và callback idempotent; không có FK xuyên service.                                  |

## Ràng buộc cần trình bày khi demo

- Unique/partial unique trên ghế đang giữ hoặc đặt, transaction/lock để chống bán trùng.
- Exclusion constraint chống hai suất còn hiệu lực chồng giờ trong cùng phòng; snapshot sức chứa khi mở bán.
- Idempotency của giao dịch/refund, event và email; lease/fencing cho worker.
- Tiền là số nguyên VND; thời điểm lưu timestamptz, hiển thị Asia/Ho_Chi_Minh.
- Các tên constraint và câu CREATE INDEX thực nằm trong snapshot; migration trong từng service là nguồn tái tạo schema.

## Ghi chú bỏ cổng Sandbox

Đã gỡ adapter/IPN/worker/UI và cấu hình cổng Sandbox. Các cột `gateway*` từ migration đã áp dụng được giữ cho khả năng nâng cấp database và lịch sử; không xóa migration đã chạy hay coi cột dự trữ là tính năng đang hoạt động. Giao dịch mới chỉ dùng simulator.
