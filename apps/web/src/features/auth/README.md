# auth (Frontend)

- **Phụ trách:** Nguyễn Lê Đức Nhật (MSSV: `24120403`)
- **Đã tích hợp Core API:**
  - `/login` (`pages/login-page.tsx`) — gọi `POST /api/v1/auth/login`, lưu phiên vào `AuthContext` (`auth-context.tsx`), điều hướng về `returnTo` an toàn, hiển thị lỗi server và trạng thái Google Login (sắp ra mắt).
  - `/register` (`pages/register-page.tsx`) — gọi `POST /api/v1/auth/register`, kiểm tra độ dài mật khẩu ≤ 72 byte UTF-8, chuyển hướng `/login` kèm thông báo khi tạo tài khoản thành công.
  - Component & tầng gọi API: `api.ts`, `auth-context.tsx`, `components/auth-card.tsx`, `components/password-field.tsx`.
- **Triển khai tiếp theo:**
  - Kết nối `/verify-email`, `/forgot-password`, `/reset-password`, `/profile` và `/admin/users`.
  - Tích hợp Refresh Token cookie và tự làm mới Access Token khi gặp `401`.
