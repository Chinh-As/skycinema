# Thiết kế CSDL — Tài khoản và phân quyền

- Phụ trách: **Nguyễn Lê Đức Nhật** (MSSV: `24120403`).
- Database: **Core** (`sky_core`, PostgreSQL 17).
- Trạng thái: **Đã hoàn thiện bản đề xuất — chờ review của leader và thành viên liên quan**.
- Sơ đồ ERD: viết bằng Mermaid `erDiagram` trực tiếp tại Mục 2 bên dưới (nếu cần xuất ảnh riêng khi tổng hợp ERD nhóm sẽ bổ sung `auth.drawio` và `auth.png` tại thư mục này).

---

## 1. Phạm vi cần thiết kế

- **Phần bắt buộc (Tuần 1 — đã có migration/seed):**
  - Bảng chuẩn hóa vai trò hệ thống (`roles`) gồm 4 vai trò có tài khoản: `customer`, `staff`, `manager`, `admin` (vai trò `guest` hoạt động không cần tài khoản trong `users`).
  - Bảng tài khoản người dùng (`users`).
  - Bảng gán nhân sự `staff` / `manager` vào cụm rạp (`user_cinema_assignments`).
  - Bảng phiên đăng nhập dài hạn (`refresh_tokens`) hỗ trợ xoay vòng token (rotation) và thu hồi phiên.
  - Bảng token hành động một lần (`user_action_tokens`) cho luồng xác thực email và đặt lại mật khẩu.
- **Phần mở rộng (Tuần 4 — chưa tạo migration ở Tuần 1):**
  - Bảng liên kết đăng nhập bên thứ ba (`user_oauth_accounts`) phục vụ **Google Login**. Sau khi xác thực Google thành công, hệ thống vẫn phát hành cặp JWT + Refresh Token nội bộ như luồng đăng nhập chuẩn.
- **Nguyên tắc bảo mật dữ liệu:**
  - Mật khẩu băm bằng `bcrypt` (cost 10–12), không lưu mật khẩu thô; `password_hash` cho phép `NULL` ở mức DB để sẵn sàng cho tài khoản tạo qua Google ở Tuần 4 (tài khoản nội bộ bắt buộc có `password_hash` ở tầng nghiệp vụ).
  - Mọi Refresh Token, Email Verification Token và Password Reset Token chỉ lưu bản băm `SHA-256` (64 ký tự hex), có `expires_at` và cơ chế thu hồi (`revoked_at` / `used_at`).

---

## 2. ERD mô-đun

```mermaid
erDiagram
    roles ||--o{ users : "gán vai trò"
    users ||--o{ user_cinema_assignments : "được phân công"
    users ||--o{ user_cinema_assignments : "người phân công (assigned_by)"
    users ||--o{ refresh_tokens : "sở hữu phiên"
    refresh_tokens ||--o| refresh_tokens : "thay thế bởi (rotation)"
    users ||--o{ user_action_tokens : "sở hữu token"
    users ||--o{ user_oauth_accounts : "liên kết Google (Tuần 4)"

    roles {
        varchar code PK
        varchar name
        text description
        timestamptz created_at
    }

    users {
        uuid id PK
        varchar email
        varchar password_hash
        varchar full_name
        varchar phone
        varchar role FK
        varchar status
        timestamptz email_verified_at
        timestamptz locked_at
        varchar locked_reason
        timestamptz last_login_at
        timestamptz created_at
        timestamptz updated_at
    }

    user_cinema_assignments {
        uuid id PK
        uuid user_id FK
        uuid cinema_id
        uuid assigned_by FK
        timestamptz assigned_at
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        uuid family_id
        char token_hash UK
        uuid replaced_by_token_id FK
        timestamptz expires_at
        timestamptz revoked_at
        varchar revoked_reason
        varchar user_agent
        varchar ip_address
        timestamptz created_at
    }

    user_action_tokens {
        uuid id PK
        uuid user_id FK
        varchar purpose
        char token_hash UK
        timestamptz expires_at
        timestamptz used_at
        timestamptz revoked_at
        timestamptz created_at
    }

    user_oauth_accounts {
        uuid id PK
        uuid user_id FK
        varchar provider
        varchar provider_user_id
        varchar provider_email
        timestamptz linked_at
    }
```

