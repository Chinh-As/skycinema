# Thiết kế CSDL — Thanh toán, thông báo và báo cáo

- Phụ trách: **Nguyễn Trung Chính**.
- Cập nhật: **07/12/2026**.
- Trạng thái: **Thiết kế đề xuất v1; đã triển khai email demo và 2 bảng Notification local, Payment đã có tạo/tra cứu nội bộ, tích hợp còn chờ; chưa review liên mô-đun**.
- Mục đang thực hiện: thiết kế bảng, quan hệ, trạng thái và ràng buộc. Không coi bảng mẫu `scaffold_metadata` là bảng nghiệp vụ.
- Payment và Notification có database riêng; báo cáo nằm trong Core, không tạo database báo cáo thứ tư.

## 1. Phạm vi và cách đọc

Thiết kế tối thiểu cho thanh toán giả lập và email có thể thử lại khi lỗi. Các bảng hoàn tiền/callback được thiết kế sẵn để tuần sau tích hợp, không có nghĩa phải hoàn thành toàn bộ worker ngay trong mục thiết kế.

| Database     | Bảng                     | Hiểu đơn giản                                          | Phạm vi triển khai                         |
| ------------ | ------------------------ | ------------------------------------------------------ | ------------------------------------------ |
| Payment      | `payment_transactions`   | Mỗi lần khách bắt đầu một giao dịch                    | API tạo/tra cứu cơ bản tuần 1              |
| Payment      | `payment_refunds`        | Yêu cầu hoàn toàn bộ tiền của một giao dịch thành công | Tích hợp hủy/thanh toán về muộn tiếp theo  |
| Payment      | `payment_webhook_events` | Hàng đợi kết quả Payment cần gửi về Core               | Callback bảo mật và retry tiếp theo        |
| Notification | `notification_jobs`      | Một yêu cầu gửi email                                  | Gửi email mẫu tuần 1, bổ sung retry sau    |
| Notification | `notification_attempts`  | Kết quả từng lần thử gửi của một yêu cầu               | Lưu kết quả gửi mẫu; hoàn thiện worker sau |

Không tạo lại bảng user, booking, ticket hoặc showtime trong hai dịch vụ này. ID Core là mã tham chiếu, không phải khóa ngoại xuyên database.

## 2. ERD

### Database Payment

```mermaid
erDiagram
    PAYMENT_TRANSACTIONS ||--o| PAYMENT_REFUNDS : "full refund"
    PAYMENT_TRANSACTIONS ||--o{ PAYMENT_WEBHOOK_EVENTS : "emits"
    PAYMENT_REFUNDS o|--o{ PAYMENT_WEBHOOK_EVENTS : "optional refund event"
    PAYMENT_TRANSACTIONS {
        uuid id PK
        varchar booking_ref
        varchar caller_service
        varchar idempotency_key
        char request_hash
        integer amount_vnd
        char currency
        varchar status
        timestamptz expires_at
        timestamptz completed_at
    }
    PAYMENT_REFUNDS {
        uuid id PK
        uuid payment_id FK,UK
        varchar idempotency_key
        char request_hash
        integer amount_vnd
        varchar reason
        varchar status
        timestamptz completed_at
    }
    PAYMENT_WEBHOOK_EVENTS {
        uuid id PK
        uuid payment_id FK
        uuid refund_id FK
        varchar event_type
        jsonb payload
        varchar delivery_status
        integer attempt_count
        timestamptz next_attempt_at
    }
```

### Database Notification

```mermaid
erDiagram
    NOTIFICATION_JOBS ||--o{ NOTIFICATION_ATTEMPTS : "has attempts"
    NOTIFICATION_JOBS {
        uuid id PK
        varchar caller_service
        varchar idempotency_key
        char request_hash
        varchar template_key
        varchar recipient_email
        varchar reference_id
        text template_data_encrypted
        varchar status
        integer attempt_count
        timestamptz next_attempt_at
    }
    NOTIFICATION_ATTEMPTS {
        uuid id PK
        uuid job_id FK
        integer attempt_no
        varchar status
        varchar smtp_message_id
        varchar error_code
        timestamptz started_at
        timestamptz finished_at
    }
```

