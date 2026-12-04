# Mô-đun Auth & Users (`@skycinema/core`)

- **Phụ trách:** Nguyễn Lê Đức Nhật (MSSV: `24120403`)
- **Trạng thái:** Tuần 1 đã chốt đặc tả hợp đồng API, chính sách bảo mật, schema `zod 4` (`packages/contracts/src/auth.ts`) và migration/seed CSDL. API endpoints và middleware phân quyền sẽ được triển khai ở **Milestone 2 (Tuần 2)**.

---

## 1. Hợp đồng API dự kiến (`/api/v1`)

Mọi request/response đều dùng JSON theo chuẩn `packages/contracts` (`{ data, ... }` khi thành công, `{ error: { code, message, details? }, requestId }` khi lỗi).

| Nhóm         | Method & Path                           | Quyền truy cập        | Mô tả ngắn                                                                   | Giai đoạn |
| ------------ | --------------------------------------- | --------------------- | ---------------------------------------------------------------------------- | --------- |
| Auth         | `POST /api/v1/auth/register`            | Public                | Đăng ký tài khoản `customer`, tạo token xác thực email và gửi mail           | Tuần 2    |
| Auth         | `POST /api/v1/auth/verify-email`        | Public                | Kích hoạt tài khoản bằng token xác thực email                                | Tuần 2    |
| Auth         | `POST /api/v1/auth/resend-verification` | Public (Rate limited) | Gửi lại email xác thực (vô hiệu hóa token cũ)                                | Tuần 2    |
| Auth         | `POST /api/v1/auth/login`               | Public (Rate limited) | Đăng nhập, trả Access Token (JWT) và đặt cookie Refresh Token                | Tuần 2    |
| Auth         | `POST /api/v1/auth/refresh`             | Refresh Cookie        | Xoay vòng Refresh Token (rotation) và cấp Access Token mới                   | Tuần 2    |
| Auth         | `POST /api/v1/auth/logout`              | Refresh Cookie / Auth | Thu hồi Refresh Token hiện tại và xóa cookie                                 | Tuần 2    |
| Auth         | `POST /api/v1/auth/forgot-password`     | Public (Rate limited) | Gửi email đặt lại mật khẩu (phản hồi chung tránh lộ tài khoản tồn tại)       | Tuần 2    |
| Auth         | `POST /api/v1/auth/reset-password`      | Public                | Đặt lại mật khẩu mới bằng token, thu hồi toàn bộ phiên cũ                    | Tuần 2    |
| Profile      | `GET /api/v1/users/me`                  | Authenticated         | Lấy thông tin người dùng hiện tại, vai trò và danh sách `cinemaIds` được gán | Tuần 2    |
| Profile      | `PATCH /api/v1/users/me`                | Authenticated         | Cập nhật thông tin hồ sơ cơ bản (`fullName`, `phone`)                        | Tuần 2    |
| Profile      | `POST /api/v1/users/me/change-password` | Authenticated         | Đổi mật khẩu (xác minh mật khẩu cũ trước khi lưu)                            | Tuần 2    |
| Admin Users  | `GET /api/v1/admin/users`               | `admin`, `manager`    | Danh sách người dùng (tìm kiếm, lọc `role`/`status`/`cinemaId`, phân trang)  | Tuần 2    |
| Admin Users  | `POST /api/v1/admin/users`              | `admin`, `manager`    | Tạo tài khoản nội bộ (`staff`, `manager`, ...) và gán cụm rạp                | Tuần 2    |
| Admin Users  | `PATCH /api/v1/admin/users/:id`         | `admin`, `manager`    | Cập nhật thông tin, vai trò và cụm rạp gán                                   | Tuần 2    |
| Admin Users  | `PATCH /api/v1/admin/users/:id/status`  | `admin`, `manager`    | Khóa hoặc mở khóa tài khoản (`active` / `locked`); thu hồi phiên khi khóa    | Tuần 2    |
| Google OAuth | `GET /api/v1/auth/google`               | Public                | Khởi tạo luồng đăng nhập Google OAuth                                        | Tuần 4    |
| Google OAuth | `GET /api/v1/auth/google/callback`      | Public                | Xử lý callback Google, tạo/liên kết user và phát hành JWT + Refresh Cookie   | Tuần 4    |

---

## 2. Chính sách bảo mật, Token TTL & Mã lỗi chuẩn

### 2.1. Token & Cookie