> **Liên kết liên mô-đun trong cùng Core DB (sẽ gắn FK khi các mô-đun kia chốt bảng):**
>
> - `user_cinema_assignments.cinema_id` → `cinemas.id` (mô-đun Cụm rạp của **Phan Văn Việt**).
> - `bookings.user_id` (nullable cho Guest) → `users.id` (mô-đun Đặt chỗ của **Nguyễn Anh Thái**).

---

## 3. Danh sách bảng

| Database | Tên bảng tiếng Anh        | Mục đích                                                                  | Giai đoạn         | Người sở hữu       |
| -------- | ------------------------- | ------------------------------------------------------------------------- | ----------------- | ------------------ |
| Core     | `roles`                   | Danh mục 4 vai trò có tài khoản (`customer`, `staff`, `manager`, `admin`) | Bắt buộc (Tuần 1) | Nguyễn Lê Đức Nhật |
| Core     | `users`                   | Lưu thông tin tài khoản, mật khẩu băm, vai trò và trạng thái hoạt động    | Bắt buộc (Tuần 1) | Nguyễn Lê Đức Nhật |
| Core     | `user_cinema_assignments` | Gán nhân sự `staff`/`manager` vào cụm rạp được phép quản lý/check-in      | Bắt buộc (Tuần 1) | Nguyễn Lê Đức Nhật |
| Core     | `refresh_tokens`          | Lưu bản băm Refresh Token, chuỗi `family_id`, thời hạn và lịch sử thu hồi | Bắt buộc (Tuần 1) | Nguyễn Lê Đức Nhật |
| Core     | `user_action_tokens`      | Lưu bản băm token một lần cho xác thực email và đặt lại mật khẩu          | Bắt buộc (Tuần 1) | Nguyễn Lê Đức Nhật |
| Core     | `user_oauth_accounts`     | Lưu liên kết tài khoản Google (`sub`, email Google) phục vụ Google Login  | Mở rộng (Tuần 4)  | Nguyễn Lê Đức Nhật |

---

## 4. Chi tiết từng bảng

### 4.1. Bảng `roles`

| Cột           | Kiểu PostgreSQL | Nullable | Mặc định | PK/FK/Unique/Check | Ý nghĩa                                             |
| ------------- | --------------- | -------- | -------- | ------------------ | --------------------------------------------------- |
| `code`        | `varchar(20)`   | Không    | —        | `PK`               | Mã vai trò: `customer`, `staff`, `manager`, `admin` |
| `name`        | `varchar(50)`   | Không    | —        | —                  | Tên hiển thị tiếng Việt của vai trò                 |
| `description` | `text`          | Không    | —        | —                  | Mô tả phạm vi quyền hạn                             |
| `created_at`  | `timestamptz`   | Không    | `NOW()`  | —                  | Thời điểm khởi tạo bản ghi                          |

### 4.2. Bảng `users`