Sơ đồ thể hiện các cột chính; bảng từ điển dưới đây là danh sách cột đầy đủ. Hai ERD tách biệt, không nối FK với Core. Chưa tạo file draw.io/PNG; Mermaid ở đây là bản gốc chỉnh sửa được.

## 3. Quy ước chung

- Tên bảng/cột tiếng Anh, dùng `snake_case`; `id` kiểu `uuid`, ứng dụng sinh bằng `crypto.randomUUID()` trước insert.
- Thời điểm dùng `timestamptz`, lưu thời điểm tuyệt đối và hiển thị `Asia/Ho_Chi_Minh` ở UI.
- Tiền lưu số nguyên VND bằng `integer`, từ 1 tới 2.147.483.647 mỗi giao dịch; không dùng float. Request vượt miền này bị validation từ chối. Nếu phạm vi sau cần lớn hơn, thống nhất chuyển `bigint` và quy ước JSON trước khi sửa.
- Trạng thái dùng `varchar` + CHECK allowlist, chưa cần PostgreSQL ENUM riêng.
- `created_at` NOT NULL DEFAULT `now()`; `updated_at` NOT NULL DEFAULT `now()` và được cập nhật rõ trong cùng transaction khi sửa. PostgreSQL không tự thay `updated_at` chỉ nhờ DEFAULT.
- Không hard-delete giao dịch/refund/sự kiện tài chính trong vận hành thường. FK nội bộ dùng ON DELETE RESTRICT; dọn email theo chính sách retention riêng.
- Mặc định giới hạn idempotency key 128 ký tự; scope theo dịch vụ gọi. Caller lấy từ danh tính server-to-server đã xác minh, không tin trường caller do client nhập.
- `request_hash` là SHA-256 dạng hex 64 ký tự của request nghiệp vụ đã chuẩn hóa. Không đưa timestamp/chữ ký/metadata retry vào hash. Cùng key/cùng nội dung trả kết quả cũ, cùng key/khác nội dung trả 409.
- Không lưu API key, JWT, HMAC signing key, mật khẩu SMTP trong bảng. Log và DTO không trả `request_hash`, nội dung email nhạy cảm hoặc lỗi SMTP thô.

## 4. Chi tiết bảng Payment

### 4.1. `payment_transactions`

| Cột               | Kiểu         | Null? | Mặc định / ràng buộc                     | Ý nghĩa                                                       |
| ----------------- | ------------ | ----- | ---------------------------------------- | ------------------------------------------------------------- |
| `id`              | uuid         | Không | PK, ứng dụng cấp                         | Mã giao dịch Payment                                          |
| `booking_ref`     | varchar(64)  | Không | Mã 6–64 ký tự                            | Mã bookings.booking_code do Core cấp, không phải UUID booking |
| `caller_service`  | varchar(32)  | Không | Giá trị đã xác minh, tuần đầu là `core`  | Phạm vi định danh lời gọi                                     |
| `idempotency_key` | varchar(128) | Không | UNIQUE cùng `caller_service`             | Chống tạo trùng khi Core retry                                |
| `request_hash`    | char(64)     | Không | 64 ký tự hex                             | Phát hiện tái dùng key với dữ liệu khác                       |
| `amount_vnd`      | integer      | Không | CHECK > 0                                | Số tiền Core tính và gửi qua API nội bộ                       |
| `currency`        | char(3)      | Không | DEFAULT `VND`, CHECK = `VND`             | Tiền tệ duy nhất trong phạm vi                                |
| `status`          | varchar(16)  | Không | DEFAULT `pending`, CHECK allowlist mục 7 | Trạng thái giao dịch                                          |
| `expires_at`      | timestamptz  | Không | CHECK > `created_at`                     | Hạn giao dịch không vượt hạn giữ ghế Core cấp                 |
| `completed_at`    | timestamptz  | Có    | NULL khi pending, bắt buộc khi kết thúc  | Thời điểm chốt kết quả                                        |
| `failure_code`    | varchar(64)  | Có    | Mã nội bộ allowlist                      | Ví dụ `SIMULATED_DECLINE`, không lưu lỗi nhạy cảm             |
| `created_at`      | timestamptz  | Không | now()                                    | Thời điểm tạo                                                 |
| `updated_at`      | timestamptz  | Không | now(), service cập nhật                  | Thời điểm sửa cuối                                            |

