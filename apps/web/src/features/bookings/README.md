# bookings

Mô-đun **Đặt chỗ & Vé** do Nguyễn Anh Thái phụ trách, đã đồng bộ theo hệ thống thiết kế SkyCinema (`day` / `dawn` / `dusk`, `data-motion`, `Be Vietnam Pro` & `Fraunces Variable`, `SkyBand`, `AdminPageHeader` và thư viện `components/ui/*`).

## 8 Màn hình đã đồng bộ

### Khách hàng (`CustomerLayout`)

- `/showtimes/:showtimeId/seats` (`pages/seat-selection-page.tsx`): Chọn & giữ ghế nối Core API thật (`GET /api/v1/showtimes/:showtimeId/seats`, `POST /api/v1/showtimes/:showtimeId/holds`, `DELETE /api/v1/holds/:holdId`), đồng hồ đếm ngược máy chủ, trình chuyển suất chiếu nhanh kèm `Dialog` xác nhận giải phóng ghế đang giữ, và bàn giao `LiveHoldCheckoutHandoff` sang checkout.
- `/checkout/:bookingId` (`pages/checkout-page.tsx`): Combo bắp nước & thông tin nhận vé QR; đọc ưu tiên `LiveHoldCheckoutHandoff` (qua `location.state` hoặc `sessionStorage`) khi vừa giữ ghế xong, hoặc gắn nhãn `Dữ liệu mẫu` khi mở trực tiếp route xem trước.
- `/lookup` (`pages/ticket-lookup-page.tsx`): Tra cứu vé cho khách vãng lai với che PII một phần và URL sạch.
- `/bookings` (`pages/booking-history-page.tsx`): Vé của tôi với `Tabs` (`Sắp tới` / `Lịch sử`), `Pagination` và hỗ trợ `useDemoState` (`?_state=loading|empty|error`).
- `/bookings/:bookingId` (`pages/booking-detail-page.tsx`): Đọc chuẩn tham số `:bookingId`, hiển thị `BoardingPassTicket`, mã QR token hóa (không hardcode hex / không chứa bí mật) và `Dialog` hủy đơn trước giờ chiếu tối thiểu 60 phút.

### Quản trị (`AdminLayout`)

- `/admin/bookings` (`pages/admin-bookings-page.tsx`): Quản lý đơn đặt chỗ, bộ lọc từ khóa/trạng thái/cụm rạp, thẻ di động (`< md`) + `Table` (`>= md`), lịch sử trạng thái và liên kết trực tiếp sang danh sách khán giả theo suất.
- `/admin/check-in` (`pages/admin-checkin-page.tsx`): Quầy soát vé chuyên biệt, camera QR mặc định tắt, kiểm tra vé hai bước trước khi xác nhận check-in một lần và liên kết sang `AdminAudiencePage`.
- `/admin/showtimes/:showtimeId/audience` (`pages/admin-audience-page.tsx`): Màn hình tách riêng cho khán giả theo suất (`buildAdminAudienceSummary`), thẻ KPI tỷ lệ vào rạp, bộ lọc trạng thái soát vé, thẻ di động + `Table` và liên kết quay lại quầy soát vé.

## Kiểm thử & Kiểm định

- **Unit tests**: `npx vitest run tests/bookings-logic.test.ts tests/bookings-seat-map.test.ts`
- **Playwright E2E (8 route × 3 chế độ trời × `data-motion="paused"` × `320/360/768/1280px`)**: `npx playwright test tests/e2e/bookings-sky-sync.spec.ts`
- **`design-taste-frontend`**: Chạy tuần tự `copy-lint.mjs`, `consistency.mjs`, `assets/layout/check.mjs`, `perf.mjs` và `gate.mjs` trên local preview server (`apps/web/dist`) để kiểm tra tương phản, tập trung bàn phím, kích thước nút chạm và bố cục đáp ứng.

## Làm sau

- Nối `bookings-api.ts` sang Core API thật (tạo đơn, checkout, thanh toán giả lập với `services/payment`, nhận vé QR/email, hủy đơn, check-in) và bổ sung WebSocket cập nhật sơ đồ ghế thời gian thực.