| Cột                 | Kiểu PostgreSQL | Nullable | Mặc định                 | PK/FK/Unique/Check                                               | Ý nghĩa                                                                       |
| ------------------- | --------------- | -------- | ------------------------ | ---------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `id`                | `uuid`          | Không    | `gen_random_uuid()`      | `PK`                                                             | Định danh duy nhất của người dùng                                             |
| `email`             | `varchar(255)`  | Không    | —                        | `Unique index (LOWER(email))`                                    | Email đăng nhập (chuẩn hóa chữ thường, duy nhất không phân biệt hoa/thường)   |
| `password_hash`     | `varchar(255)`  | Có       | `NULL`                   | —                                                                | Mật khẩu đã băm `bcrypt`; `NULL` chỉ dùng cho tài khoản thuần Google (Tuần 4) |
| `full_name`         | `varchar(120)`  | Không    | —                        | —                                                                | Họ tên hiển thị của người dùng                                                |
| `phone`             | `varchar(20)`   | Có       | `NULL`                   | —                                                                | Số điện thoại liên hệ (tùy chọn trong hồ sơ)                                  |
| `role`              | `varchar(20)`   | Không    | `'customer'`             | `FK -> roles(code) ON UPDATE RESTRICT ON DELETE RESTRICT`        | Vai trò hiện tại của tài khoản                                                |
| `status`            | `varchar(30)`   | Không    | `'pending_verification'` | `CHECK (status IN ('pending_verification', 'active', 'locked'))` | Trạng thái tài khoản: chờ xác thực email / đang hoạt động / bị khóa           |
| `email_verified_at` | `timestamptz`   | Có       | `NULL`                   | —                                                                | Thời điểm xác thực email thành công                                           |
| `locked_at`         | `timestamptz`   | Có       | `NULL`                   | —                                                                | Thời điểm tài khoản bị khóa bởi quản trị viên                                 |
| `locked_reason`     | `varchar(255)`  | Có       | `NULL`                   | —                                                                | Lý do khóa tài khoản                                                          |
| `last_login_at`     | `timestamptz`   | Có       | `NULL`                   | —                                                                | Lần đăng nhập thành công gần nhất                                             |
| `created_at`        | `timestamptz`   | Không    | `NOW()`                  | —                                                                | Thời điểm tạo tài khoản                                                       |
| `updated_at`        | `timestamptz`   | Không    | `NOW()`                  | —                                                                | Thời điểm cập nhật gần nhất                                                   |

### 4.3. Bảng `user_cinema_assignments`

| Cột           | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                              | Ý nghĩa                                       |
| ------------- | --------------- | -------- | ------------------- | ------------------------------------------------------------------------------- | --------------------------------------------- |
| `id`          | `uuid`          | Không    | `gen_random_uuid()` | `PK`                                                                            | Định danh bản ghi phân công                   |
| `user_id`     | `uuid`          | Không    | —                   | `FK -> users(id) ON DELETE CASCADE`, `UNIQUE(user_id, cinema_id)`               | Nhân sự (`staff` hoặc `manager`) được gán rạp |
| `cinema_id`   | `uuid`          | Không    | —                   | `UNIQUE(user_id, cinema_id)` _(FK -> `cinemas(id)` bổ sung sau khi Việt merge)_ | Mã cụm rạp được phép vận hành/quản lý         |
| `assigned_by` | `uuid`          | Có       | `NULL`              | `FK -> users(id) ON DELETE SET NULL`                                            | Quản trị viên thực hiện phân công             |
| `assigned_at` | `timestamptz`   | Không    | `NOW()`             | —                                                                               | Thời điểm gán nhân sự vào cụm rạp             |

### 4.4. Bảng `refresh_tokens`

| Cột                    | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                            | Ý nghĩa                                                                           |
| ---------------------- | --------------- | -------- | ------------------- | --------------------------------------------- | --------------------------------------------------------------------------------- |
| `id`                   | `uuid`          | Không    | `gen_random_uuid()` | `PK`                                          | Định danh phiên refresh token                                                     |
| `user_id`              | `uuid`          | Không    | —                   | `FK -> users(id) ON DELETE CASCADE`           | Chủ sở hữu phiên đăng nhập                                                        |
| `family_id`            | `uuid`          | Không    | —                   | —                                             | Nhóm chuỗi token cùng phiên đăng nhập (dùng thu hồi cả chuỗi khi phát hiện lộ)    |
| `token_hash`           | `char(64)`      | Không    | —                   | `UNIQUE`                                      | Mã băm `SHA-256` (hex) của refresh token gửi trong cookie                         |
| `replaced_by_token_id` | `uuid`          | Có       | `NULL`              | `FK -> refresh_tokens(id) ON DELETE SET NULL` | Trỏ tới token mới thay thế khi thực hiện rotation                                 |
| `expires_at`           | `timestamptz`   | Không    | —                   | —                                             | Thời điểm hết hạn của refresh token (mặc định +7 ngày)                            |
| `revoked_at`           | `timestamptz`   | Có       | `NULL`              | —                                             | Thời điểm token bị thu hồi (`NULL` nếu đang còn hiệu lực)                         |
| `revoked_reason`       | `varchar(50)`   | Có       | `NULL`              | —                                             | Lý do thu hồi (`rotated`, `logout`, `password_reset`, `locked`, `reuse_detected`) |
| `user_agent`           | `varchar(255)`  | Có       | `NULL`              | —                                             | Thông tin trình duyệt/thiết bị khi tạo phiên                                      |
| `ip_address`           | `varchar(45)`   | Có       | `NULL`              | —                                             | Địa chỉ IPv4/IPv6 khởi tạo phiên                                                  |
| `created_at`           | `timestamptz`   | Không    | `NOW()`             | —                                             | Thời điểm phát hành refresh token                                                 |