Ràng buộc/index:

- UNIQUE `(caller_service, idempotency_key)`.
- INDEX `(booking_ref, created_at DESC)` để tra các lần thử của cùng đơn.
- INDEX `(expires_at)` WHERE `status = 'pending'` phục vụ quét hết hạn.
- CHECK: pending có `completed_at IS NULL`; trạng thái kết thúc có `completed_at IS NOT NULL`.
- Chưa UNIQUE `booking_ref`: một đơn có thể thử lại sau giao dịch thất bại. Việc có cho nhiều giao dịch cùng pending hay không cần chốt với Core; v1 đề xuất một giao dịch còn hiệu lực mỗi đơn, thực thi sau khi thống nhất, không tự thêm unique làm hỏng retry.
- Không lưu số thẻ/CVV/tài khoản ngân hàng vì đây là thanh toán giả lập.

### 4.2. `payment_refunds`

| Cột                        | Kiểu         | Null? | Mặc định / ràng buộc                                               | Ý nghĩa                                       |
| -------------------------- | ------------ | ----- | ------------------------------------------------------------------ | --------------------------------------------- |
| `id`                       | uuid         | Không | PK, ứng dụng cấp                                                   | Mã hoàn tiền                                  |
| `payment_id`               | uuid         | Không | FK transactions.id, UNIQUE, RESTRICT                               | V1 một yêu cầu hoàn toàn bộ cho một giao dịch |
| `caller_service`           | varchar(32)  | Không | Danh tính xác minh                                                 | Caller Core                                   |
| `idempotency_key`          | varchar(128) | Không | UNIQUE cùng caller                                                 | Chống tạo yêu cầu trùng                       |
| `request_hash`             | char(64)     | Không | Hash request chuẩn hóa                                             | Key giống nhưng request khác bị 409           |
| `amount_vnd`               | integer      | Không | CHECK > 0                                                          | Phải bằng tổng tiền giao dịch ở v1            |
| `reason`                   | varchar(32)  | Không | CHECK `booking_cancelled`, `booking_expired`, `showtime_cancelled` | Lý do Core yêu cầu                            |
| `status`                   | varchar(16)  | Không | DEFAULT `pending`; pending/succeeded/failed                        | Trạng thái hoàn tiền giả lập                  |
| `failure_code`             | varchar(64)  | Có    | Mã nội bộ                                                          | Lỗi hoàn tiền nếu có                          |
| `completed_at`             | timestamptz  | Có    | NULL khi pending                                                   | Thời điểm chốt lần xử lý                      |
| `created_at`, `updated_at` | timestamptz  | Không | now(); cập nhật updated_at khi sửa                                 | Audit                                         |

- CHECK trạng thái và `completed_at` tương tự transactions; INDEX `(status, created_at)`.
- Trong transaction khóa giao dịch, xác minh `status = succeeded`, số tiền hoàn đúng tổng, chỉ một refund. CHECK một hàng không đủ xác minh tiền với bảng cha; không tuyên bố FK đã kiểm tra nghiệp vụ này.
- Retry sau lỗi cập nhật cùng refund theo quy tắc đã chốt, không tạo refund thứ hai. Nếu thực hiện lại failed → pending, xóa failure/completed_at của lần cũ có kiểm soát và ghi log request ID.
- Payment vẫn `succeeded` sau hoàn tiền; UI kết hợp trạng thái refund. Không cộng tiền hoàn thành doanh thu mới.

### 4.3. `payment_webhook_events`

