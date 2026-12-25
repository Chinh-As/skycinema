# core

Core API dùng Express và TypeScript. Liveness: `/api/v1/health`; database readiness: `/api/v1/ready`; Swagger: `/docs`.

## Các mô-đun trong `src/modules/`

- [auth](src/modules/auth/README.md): đăng ký, xác thực email, đăng nhập, refresh cookie xoay vòng, quên/đặt lại mật khẩu, hồ sơ, quản trị người dùng, Google OAuth 2.0 + PKCE và middleware phân quyền (`requireAuth`, `optionalAuth`, `requireRole`, `requireCinemaScope`).
- [movies](src/modules/movies/README.md): danh sách/tìm kiếm/gợi ý phim công khai, thể loại và CRUD quản trị.
- [cinemas](src/modules/cinemas/README.md): cụm rạp, phòng, sơ đồ ghế, suất chiếu, bảng giá và combo.
- [bookings](src/modules/bookings/README.md): giữ ghế, đồng bộ ghế WebSocket/SSE, reaper tự hết hạn, combo, tạo đơn tính giá tại server, tra cứu, Core→Payment proxy, callback HMAC, hủy/hoàn tiền, check-in và danh sách khán giả.
- `notifications`: outbox worker đẩy email giao dịch/vé QR từ Core sang Notification service.
- [reports](src/modules/reports/README.md): thống kê doanh thu/vé bán/lấp đầy (`GET /api/v1/reports/summary`) và xuất CSV (`GET /api/v1/reports/export.csv`) cho Admin/Manager.

Copy `.env.example` thành `.env` khi chạy local. Chạy từ gốc: `npm run dev -w @skycinema/core`. Migration/seed: `npm run db:migrate -w @skycinema/core`, `npm run db:seed -w @skycinema/core` (hoặc `npm run db:reset-demo -w @skycinema/core` để khôi phục 4 tài khoản demo).

Thêm router tại `src/modules`, gắn trong `src/app.ts`, đăng ký schema/path trong `src/openapi.ts` và bổ sung test. Bảng `scaffold_metadata` chỉ là mẫu hạ tầng. Mọi endpoint nghiệp vụ phải được chủ mô-đun bổ sung xác thực/phân quyền trước khi công khai.
