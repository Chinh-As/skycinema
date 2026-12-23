# bookings

Mô-đun **Đặt chỗ & Vé** do Nguyễn Anh Thái phụ trách, đã đồng bộ theo hệ thống thiết kế SkyCinema (`day` / `dawn` / `dusk`, `data-motion`, `Be Vietnam Pro` & `Fraunces Variable`, `SkyBand`, `AdminPageHeader` và thư viện `components/ui/*`).

## 8 Màn hình đã đồng bộ

### Khách hàng (`CustomerLayout`)

- `/showtimes/:showtimeId/seats` (`pages/seat-selection-page.tsx`): Chọn & giữ ghế nối Core API thật (`GET /api/v1/showtimes/:showtimeId/seats`, `POST /api/v1/showtimes/:showtimeId/holds`, `DELETE /api/v1/holds/:holdId`), hỗ trợ ghế `unavailable` (bảo trì/tạm khóa), đồng hồ đếm ngược máy chủ, trình chuyển suất chiếu thật (`GET /api/v1/showtimes`) kèm `Dialog` xác nhận giải phóng ghế đang giữ, và bàn giao `LiveHoldCheckoutHandoff` sang checkout.
- `/checkout/:bookingId` (`pages/checkout-page.tsx`): Combo bắp nước & thông tin nhận vé QR; nạp combo từ Core API (`GET /api/v1/combos`, `GET /api/v1/bookings/combos`), đọc `LiveHoldCheckoutHandoff` (qua `location.state` hoặc `sessionStorage`) hoặc `GET /api/v1/holds/:holdId`, tạo đơn và khởi tạo thanh toán qua Core (`POST /api/v1/bookings`, `POST /api/v1/bookings/:bookingId/payments`). Mở trực tiếp không có phiên giữ thật sẽ hiển thị chế độ `Dữ liệu mẫu`.
- `/lookup` (`pages/ticket-lookup-page.tsx`): Tra cứu vé cho khách vãng lai & thành viên nối Core API (`POST /api/v1/bookings/lookup`, `GET /api/v1/bookings/:bookingId`) cho cả 4 trạng thái đơn (`pending_payment`, `confirmed`, `cancelled`, `expired`), che PII một phần, chỉ hiển thị mã vé/QR khi `confirmed` và URL sạch.
- `/bookings` (`pages/booking-history-page.tsx`): Vé của tôi với `Tabs` (`Sắp tới` / `Lịch sử`), `Pagination` và hỗ trợ `useDemoState` (`?_state=loading|empty|error`).
- `/bookings/:bookingId` (`pages/booking-detail-page.tsx`): Đọc chuẩn tham số `:bookingId`, hiển thị `BoardingPassTicket`, mã QR token hóa (không hardcode hex / không chứa bí mật) và `Dialog` hủy đơn trước giờ chiếu tối thiểu 60 phút.

### Quản trị (`AdminLayout`)

- `/admin/bookings` (`pages/admin-bookings-page.tsx`): Quản lý đơn đặt chỗ, bộ lọc từ khóa/trạng thái/cụm rạp, thẻ di động (`< md`) + `Table` (`>= md`), lịch sử trạng thái và liên kết trực tiếp sang danh sách khán giả theo suất.
- `/admin/check-in` (`pages/admin-checkin-page.tsx`): Quầy soát vé chuyên biệt, camera QR mặc định tắt, kiểm tra vé hai bước trước khi xác nhận check-in một lần và liên kết sang `AdminAudiencePage`.
- `/admin/showtimes/:showtimeId/audience` (`pages/admin-audience-page.tsx`): Màn hình tách riêng cho khán giả theo suất (`buildAdminAudienceSummary`), thẻ KPI tỷ lệ vào rạp, bộ lọc trạng thái soát vé, thẻ di động + `Table` và liên kết quay lại quầy soát vé.

## Kiểm thử & Kiểm định

- **Unit & Integration tests**: `npx vitest run tests/bookings-logic.test.ts tests/bookings-seat-map.test.ts tests/bookings-checkout-payment.integration.test.ts tests/bookings-pg-and-availability.integration.test.ts tests/bookings-repository-edge-cases.test.ts`
- **Playwright E2E (8 route × 3 chế độ trời × `data-motion="paused"` × `320/360/768/1280px` và luồng checkout)**: `npx playwright test tests/e2e/bookings-sky-sync.spec.ts tests/e2e/bookings-checkout-payment.spec.ts`
- **`design-taste-frontend`**: Chạy tuần tự `copy-lint.mjs`, `consistency.mjs`, `assets/layout/check.mjs`, `perf.mjs` và `gate.mjs` trên local preview server (`apps/web/dist`) để kiểm tra tương phản, tập trung bàn phím, kích thước nút chạm và bố cục đáp ứng.

## Trạng thái tích hợp

- Đã kết nối Core API thật cho toàn bộ luồng đặt vé: chọn/giữ ghế (kèm WebSocket `/api/v1/showtimes/:showtimeId/seats/stream` và SSE), combo theo rạp, checkout, thanh toán qua Core BFF (`/payments`), tra cứu (`/lookup`), lịch sử vé (`/bookings`), hủy/hoàn tiền (`/bookings/:bookingId`, `/admin/bookings`), quầy check-in hai bước (`/admin/check-in`) và danh sách khán giả theo suất (`/admin/showtimes/:showtimeId/audience`).