### 4.5. Bảng `user_action_tokens`

| Cột          | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                            | Ý nghĩa                                                                      |
| ------------ | --------------- | -------- | ------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `id`         | `uuid`          | Không    | `gen_random_uuid()` | `PK`                                                          | Định danh token hành động                                                    |
| `user_id`    | `uuid`          | Không    | —                   | `FK -> users(id) ON DELETE CASCADE`                           | Người dùng sở hữu token                                                      |
| `purpose`    | `varchar(30)`   | Không    | —                   | `CHECK (purpose IN ('email_verification', 'password_reset'))` | Mục đích token: xác thực email hoặc đặt lại mật khẩu                         |
| `token_hash` | `char(64)`      | Không    | —                   | `UNIQUE`                                                      | Mã băm `SHA-256` (hex) của token gửi qua email                               |
| `expires_at` | `timestamptz`   | Không    | —                   | —                                                             | Thời hạn sử dụng (xác thực email: 24 giờ; đặt lại mật khẩu: 30 phút)         |
| `used_at`    | `timestamptz`   | Có       | `NULL`              | —                                                             | Thời điểm token đã được sử dụng thành công                                   |
| `revoked_at` | `timestamptz`   | Có       | `NULL`              | —                                                             | Thời điểm token bị vô hiệu hóa (ví dụ khi người dùng yêu cầu gửi lại mã mới) |
| `created_at` | `timestamptz`   | Không    | `NOW()`             | —                                                             | Thời điểm tạo token                                                          |

### 4.6. Bảng `user_oauth_accounts` _(Mở rộng — triển khai Tuần 4, chưa migrate ở Tuần 1)_

| Cột                | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                                     | Ý nghĩa                                        |
| ------------------ | --------------- | -------- | ------------------- | ---------------------------------------------------------------------- | ---------------------------------------------- |
| `id`               | `uuid`          | Không    | `gen_random_uuid()` | `PK`                                                                   | Định danh bản ghi liên kết OAuth               |
| `user_id`          | `uuid`          | Không    | —                   | `FK -> users(id) ON DELETE CASCADE`, `UNIQUE(user_id, provider)`       | Tài khoản SkyCinema được liên kết              |
| `provider`         | `varchar(30)`   | Không    | —                   | `CHECK (provider IN ('google'))`, `UNIQUE(provider, provider_user_id)` | Nhà cung cấp danh tính (hiện hỗ trợ `google`)  |
| `provider_user_id` | `varchar(255)`  | Không    | —                   | `UNIQUE(provider, provider_user_id)`                                   | Mã định danh bất biến `sub` từ Google ID Token |
| `provider_email`   | `varchar(255)`  | Không    | —                   | —                                                                      | Email tại thời điểm liên kết Google            |
| `linked_at`        | `timestamptz`   | Không    | `NOW()`             | —                                                                      | Thời điểm liên kết tài khoản Google            |

---

## 5. Quan hệ, chỉ mục và quy tắc

### 5.1. Quan hệ & Hành vi xóa/cập nhật