| Cột                        | Kiểu        | Null? | Mặc định / ràng buộc                                         | Ý nghĩa                                                                  |
| -------------------------- | ----------- | ----- | ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `id`                       | uuid        | Không | PK, ứng dụng cấp                                             | Event ID giữ nguyên qua mọi lần retry                                    |
| `payment_id`               | uuid        | Không | FK transactions.id, RESTRICT                                 | Giao dịch nguồn                                                          |
| `refund_id`                | uuid        | Có    | FK refunds.id, RESTRICT                                      | Chỉ có cho event hoàn tiền                                               |
| `event_type`               | varchar(40) | Không | CHECK allowlist mục 7                                        | Loại sự kiện                                                             |
| `payload`                  | jsonb       | Không | CHECK là object                                              | Snapshot chỉ chứa ID tham chiếu, tiền, trạng thái và thời điểm cần thiết |
| `delivery_status`          | varchar(16) | Không | DEFAULT `pending`; pending/sending/retry_wait/delivered/dead | Trạng thái gửi về Core                                                   |
| `attempt_count`            | integer     | Không | DEFAULT 0, CHECK >= 0                                        | Số lần đã thử gửi                                                        |
| `next_attempt_at`          | timestamptz | Có    | now() khi tạo, có giá trị khi pending/retry_wait             | Lịch thử                                                                 |
| `locked_until`             | timestamptz | Có    | NULL                                                         | Lease cho worker đang gửi                                                |
| `last_attempt_at`          | timestamptz | Có    | NULL                                                         | Lần gửi gần nhất                                                         |
| `last_http_status`         | smallint    | Có    | CHECK 100–599 nếu có                                         | HTTP response gần nhất                                                   |
| `last_error_code`          | varchar(64) | Có    | Mã đã làm sạch                                               | Không lưu nguyên response/body lỗi                                       |
| `delivered_at`             | timestamptz | Có    | Bắt buộc khi delivered                                       | Thời điểm Core ACK                                                       |
| `created_at`, `updated_at` | timestamptz | Không | now(); cập nhật updated_at khi sửa                           | Audit                                                                    |

- UNIQUE `(payment_id, event_type)` phù hợp v1 mỗi giao dịch chỉ có một kết quả cuối và tối đa một full refund.
- CHECK `refund_id IS NOT NULL` chỉ khi `event_type = 'payment.refunded'`; các event khác NULL. Service xác minh refund thuộc đúng payment trong transaction.
- INDEX `(delivery_status, next_attempt_at)` cho hàng đợi; INDEX `(locked_until)` WHERE delivery_status = sending để phục hồi lease hết hạn.
- Callback URL lấy từ cấu hình allowlist, không nhận URL tùy ý từ request và không lưu URL tùy ý vào event.
- Chốt kết quả transaction/refund và insert event trong **cùng DB transaction**. Worker chỉ gửi sau commit; đây là outbox tối thiểu, chưa cần message broker.

## 5. Chi tiết bảng Notification

### 5.1. `notification_jobs`

| Cột                        | Kiểu         | Null? | Mặc định / ràng buộc                        | Ý nghĩa                                                                               |
| -------------------------- | ------------ | ----- | ------------------------------------------- | ------------------------------------------------------------------------------------- |
| `id`                       | uuid         | Không | PK, ứng dụng cấp                            | Mã yêu cầu gửi                                                                        |
| `caller_service`           | varchar(32)  | Không | Danh tính service đã xác minh               | Tuần đầu Core                                                                         |
| `idempotency_key`          | varchar(128) | Không | UNIQUE cùng caller                          | Chống enqueue trùng cùng yêu cầu                                                      |
| `request_hash`             | char(64)     | Không | Hash request chuẩn hóa                      | Khác payload/cùng key → 409                                                           |
| `template_key`             | varchar(40)  | Không | CHECK allowlist mục 7                       | Chọn template do server quản lý                                                       |
| `template_version`         | integer      | Không | DEFAULT 1, CHECK > 0                        | Phiên bản template                                                                    |
| `recipient_email`          | varchar(254) | Không | zod email và giới hạn chiều dài             | Người nhận, không log/đưa công khai                                                   |
| `reference_type`           | varchar(24)  | Không | CHECK user/booking/demo                     | Loại tham chiếu nguồn                                                                 |
| `reference_id`             | varchar(128) | Không | Chuỗi không rỗng                            | ID user/booking/mã demo, không phải FK xuyên DB                                       |
| `template_data_encrypted`  | text         | Có    | Envelope mã hóa, giới hạn kích thước ở API  | Dữ liệu cần render mail; không lưu token xác thực/QR truy cập nhạy cảm dạng plaintext |
| `payload_key_version`      | smallint     | Có    | Bắt buộc cùng encrypted payload             | Chỉ phiên bản khóa, khóa thật ở env/secret store                                      |
| `payload_expires_at`       | timestamptz  | Không | Deadline từ loại mail/request đã kiểm chứng | Không gửi link xác thực/token đã hết hạn                                              |
| `status`                   | varchar(16)  | Không | DEFAULT `pending`; allowlist mục 7          | Trạng thái gửi                                                                        |
| `attempt_count`            | integer      | Không | DEFAULT 0, CHECK >= 0                       | Số lần thực tế đã bắt đầu                                                             |
| `max_attempts`             | smallint     | Không | DEFAULT 3, CHECK 1–5                        | Giới hạn thử, do cấu hình/server kiểm soát                                            |
| `next_attempt_at`          | timestamptz  | Có    | now() ban đầu                               | Lịch gửi tiếp theo                                                                    |
| `locked_until`             | timestamptz  | Có    | NULL                                        | Lease worker                                                                          |
| `sent_at`                  | timestamptz  | Có    | Có khi sent                                 | SMTP đã chấp nhận, không khẳng định người dùng đã đọc                                 |
| `last_error_code`          | varchar(64)  | Có    | Mã nội bộ đã làm sạch                       | Trạng thái lỗi gần nhất                                                               |
| `created_at`, `updated_at` | timestamptz  | Không | now(); cập nhật updated_at khi sửa          | Audit                                                                                 |

