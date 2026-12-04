# auth (Frontend)

- **Phụ trách:** Nguyễn Lê Đức Nhật (MSSV: `24120403`)
- **Tuần 1 (đã có mẫu UI):**
  - `/login` (`pages/login-page.tsx`) — form đăng nhập với validation Zod, hiện/ẩn mật khẩu, đọc `returnTo` an toàn và trạng thái nút Google Login (sắp ra mắt).
  - `/register` (`pages/register-page.tsx`) — form đăng ký thành viên với kiểm tra độ mạnh mật khẩu và xác nhận mật khẩu.
  - Component dùng chung nội bộ: `components/auth-card.tsx`, `components/password-field.tsx`.
- **Tuần 2–4 (triển khai tiếp):**
  - Kết nối Core API thật, Auth Context / TanStack Query hooks và tự động refresh token.
  - Bổ sung `/verify-email`, `/forgot-password`, `/reset-password`, `/profile` và `/admin/users`.