- `users.role -> roles.code`: `ON UPDATE RESTRICT ON DELETE RESTRICT` để tránh xóa nhầm vai trò đang có người dùng.
- `user_cinema_assignments.user_id -> users.id`: `ON DELETE CASCADE`; `assigned_by -> users.id`: `ON DELETE SET NULL`.
- `user_cinema_assignments.cinema_id -> cinemas.id`: trong migration Tuần 1 tạm để `uuid NOT NULL` chưa gắn FK vật lý vì bảng `cinemas` chưa được tạo; sau khi Phan Văn Việt hợp nhất migration `cinemas`, sẽ bổ sung migration `ALTER TABLE user_cinema_assignments ADD CONSTRAINT fk_uca_cinema FOREIGN KEY (cinema_id) REFERENCES cinemas(id) ON DELETE RESTRICT`.
- `refresh_tokens.user_id -> users.id` và `user_action_tokens.user_id -> users.id`: `ON DELETE CASCADE`.
- `refresh_tokens.replaced_by_token_id -> refresh_tokens.id`: `ON DELETE SET NULL`.
- Không tạo FK xuyên database sang `Payment` hay `Notification`; mọi liên kết gửi email xác thực/đặt lại mật khẩu qua **Notification API**.

### 5.2. Chỉ mục (Indexes)

| Tên index                                    | Bảng                      | Biểu thức / Cột                                                   | Mục đích tối ưu                                                        |
| -------------------------------------------- | ------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `uq_users_email_lower`                       | `users`                   | `UNIQUE (LOWER(email))`                                           | Tra cứu đăng nhập/đăng ký không phân biệt hoa thường                   |
| `idx_users_role_status`                      | `users`                   | `(role, status)`                                                  | Lọc danh sách người dùng tại `/admin/users`                            |
| `idx_user_cinema_assignments_cinema_id`      | `user_cinema_assignments` | `(cinema_id)`                                                     | Lọc nhân sự `staff`/`manager` theo cụm rạp                             |
| `idx_refresh_tokens_user_active`             | `refresh_tokens`          | `(user_id, expires_at) WHERE revoked_at IS NULL`                  | Thu hồi/kiểm tra các phiên còn hiệu lực của user                       |
| `idx_refresh_tokens_family_id`               | `refresh_tokens`          | `(family_id)`                                                     | Thu hồi toàn bộ chuỗi phiên khi phát hiện tái sử dụng token            |
| `idx_user_action_tokens_user_purpose_active` | `user_action_tokens`      | `(user_id, purpose) WHERE used_at IS NULL AND revoked_at IS NULL` | Vô hiệu token cũ khi người dùng gửi lại yêu cầu xác thực/quên mật khẩu |

_(Lưu ý: các cột `token_hash` trong `refresh_tokens` và `user_action_tokens`, cặp `(user_id, cinema_id)` trong `user_cinema_assignments` đã có unique index tự động từ ràng buộc `UNIQUE`.)_

### 5.3. Quy tắc nghiệp vụ & Bảo mật

- **Thời hạn & cơ chế mật khẩu / token:**
  - Mật khẩu kiểm tra tối thiểu 8 ký tự và **tối đa 72 byte UTF-8** (đúng giới hạn đầu vào của `bcrypt`, tránh cắt âm thầm với ký tự Unicode đa byte).
  - Access Token (JWT ký `HS256` bằng `jose`): **15 phút**, truyền qua header `Authorization: Bearer <token>`, không lưu trong DB.
  - Refresh Token: **7 ngày**, lưu trong cookie `HttpOnly; Secure (production); SameSite=Strict; Path=/api/v1/auth`, DB chỉ lưu `SHA-256(token)`.
  - Email Verification Token: **24 giờ**; Password Reset Token: **30 phút**. Mỗi lần cấp mới sẽ đặt `revoked_at = NOW()` cho các token cùng `purpose` chưa dùng trước đó.
- **Xoay vòng & thu hồi phiên:**
  - Mỗi lần gọi `/api/v1/auth/refresh`, token cũ bị đánh dấu `revoked_at = NOW()`, `revoked_reason = 'rotated'` và trỏ `replaced_by_token_id` sang token mới cùng `family_id`.
  - Nếu nhận được token đã có `revoked_at IS NOT NULL`, hệ thống đánh dấu `reuse_detected` và thu hồi toàn bộ token cùng `family_id`.
  - Khi người dùng đổi/đặt lại mật khẩu hoặc bị admin khóa tài khoản (`status = 'locked'`), thu hồi toàn bộ `refresh_tokens` đang hoạt động của user đó.