- UNIQUE `(caller_service, idempotency_key)`; INDEX `(status, next_attempt_at)` và `(reference_type, reference_id, created_at DESC)`.
- INDEX `(locked_until)` WHERE status = sending; INDEX `(payload_expires_at)` cho dọn payload.
- CHECK payload và key version cùng NULL hoặc cùng khác NULL; NULL chỉ sau dọn/xóa dữ liệu gửi, không cho tạo job thiếu payload.
- Payload được mã hóa xác thực, ví dụ AES-256-GCM, gồm nonce/tag/ciphertext; mỗi lần mã hóa nonce mới, khóa cấu hình riêng môi trường. Đây là thiết kế cần triển khai, không phải chức năng đã có.
- API không nhận tùy ý HTML/template/attachment path/URL từ client. Chỉ nhận trường theo schema của template; escape nội dung trước render. Notification không phát hành vé hoặc tự tạo token tài khoản.

### 5.2. `notification_attempts`

| Cột               | Kiểu         | Null? | Mặc định / ràng buộc                                 | Ý nghĩa                                                         |
| ----------------- | ------------ | ----- | ---------------------------------------------------- | --------------------------------------------------------------- |
| `id`              | uuid         | Không | PK, ứng dụng cấp                                     | Mã lần thử                                                      |
| `job_id`          | uuid         | Không | FK jobs.id, RESTRICT                                 | Yêu cầu cha                                                     |
| `attempt_no`      | integer      | Không | CHECK > 0                                            | Lần thử 1, 2, 3…                                                |
| `status`          | varchar(16)  | Không | DEFAULT `sending`; sending/accepted/rejected/unknown | Kết quả của lần thử                                             |
| `smtp_message_id` | varchar(255) | Có    | NULL trước gửi                                       | Message-ID dùng để tra cứu, không phải cam kết SMTP chống trùng |
| `error_code`      | varchar(64)  | Có    | Mã nội bộ                                            | Không lưu body thư, credential, URL token hoặc lỗi SMTP thô     |
| `started_at`      | timestamptz  | Không | now()                                                | Bắt đầu                                                         |
| `finished_at`     | timestamptz  | Có    | Bắt buộc cho lần đã kết thúc                         | Kết thúc                                                        |

- UNIQUE `(job_id, attempt_no)`; INDEX `(job_id, started_at DESC)`.
- CHECK sending chưa có finished_at, kết quả khác bắt buộc finished_at và không trước started_at.
- Claim job, tăng attempt_count và tạo attempt phải atomic. `attempt_count` phải khớp số lần đã bắt đầu; không giảm về 0 khi retry.
- SMTP timeout sau khi gửi có thể không biết thư đã được nhận hay chưa: attempt = unknown. Việc gửi lại có thể tạo email trùng; không hứa “exactly once” chỉ vì có idempotency key.

## 6. Quan hệ, quyền sở hữu và báo cáo

