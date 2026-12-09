# Mô-đun Auth & Users (`@skycinema/core`)

- **Phụ trách:** Nguyễn Lê Đức Nhật (MSSV: `24120403`)
- **Trạng thái:** Đã triển khai API đăng ký, đăng nhập (JWT), lấy hồ sơ hiện tại (`/me`), bộ middleware phân quyền dùng chung và Swagger OpenAPI (`/docs`). Các luồng tiếp theo (xác thực email, refresh token cookie, quên/đặt lại mật khẩu, quản lý người dùng admin, Google OAuth) triển khai ở các đợt kế tiếp.

---

## 1. Hợp đồng API (`/api/v1`)

Mọi request/response đều dùng JSON theo chuẩn `packages/contracts` (`{ data, ... }` khi thành công, `{ error: { code, message, details? }, requestId }` khi lỗi).

| Nhóm         | Method & Path                           | Quyền truy cập        | Mô tả ngắn                                                                  | Trạng thái        |
| ------------ | --------------------------------------- | --------------------- | --------------------------------------------------------------------------- | ----------------- |
| Auth         | `POST /api/v1/auth/register`            | Public (Rate limited) | Đăng ký tài khoản `customer`, validate UTF-8 ≤ 72 byte và băm `bcrypt`      | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/login`               | Public (Rate limited) | Kiểm tra email/mật khẩu, trạng thái tài khoản và cấp JWT access token       | **Đã triển khai** |
| Auth         | `GET /api/v1/auth/me`                   | Bearer JWT            | Trả thông tin tài khoản hiện tại từ JWT                                     | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/verify-email`        | Public                | Kích hoạt tài khoản bằng token xác thực email                               | Sắp triển khai    |
| Auth         | `POST /api/v1/auth/resend-verification` | Public (Rate limited) | Gửi lại email xác thực (vô hiệu hóa token cũ)                               | Sắp triển khai    |
| Auth         | `POST /api/v1/auth/refresh`             | Refresh Cookie        | Xoay vòng Refresh Token (rotation) và cấp Access Token mới                  | Sắp triển khai    |
| Auth         | `POST /api/v1/auth/logout`              | Refresh Cookie / Auth | Thu hồi Refresh Token hiện tại và xóa cookie                                | Sắp triển khai    |
| Auth         | `POST /api/v1/auth/forgot-password`     | Public (Rate limited) | Gửi email đặt lại mật khẩu (phản hồi chung tránh lộ tài khoản tồn tại)      | Sắp triển khai    |
| Auth         | `POST /api/v1/auth/reset-password`      | Public                | Đặt lại mật khẩu mới bằng token, thu hồi toàn bộ phiên cũ                   | Sắp triển khai    |
| Profile      | `PATCH /api/v1/users/me`                | Bearer JWT            | Cập nhật thông tin hồ sơ cơ bản (`fullName`, `phone`)                       | Sắp triển khai    |
| Profile      | `POST /api/v1/users/me/change-password` | Bearer JWT            | Đổi mật khẩu (xác minh mật khẩu cũ trước khi lưu)                           | Sắp triển khai    |
| Admin Users  | `GET /api/v1/admin/users`               | `admin`, `manager`    | Danh sách người dùng (tìm kiếm, lọc `role`/`status`/`cinemaId`, phân trang) | Sắp triển khai    |
| Admin Users  | `POST /api/v1/admin/users`              | `admin`, `manager`    | Tạo tài khoản nội bộ (`staff`, `manager`, ...) và gán cụm rạp               | Sắp triển khai    |
| Admin Users  | `PATCH /api/v1/admin/users/:id`         | `admin`, `manager`    | Cập nhật thông tin, vai trò và cụm rạp gán                                  | Sắp triển khai    |
| Admin Users  | `PATCH /api/v1/admin/users/:id/status`  | `admin`, `manager`    | Khóa hoặc mở khóa tài khoản (`active` / `locked`); thu hồi phiên khi khóa   | Sắp triển khai    |
| Google OAuth | `GET /api/v1/auth/google`               | Public                | Khởi tạo luồng đăng nhập Google OAuth                                       | Tuần 4 (Mở rộng)  |
| Google OAuth | `GET /api/v1/auth/google/callback`      | Public                | Xử lý callback Google, tạo/liên kết user và phát hành JWT + Refresh Cookie  | Tuần 4 (Mở rộng)  |

---

## 2. Hướng dẫn sử dụng Middleware phân quyền cho các mô-đun khác

Các mô-đun trong `services/core/src/modules/*` import trực tiếp từ `'../auth'`:

```ts
import {
  requireAuth,
  optionalAuth,
  requireRole,
  requireCinemaScope,
} from '../auth';

// Route cho cả Guest lẫn Customer (Guest không có req.auth, Customer có req.auth)
router.post('/bookings', optionalAuth, handler);

// Route chỉ cho Admin hoặc Manager
router.post('/movies', requireAuth, requireRole('admin', 'manager'), handler);

// Route kiểm tra phạm vi cụm rạp (Admin đi qua mọi rạp; Staff/Manager phải đúng cinemaIds)
router.post(
  '/cinemas/:cinemaId/check-in',
  requireAuth,
  requireRole('admin', 'manager', 'staff'),
  requireCinemaScope((req) =>
    typeof req.params.cinemaId === 'string' ? req.params.cinemaId : undefined,
  ),
  handler,
);
```

---

## 3. Biến môi trường, Chính sách mật khẩu & Seed/Reset Demo

- **Biến môi trường JWT (`services/core/src/config.ts`):**
  - `JWT_ACCESS_SECRET`: tối thiểu 32 ký tự (**bắt buộc** khi `NODE_ENV=production`).
  - `JWT_ACCESS_TTL_SECONDS`: mặc định `900` (15 phút).
- **Giới hạn mật khẩu (`bcrypt` 72 byte):** schema Zod kiểm tra độ dài UTF-8 tối đa **72 byte** (`getUtf8ByteLength`), tránh hiện tượng cắt byte âm thầm với mật khẩu Unicode.
- **Seed không ghi đè & lệnh reset tách riêng:**
  - `npm run db:seed -w @skycinema/core` (`seeds/002_auth_demo.cjs`) **chỉ tạo các tài khoản demo chưa tồn tại**, không ghi đè mật khẩu, vai trò hay trạng thái khóa đã chỉnh sửa.
  - Khi cần khôi phục nguyên trạng 4 tài khoản demo về mật khẩu `SkyCinema@2026`, chạy tường minh:
    ```cmd
    npm run db:reset-demo -w @skycinema/core
    ```

| Vai trò    | Email                     | Mật khẩu demo    | Cụm rạp gán (UUID mẫu)                 |
| ---------- | ------------------------- | ---------------- | -------------------------------------- |
| `admin`    | `admin@skycinema.demo`    | `SkyCinema@2026` | Toàn hệ thống                          |
| `manager`  | `manager@skycinema.demo`  | `SkyCinema@2026` | `00000000-0000-4000-8000-000000000101` |
| `staff`    | `staff@skycinema.demo`    | `SkyCinema@2026` | `00000000-0000-4000-8000-000000000101` |
| `customer` | `customer@skycinema.demo` | `SkyCinema@2026` | Không áp dụng                          |
