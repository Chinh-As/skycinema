# auth (Frontend)

- **Phụ trách:** Nguyễn Lê Đức Nhật (MSSV: `24120403`)
- **Đã tích hợp Core API (Milestone 2):**
  - `/login` (`pages/login-page.tsx`) — gọi `POST /api/v1/auth/login`, lưu phiên in-memory vào `AuthContext` (`auth-context.tsx`), điều hướng về `returnTo` an toàn.
  - `/register` (`pages/register-page.tsx`) — gọi `POST /api/v1/auth/register`, kiểm tra độ dài mật khẩu ≤ 72 byte UTF-8, điều hướng sang `/verify-email`.
  - `/verify-email` (`pages/verify-email-page.tsx`) — tự động xác thực khi có `?token=...`, hỗ trợ gửi lại email xác thực với bộ đếm 60 giây.
  - `auth-context.tsx` — tự làm mới Access Token qua Refresh Cookie (`POST /api/v1/auth/refresh`) khi tải ứng dụng hoặc khi gặp `401`, chống gọi trùng ở React StrictMode và gọi `POST /api/v1/auth/logout` khi đăng xuất.
- **Triển khai tiếp theo (Milestone 3):**
  - Hoàn thiện UI `/forgot-password`, `/reset-password`, `/profile` và trang quản trị `/admin/users`.
  - Route guards cho `/profile`, `/admin/*` và chạy xuyên luồng Guest / Customer / Staff cùng nhóm.