- Payment transaction 1–0..1 full refund; transaction 1–n webhook event; refund có event riêng.
- Notification job 1–n attempt, có thể chưa có attempt khi mới enqueue.
- Core giữ booking, giá đã tính, ghế và vé. Payment không xác minh quyền user/giữ ghế bằng cách đọc database Core.
- Core gửi email recipient/template data đã cấp quyền; Notification chỉ render/gửi theo template và schema đã định nghĩa.
- Báo cáo chưa tạo bảng riêng: lấy booking/ticket/showtime/room và kết quả payment/refund đã được xác nhận trong Core. Chưa viết query khi schema của Thái/Việt chưa chốt.
- Trước làm báo cáo phải chốt: doanh thu ròng sau hoàn tiền hay doanh thu thu ban đầu, mốc thời gian dùng để nhóm, vé bán tính theo ghế/chỗ và ghế đôi tính 2, lấp đầy tính trên số chỗ bán hợp lệ của suất. Không tự chốt tên bảng hoặc định nghĩa của người khác.

## 7. Trạng thái và xử lý lặp/lỗi

### Thanh toán

```text
pending → succeeded | failed | expired
succeeded → tạo refund riêng, không đổi payment về pending/failed
```

- V1 không cho sửa giao dịch kết thúc bằng nút giả lập lần nữa. Kết quả lặp giống nhau trả trạng thái đã lưu; kết quả trái ngược trả 409.
- Kết quả giả lập thành công sau deadline Payment bị từ chối/hết hạn. Trường hợp Payment đã succeeded đúng hạn nhưng callback tới Core sau khi booking hết hạn: Core không phát vé, yêu cầu refund và giữ dấu vết cả giao dịch/refund.
- Nếu tương lai tích hợp cổng thật báo đã thu tiền muộn, phải ghi nhận thực tế/đối soát/hoàn tiền, không đơn giản bỏ qua như thao tác giả lập.
- Lần thử mới của cùng booking dùng payment ID/idempotency key mới chỉ khi Core cho phép và còn hạn. Không coi booking_ref là quyền truy cập.

### Hoàn tiền

```text
pending → succeeded | failed
failed → pending khi retry có kiểm soát trên cùng refund
```

V1 chỉ full refund; UNIQUE payment_id ngăn tạo yêu cầu hoàn khác. Event `payment.refunded` chỉ sinh một lần khi refund succeeded. Core không báo đã hoàn tiền trước khi có xác nhận.

### Webhook Payment → Core

```text
pending → sending → delivered
                 → retry_wait → sending
                 → dead
```

- Event type allowlist: `payment.succeeded`, `payment.failed`, `payment.expired`, `payment.cancelled`, `payment.refunded`.
- Claim bằng transaction/row lock và lease, không giữ transaction mở khi gọi HTTP. Phục hồi lease hết hạn nếu worker chết.
- Ví dụ retry tối đa 5 lần, delay 10s/30s/2 phút/5 phút giữa các lần; timeout mỗi request cấu hình ngắn. Chỉ retry lỗi tạm thời như network/408/429/5xx; lỗi auth/schema cần sửa, chuyển dead và cảnh báo.
- Payload snapshot không thay đổi; mỗi lần gửi serialize, ký HMAC trên đúng raw body và timestamp gửi hiện tại. Event ID giữ nguyên, timestamp/chữ ký thay theo lần gửi để không retry bằng timestamp đã quá 5 phút.
- Core phải có inbox/event ID UNIQUE để nhận trùng trả ACK mà không phát vé/hoàn tiền lần hai. Bảng inbox thuộc Thái, chưa được tạo trong phần này.
- Gửi HTTP thành công chỉ có nghĩa Core đã ACK theo hợp đồng; khi ACK mất, retry vẫn cùng event ID. Outbox không đảm bảo giao đúng thứ tự: Core phải dùng state transition hợp lệ; khi nhận refund trước payment phải xử lý/đối soát để không phát vé sau hoàn tiền.

### Email

```text
pending → sending → sent
                 → retry_wait → sending
                 → failed
pending/retry_wait → cancelled khi hết hạn hoặc chủ nghiệp vụ hủy yêu cầu
```