- **Access Token (JWT):** ký bằng `jose` (`HS256`), **TTL = 15 phút**, chứa `sub` (`userId`), `role`, `cinemaIds` (nếu có). Không lưu DB.
- **Refresh Token:** chuỗi ngẫu nhiên 32 bytes (256-bit), **TTL = 7 ngày**, lưu DB dạng `SHA-256` hex; gửi client qua cookie:
  - `HttpOnly: true`
  - `Secure: true` khi `NODE_ENV === 'production'`
  - `SameSite: 'strict'`
  - `Path: '/api/v1/auth'`
- **Email Verification Token:** **TTL = 24 giờ**, dùng 1 lần, lưu `SHA-256` trong `user_action_tokens`.
- **Password Reset Token:** **TTL = 30 phút**, dùng 1 lần, lưu `SHA-256` trong `user_action_tokens`; sử dụng xong phải thu hồi toàn bộ `refresh_tokens` đang hoạt động của user.
- **Rate Limit (dự kiến với `express-rate-limit`):**
  - `/login`: tối đa 10 lần / 15 phút theo IP + email.
  - `/register`, `/forgot-password`, `/resend-verification`: tối đa 5 lần / 15 phút theo IP.

### 2.2. Mã lỗi nghiệp vụ chuẩn (`error.code`)

| HTTP | `error.code`               | Ý nghĩa                                                              |
| ---- | -------------------------- | -------------------------------------------------------------------- |
| 400  | `VALIDATION_ERROR`         | Dữ liệu đầu vào không khớp schema Zod                                |
| 400  | `INVALID_OR_EXPIRED_TOKEN` | Token xác thực email / đặt lại mật khẩu không hợp lệ hoặc đã hết hạn |
| 401  | `INVALID_CREDENTIALS`      | Sai email hoặc mật khẩu                                              |
| 401  | `UNAUTHORIZED`             | Thiếu hoặc Access/Refresh token không hợp lệ                         |
| 403  | `EMAIL_NOT_VERIFIED`       | Tài khoản chưa xác thực email                                        |
| 403  | `ACCOUNT_LOCKED`           | Tài khoản đã bị quản trị viên khóa                                   |
| 403  | `FORBIDDEN`                | Không đủ vai trò hoặc ngoài phạm vi cụm rạp được phân công           |
| 404  | `USER_NOT_FOUND`           | Không tìm thấy người dùng                                            |
| 409  | `EMAIL_ALREADY_EXISTS`     | Email đã được đăng ký trước đó                                       |
| 429  | `RATE_LIMITED`             | Vượt quá giới hạn tần suất yêu cầu                                   |

---

## 3. Ma trận phân quyền RBAC (5 vai trò)

| Vai trò    | Đăng nhập | Phạm vi chính                                                                                            |
| ---------- | --------- | -------------------------------------------------------------------------------------------------------- |
| `guest`    | Không     | Xem phim/suất, giữ ghế, đặt vé vãng lai, thanh toán và tra cứu `/lookup` (không có bản ghi `users`)      |
| `customer` | Có        | Đặt vé tự điền hồ sơ, xem lịch sử `/bookings`, hủy vé theo chính sách, quản lý `/profile`                |
| `staff`    | Có        | Truy cập `/admin` phần danh sách khán giả và **check-in vé** thuộc `cinemaIds` được gán                  |
| `manager`  | Có        | Vận hành rạp/suất/báo cáo và quản lý `staff` **trong phạm vi `cinemaIds` được gán**; không tự nâng quyền |
| `admin`    | Có        | Toàn quyền quản trị hệ thống, phim, cụm rạp, báo cáo và quản lý tất cả người dùng/vai trò                |

---

## 4. Tài khoản demo phục vụ phát triển (Seed `002_auth_demo.cjs`)

> **Lưu ý:** Chỉ sử dụng cho môi trường local/demo, không dùng mật khẩu thật của cá nhân.

| Vai trò    | Email                     | Mật khẩu demo    | Cụm rạp gán (UUID mẫu)                 |
| ---------- | ------------------------- | ---------------- | -------------------------------------- |
| `admin`    | `admin@skycinema.demo`    | `SkyCinema@2026` | Toàn hệ thống                          |
| `manager`  | `manager@skycinema.demo`  | `SkyCinema@2026` | `00000000-0000-4000-8000-000000000101` |
| `staff`    | `staff@skycinema.demo`    | `SkyCinema@2026` | `00000000-0000-4000-8000-000000000101` |
| `customer` | `customer@skycinema.demo` | `SkyCinema@2026` | Không áp dụng                          |
