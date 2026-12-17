# Quản trị rạp, lịch chiếu, giá và combo

Giao diện dùng phiên đăng nhập của Auth và dữ liệu Core. Các đường dẫn quản trị chuyển người chưa đăng nhập sang `/login` và quay lại sau khi đăng nhập. Access token nằm trong bộ nhớ, tải lại trang có thể cần đăng nhập lại.

| Trang                                   | Admin                      | Manager                               |
| --------------------------------------- | -------------------------- | ------------------------------------- |
| `/admin/cinemas`                        | Thêm, sửa và xem rạp       | Xem rạp được gán                      |
| `/admin/cinemas/:cinemaId/rooms`        | Thêm, sửa và xem phòng     | Xem phòng của rạp được gán            |
| `/admin/rooms/:roomId/seats?cinemaId=…` | Xem sơ đồ vật lý           | Xem sơ đồ trong phạm vi rạp           |
| `/admin/showtimes`                      | Xếp lịch và vận hành       | Xếp lịch và vận hành tại rạp được gán |
| `/admin/pricing`                        | Đặt giá theo suất nháp     | Xem giá tại rạp được gán              |
| `/admin/combos`                         | Thêm, sửa, ngừng bán combo | Không có quyền                        |

## Demo

1. Chạy migration và seed Core theo [hướng dẫn API](../../../../../services/core/src/modules/cinemas/README.md). Mở `/admin/showtimes` và dùng [tài khoản admin demo](../../../../../services/core/src/modules/auth/README.md).
2. Chọn SkyCinema Nguyễn Trãi → Tạo suất chiếu → Mùa Hoa Đá → Phòng 01. Chọn giờ Việt Nam trong tương lai cách hiện tại hơn 15 phút, tránh suất đã có. Phòng mới chưa có ghế chỉ tạo được bản nháp.
3. Chọn **Đặt giá** tại suất vừa tạo hoặc vào **Giá vé**. Nhập đủ ba mức giá, giá đôi tính cho cả cặp. Chọn **Mở bán** và xác nhận. **Xem ghế** mở màn hình của Thái theo UUID thật.
4. Vào **Combo**, chọn rạp, thêm combo, sửa giá và bỏ chọn **Đang bán** để ẩn khỏi API công khai.

## Kiểm thử

Chạy `npm run test:e2e -- tests/e2e/admin-cinemas.spec.ts` với web và Core trỏ tới dữ liệu kiểm thử đã seed. Playwright mặc định mở cổng 8080. Đặt `E2E_BASE_URL=http://localhost:5173` nếu chạy Vite. Test ghi dữ liệu rạp, phòng, suất và combo vào CSDL đang kết nối.