- Template allowlist v1: `demo`, `verify_email`, `reset_password`, `booking_ticket`, `booking_cancelled`.
- Retry lỗi tạm thời, không retry vô hạn địa chỉ bị từ chối vĩnh viễn. Tối đa 3 lần mặc định, các lần cách 30s rồi 2 phút; kiểm tra deadline trước mỗi lần và trước khi gửi.
- Token/email xác thực do Core cấp. Không gửi lại cùng link đã hết hạn; muốn phát hành link mới phải qua Core với idempotency key mới.
- `sent` = SMTP chấp nhận; không có cơ chế xác nhận đã vào inbox/đã đọc. Nếu crash/timeout ở thời điểm không chắc chắn, ghi unknown cho attempt và chính sách retry phải thừa nhận khả năng thư trùng.
- Khi gửi thành công hoặc quá hạn không cần retry, dọn encrypted payload sớm (đề xuất trong 24h); payload hết hạn được dọn bất kể trạng thái. Metadata demo giữ 30 ngày rồi xóa/ẩn danh email nếu không còn cần. Đây là đề xuất retention để nhóm review, không phải luật định.

## 8. Những điểm tự làm và cần phối hợp

### Có thể tự triển khai sau khi duyệt bản v1

- Migration cho 5 bảng, CHECK/UNIQUE/FK/index nội bộ và rollback không xóa bảng mô-đun khác.
- API Payment create/get với booking_ref mẫu; Notification gửi email `demo` tới Mailpit; test idempotency/status theo thiết kế.
- Worker, mã hóa payload và retry cần được viết/kiểm thử trước khi tuyên bố hỗ trợ gửi lại hoặc gửi token thật.

### Cần Thái xác nhận trước tích hợp

1. Đã nhận hợp đồng bookingRef = bookings.booking_code, string 6–64 từ tài liệu Thái. Còn chờ xác nhận luồng frontend tra cứu/thao tác payment.
2. Core có cho nhiều payment pending trên cùng booking không; khi nào được retry thanh toán.
3. Request create: bookingRef, amountVnd, currency, expiresAt và idempotency key; source tiền/hạn phải là Core đã xác minh.
4. Event envelope/raw-body/HMAC, event inbox, ACK duplicate/out-of-order và cơ chế tra cứu lại từ Core.
5. API hoàn tiền, xử lý booking hết hạn/hủy sau payment thành công, mốc thời gian xác nhận và chống race.
6. Payload vé, email và mã QR mà Core cung cấp; quyền tra cứu không được dựa đơn thuần vào ID.

### Cần Nhật xác nhận

- Cấu trúc recipient/template data, token/link xác thực đã cấp, deadline và yêu cầu gửi lại.
- Service identity/API key/service token, scope riêng cho create payment/refund/send email; không dùng JWT customer để giả caller Core.

Chưa có xác nhận của thành viên khác. Các mục cần phối hợp vẫn mở; không tự sửa bảng của Thái/Nhật.

## 9. Migration, seed và kịch bản kiểm chứng tiếp theo

### Cập nhật thực hiện local 07/12/2026

- Notification đã có [migration 2 bảng](../../services/notification/migrations/202612070001_notification_jobs.cjs), [seed không gửi thư](../../services/notification/seeds/002_notification_demo.cjs) và API/template email demo.
- [Hướng dẫn chạy/test Notification](../../services/notification/README.md). Phạm vi hiện tại chỉ local Mailpit, một lần gửi, không retry tự động; worker/retention/khôi phục lease và email nghiệp vụ còn chờ làm/chốt hợp đồng.
- Payment nay đã có [migration 3 bảng](../../services/payment/migrations/202612070001_payment_transactions.cjs), [seed](../../services/payment/seeds/002_payment_demo.cjs), API tạo/tra cứu nội bộ và test riêng. [Hướng dẫn Payment và điểm cần xác nhận](../../services/payment/README.md). Chưa triển khai xử lý kết quả/callback/refund/frontend thật.

- Payment và Notification đã có migration/seed cho đủ 5 bảng, kiểm thử trên database test riêng. Các API hiện chỉ gồm tạo/tra cứu giao dịch nội bộ và gửi/tra cứu email demo; chưa hoàn thành toàn bộ nghiệp vụ.
- Bước kế tiếp mới tạo migration tại `services/payment/migrations/` và `services/notification/migrations/`; dữ liệu mẫu ở seeds tương ứng, không tạo bảng trực tiếp qua GUI rồi bỏ migration.
- Seed dùng UUID/mã demo ổn định, không dùng email/credential cá nhân; không gửi email hay callback ra ngoài khi seed.
- Test database riêng: cùng idempotency key/cùng request chỉ có một hàng; key đổi request bị 409; amount <= 0/status lạ/FK sai bị từ chối.
- Test race kết quả payment, full refund trùng/sai tiền, event insert atomic với status; retry sau ACK mất không phát sinh event ID mới.
- Test job trùng, attempt_no trùng, claim đồng thời, worker chết/lease hết hạn, SMTP reject/timeout, token payload hết hạn và xóa payload.
- API/Swagger cần làm ở mục kế tiếp; thiết kế này không thay thế schema zod, phân quyền, HMAC hay test thực thi.

