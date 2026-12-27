# Mô-đun Auth & Users (`@skycinema/core`)

- **Phụ trách:** Nguyễn Lê Đức Nhật (MSSV: `24120403`)
- **Trạng thái:** Đã hoàn thiện toàn bộ API **Milestone 2–4** (Đăng ký + Xác thực email qua Notification/Mailpit, Đăng nhập + Refresh Token rotation cookie + `Origin` check 403, Quên/Đặt lại mật khẩu, Hồ sơ cá nhân + Đổi mật khẩu, Quản lý người dùng Admin/Manager, **Google OAuth 2.0 + PKCE + liên kết/hủy liên kết**, Middleware RBAC và OpenAPI/Swagger `/docs`).

---

## 1. Hợp đồng API (`/api/v1`)

Mọi request/response đều dùng JSON theo chuẩn `packages/contracts` (`{ data, ... }` khi thành công, `{ error: { code, message, details? }, requestId }` khi lỗi).

| Nhóm         | Method & Path                                      | Quyền truy cập          | Mô tả ngắn                                                                                                                                                                            | Trạng thái        |
| ------------ | -------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Auth         | `POST /api/v1/auth/register`                       | Public (Rate limited)   | Đăng ký tài khoản `customer` (`pending_verification`), gửi email xác thực                                                                                                             | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/verify-email`                   | Public                  | Kích hoạt tài khoản bằng token xác thực email                                                                                                                                         | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/resend-verification`            | Public (Rate limited)   | Gửi lại email xác thực (vô hiệu hóa token cũ)                                                                                                                                         | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/login`                          | Public (Rate limited)   | Kiểm tra email/mật khẩu, cấp JWT Access Token và cookie Refresh Token                                                                                                                 | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/refresh`                        | Refresh Cookie + Origin | Xoay vòng Refresh Token (rotation + reuse detection), kiểm tra `Origin`/`Referer` (`403`), cấp Access Token mới                                                                       | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/logout`                         | Refresh Cookie + Origin | Kiểm tra `Origin`/`Referer` (`403`), thu hồi Refresh Token hiện tại và xóa cookie                                                                                                     | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/forgot-password`                | Public (Rate limited)   | Gửi email đặt lại mật khẩu (phản hồi chung tránh lộ tài khoản tồn tại)                                                                                                                | **Đã triển khai** |
| Auth         | `POST /api/v1/auth/reset-password`                 | Public                  | Đặt lại mật khẩu mới bằng token, thu hồi toàn bộ phiên cũ                                                                                                                             | **Đã triển khai** |
| Auth         | `GET /api/v1/auth/me`                              | Bearer JWT              | Trả thông tin tài khoản hiện tại từ JWT                                                                                                                                               | **Đã triển khai** |
| Profile      | `GET /api/v1/users/me`                             | Bearer JWT              | Xem hồ sơ người dùng hiện tại                                                                                                                                                         | **Đã triển khai** |
| Profile      | `PATCH /api/v1/users/me`                           | Bearer JWT              | Cập nhật thông tin hồ sơ (`fullName`, `phone`)                                                                                                                                        | **Đã triển khai** |
| Profile      | `POST /api/v1/users/me/change-password`            | Bearer JWT              | Đổi mật khẩu (xác minh mật khẩu cũ, thu hồi các phiên refresh hiện tại)                                                                                                               | **Đã triển khai** |
| Admin Users  | `GET /api/v1/admin/users`                          | `admin`, `manager`      | Danh sách người dùng (tìm kiếm, lọc `role`/`status`/`cinemaId`, phân trang)                                                                                                           | **Đã triển khai** |
| Admin Users  | `POST /api/v1/admin/users`                         | `admin`, `manager`      | Tạo tài khoản nội bộ và gán cụm rạp (Manager chỉ tạo `staff` thuộc rạp mình)                                                                                                          | **Đã triển khai** |
| Admin Users  | `PATCH /api/v1/admin/users/:id`                    | `admin`, `manager`      | Cập nhật thông tin, vai trò, cụm rạp (chặn Manager tự/nâng quyền)                                                                                                                     | **Đã triển khai** |
| Admin Users  | `PATCH /api/v1/admin/users/:id/status`             | `admin`, `manager`      | Khóa/mở khóa tài khoản (`active` / `locked`); thu hồi phiên ngay khi khóa                                                                                                             | **Đã triển khai** |
| Google OAuth | `GET /api/v1/auth/providers`                       | Public                  | Trả trạng thái cấu hình các nhà cung cấp OAuth (`google`)                                                                                                                             | **Đã triển khai** |
| Google OAuth | `GET /api/v1/auth/google`                          | Public                  | Khởi tạo luồng đăng nhập Google OAuth 2.0 (PKCE `S256` + cookie `state` ký HMAC `SameSite=Lax`)                                                                                       | **Đã triển khai** |
| Google OAuth | `POST /api/v1/auth/google/link-url`                | Bearer JWT              | Sinh URL liên kết Google cho tài khoản đang đăng nhập                                                                                                                                 | **Đã triển khai** |
| Google OAuth | `GET /api/v1/auth/google/callback`                 | OAuth State Cookie      | Xác minh `state` + Google ID Token (`jose` JWKS), không tự liên kết theo email trùng; chỉ đăng nhập/liên kết chủ động hoặc tạo user mới và phát hành Refresh Cookie `SameSite=Strict` | **Đã triển khai** |
| Google OAuth | `GET /api/v1/users/me/oauth-accounts`              | Bearer JWT              | Xem danh sách tài khoản OAuth đã liên kết và cờ `hasPassword`/`googleEnabled`                                                                                                         | **Đã triển khai** |
| Google OAuth | `DELETE /api/v1/users/me/oauth-accounts/:provider` | Bearer JWT              | Hủy liên kết tài khoản Google (chặn `400` nếu user chưa thiết lập mật khẩu)                                                                                                           | **Đã triển khai** |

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

