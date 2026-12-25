# auth (Frontend)

- **Phụ trách:** Nguyễn Lê Đức Nhật (MSSV: `24120403`)
- **Đã tích hợp Core API (Milestone 2–4):**
  - `/login` (`pages/login-page.tsx`) — gọi `POST /api/v1/auth/login` và hỗ trợ Google OAuth 2.0, lưu phiên in-memory vào `AuthContext` (`auth-context.tsx`), điều hướng về `returnTo` an toàn.
  - `/register` (`pages/register-page.tsx`) — gọi `POST /api/v1/auth/register`, kiểm tra độ dài mật khẩu ≤ 72 byte UTF-8, điều hướng sang `/verify-email`.
  - `/verify-email` (`pages/verify-email-page.tsx`) — tự động xác thực khi có `?token=...`, hỗ trợ gửi lại email xác thực với bộ đếm 60 giây.
  - `/forgot-password` (`pages/forgot-password-page.tsx`), `/reset-password` (`pages/reset-password-page.tsx`) và `/profile` (`pages/profile-page.tsx`) — quên/đặt lại mật khẩu, hồ sơ cá nhân, đổi mật khẩu và liên kết/hủy liên kết Google OAuth.
  - `auth-context.tsx` & `require-role.tsx` — tự làm mới Access Token qua Refresh Cookie (`POST /api/v1/auth/refresh`), bảo vệ route `/admin/*` theo vai trò (`RequireRole`) và gọi `POST /api/v1/auth/logout` khi đăng xuất.
  - Quản trị người dùng `/admin/users` được nối tại `apps/web/src/features/admin-users/pages/admin-users-page.tsx`.