## 10. Checklist tuần 1 — 02–08/12/2026

- [x] Có ERD Payment/Notification và danh sách bảng.
- [x] Có cột/kiểu/null/default, khóa, quan hệ, ràng buộc và index đề xuất.
- [x] Có trạng thái, idempotency, timeout/retry và điểm cần phối hợp.
- [ ] Đã được Thái/Nhật xác nhận các phụ thuộc.
- [ ] Đã review và chốt v1 để tích hợp.
- [x] Đã viết/chạy migration và seed 2 bảng Notification trên CSDL kiểm thử riêng; đã có 3 bảng Payment và test migration riêng.
- [ ] Đã làm API tạo/tra cứu giao dịch, gửi mail mẫu và test.

Chỉ đánh dấu phần thiết kế đã viết; chưa đánh dấu review, triển khai, gửi mail hoặc test khi chưa thực hiện.

## 11. Đối chiếu api.md của Thái ngày 07/12/2026

- bookingRef là mã đơn 6–64 ký tự; API dùng expiresAtIso, description, idempotencyKey trong body, checkoutUrl có query tx. Migration thêm description varchar(200).
- Trạng thái giao dịch đang thực hiện: pending/succeeded/failed/expired theo schema Thái. cancelled trong bản thiết kế v1 chưa áp dụng; event cancelled/expired chỉ được dự trữ.
- Refund reason dự trữ thêm amount_mismatch để phản ánh ACK Thái; chưa có endpoint refund.
- Khi ghép PR cần thống nhất một bản schema trong contracts; chưa chỉnh sửa/merge nhánh Thái.
- Cần xác nhận quyền browser cho checkout, API refund và service-token theo đề trước tích hợp thật.

## 12. Cập nhật callback local 07/12/2026

- Thêm [migration callback delivery](../../services/payment/migrations/202612070002_callback_delivery.cjs): raw_body bất biến khớp payload JSON, lease_token, max_attempts, ACK/refund flag/request ID và bảng payment_webhook_attempts.
- Sơ đồ Payment ban đầu chưa thể hiện bảng lịch sử mới: mỗi payment_webhook_event có 0..n payment_webhook_attempts, UNIQUE(event_id,attempt_no), FK ON DELETE RESTRICT. Các cột mới theo migration, không chỉnh sửa migration đã chạy.
- Sender/worker HMAC, retry hữu hạn, phục hồi lease và fencing đã được viết; [hướng dẫn chạy demo](../../services/payment/CALLBACK_DEMO.md).
- Callback chỉ succeeded/failed theo Thái. refundRequired được lưu, không tự tạo refund hay thay đổi Core. Chưa có email vé/Core thật/frontend hoặc Ed25519 service token hoàn chỉnh.

## Cập nhật bàn giao tuần 1 — 08/12/2026

- Hợp đồng mới trong proxy.md đã chốt Core BFF, X-Service-Secret, checkoutUrl dùng bookingRef và schema Payment tập trung. Những câu hỏi cũ về lựa chọn checkout token/header không còn là điểm chờ tuần 1.
- Giao diện mẫu đã có ở features/payments, chưa gọi API thật. Callback được kiểm thử với Core giả lập; refund, email vé và dữ liệu báo cáo thật vẫn thuộc tích hợp tiếp theo.
- Các enum refund/event và quy trình refund ở phần thiết kế là đề xuất cho giai đoạn sau, chưa phải API được bật. Khi triển khai dùng migration bổ sung, không sửa migration đã chạy.
- Xem [bàn giao tuần 1](../week-1-chinh.md) để biết vị trí mã nguồn, lệnh test/demo và phạm vi còn lại.