- **Quy tắc phân quyền:**
  - Chỉ `staff` và `manager` bắt buộc gắn ít nhất một cụm rạp trong `user_cinema_assignments` khi vận hành rạp/check-in.
  - `manager` chỉ xem/quản lý `staff` trong cụm rạp được gán; **không được tự nâng quyền** hay tạo/sửa `admin`/`manager` khác.

---

## 6. Phụ thuộc và câu hỏi cần review

1. **Với Phan Văn Việt (`cinemas`):**
   - Xác nhận khóa chính `cinemas.id` dùng kiểu `uuid` và chính sách xóa rạp (`ON DELETE RESTRICT`, ưu tiên ngừng hoạt động mềm thay vì xóa cứng rạp đã gán nhân sự).
   - Sau khi Việt merge migration `cinemas`, mình sẽ bổ sung migration gắn FK `user_cinema_assignments.cinema_id -> cinemas(id)`.
2. **Với Nguyễn Anh Thái (`bookings`):**
   - Xác nhận cột `bookings.user_id` sẽ là `uuid NULL` tham chiếu `users(id)` (`ON DELETE SET NULL` hoặc `RESTRICT` cho user đã có đơn), để `Guest` đặt vé không cần bản ghi trong `users`, còn `Customer` đã đăng nhập được tự động gắn `user_id`.
3. **Với Nguyễn Trung Chính (`Notification API` & Leader):**
   - Thống nhất payload API nội bộ gọi sang `Notification` để gửi email xác thực tài khoản (link `/verify-email?token=...`) và email đặt lại mật khẩu (link `/reset-password?token=...`).
   - Leader review sơ đồ ERD và danh sách bảng trên để tổng hợp vào `skycinema-erd`.

---

## 7. Migration và seed

- **Migration Tuần 1 (đã tạo):** [202612040001_auth_schema.cjs](../../services/core/migrations/202612040001_auth_schema.cjs) — tạo 5 bảng bắt buộc (`roles`, `users`, `user_cinema_assignments`, `refresh_tokens`, `user_action_tokens`) kèm các ràng buộc và index ở Mục 5.
- **Seed Tuần 1 (đã tạo, không ghi đè):** [002_auth_demo.cjs](../../services/core/seeds/002_auth_demo.cjs) — chỉ thêm các vai trò/tài khoản demo (`admin@skycinema.demo`, `manager@skycinema.demo`, `staff@skycinema.demo`, `customer@skycinema.demo`) khi chưa tồn tại để không làm mất mật khẩu/vai trò/trạng thái khóa khi backend tự chạy seed lúc khởi động.
- **Script reset demo tách riêng:** [reset-auth-demo.cjs](../../services/core/scripts/reset-auth-demo.cjs) (`npm run db:reset-demo -w @skycinema/core`) dùng khi cần khôi phục chủ động 4 tài khoản demo về trạng thái ban đầu.
- **Phần để lại tuần sau:**
  - Migration bổ sung FK `user_cinema_assignments.cinema_id -> cinemas(id)` thực hiện sau khi mô-đun `cinemas` có migration bảng `cinemas`.
  - Migration tạo bảng `user_oauth_accounts` thực hiện ở **Tuần 4** cùng tính năng mở rộng Google Login.

---

## 8. Checklist bàn giao tuần 1 — 02–08/12/2026

- [x] Có ERD mô-đun và danh sách bảng.
- [x] Có cột, kiểu, khóa, quan hệ, ràng buộc và index.
- [ ] Các phụ thuộc đã trao đổi với thành viên liên quan _(đã ghi rõ câu hỏi tại Mục 6 — chờ xác nhận từ Việt, Thái, Chính)_.
- [ ] Leader đã review, ghi rõ điểm còn mở.
- [x] Có migration/seed phần được giao triển khai tuần này; phần tuần sau được ghi rõ.