- **Biến môi trường (`services/core/src/config.ts`):**
  - `JWT_ACCESS_SECRET`: tối thiểu 32 ký tự (**bắt buộc** khi `NODE_ENV=production`).
  - `JWT_ACCESS_TTL_SECONDS`: mặc định `900` (15 phút).
  - `REFRESH_TOKEN_TTL_SECONDS`: mặc định `604800` (7 ngày).
  - `EMAIL_VERIFY_TTL_SECONDS`: mặc định `86400` (24 giờ).
  - `PASSWORD_RESET_TTL_SECONDS`: mặc định `1800` (30 phút).
  - `APP_BASE_URL`: URL frontend để sinh liên kết `/verify-email` và `/reset-password`.
  - `NOTIFICATION_API_URL`, `NOTIFICATION_SERVICE_TOKEN`: cấu hình gửi email nội bộ qua `POST /api/v1/internal/auth-emails` của Notification service; phân biệt lỗi gửi chắc chắn chưa gửi (`502 EMAIL_DELIVERY_FAILED` / `503` — tự dọn user chưa kích hoạt khi đăng ký) với lỗi timeout/không xác định (`502 EMAIL_DELIVERY_UNCERTAIN` — giữ lại user và token để link nếu đã đến hộp thư vẫn xác thực được và cho phép gửi lại).
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`: cấu hình Google OAuth 2.0 (tùy chọn; nếu bỏ trống, nút Google ở UI tự vô hiệu hóa và API trả `503 OAUTH_NOT_CONFIGURED`). Lưu ý `GOOGLE_REDIRECT_URI` (và Authorized redirect URI trên Google Cloud Console) **phải cùng origin với `APP_BASE_URL`** theo đường dẫn `${APP_BASE_URL}/api/v1/auth/google/callback` (đi qua proxy frontend như Vercel/Nginx/Vite để cookie `sky_oauth_state` và `sky_refresh_token` nằm cùng domain; nếu bỏ trống hoặc lệch origin, Core tự chuẩn hóa về `${APP_BASE_URL}/api/v1/auth/google/callback`).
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
| `manager`  | `manager@skycinema.demo`  | `SkyCinema@2026` | `00000000-0000-4000-8000-000000000401` |
| `staff`    | `staff@skycinema.demo`    | `SkyCinema@2026` | `00000000-0000-4000-8000-000000000401` |
| `customer` | `customer@skycinema.demo` | `SkyCinema@2026` | Không áp dụng                          |
