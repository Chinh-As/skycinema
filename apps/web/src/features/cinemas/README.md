# Quản trị rạp, lịch chiếu, giá và combo

Giao diện dùng phiên đăng nhập của Auth và dữ liệu Core. Các đường dẫn quản trị chuyển người chưa đăng nhập sang `/login` và quay lại sau khi đăng nhập. Access token nằm trong bộ nhớ, tải lại trang có thể cần đăng nhập lại.

| Trang                                   | Admin                              | Manager                               |
| --------------------------------------- | ---------------------------------- | ------------------------------------- |
| `/admin/cinemas`                        | Thêm, sửa và xem rạp               | Xem rạp được gán                      |
| `/admin/cinemas/:cinemaId/rooms`        | Thêm, sửa và xem phòng             | Xem phòng của rạp được gán            |
| `/admin/rooms/:roomId/seats?cinemaId=…` | Tạo, sửa và xem sơ đồ              | Xem sơ đồ trong phạm vi rạp           |
| `/admin/showtimes`                      | Xếp lịch và vận hành               | Xếp lịch và vận hành tại rạp được gán |
| `/admin/pricing`                        | Giá mặc định và giá theo suất nháp | Xem giá tại rạp được gán              |
| `/admin/combos`                         | Thêm, sửa, ngừng bán combo         | Không có quyền                        |

## Demo

1. Chạy migration và seed Core theo [hướng dẫn API](../../../../../services/core/src/modules/cinemas/README.md). Mở `/admin/showtimes` và dùng [tài khoản admin demo](../../../../../services/core/src/modules/auth/README.md).
2. Chọn SkyCinema Nguyễn Trãi → Tạo suất chiếu → Hexed: Thế Giới Phép Thuật → Phòng 01. Chọn giờ Việt Nam trong tương lai cách hiện tại hơn 15 phút, tránh suất đã có. Phòng mới chưa có ghế chỉ tạo được bản nháp.
3. Chọn **Đặt giá** tại suất vừa tạo hoặc vào **Giá vé**. Nhập đủ ba mức giá, giá đôi tính cho cả cặp. Chọn **Mở bán** và xác nhận. **Xem ghế** mở màn hình của Thái theo UUID thật.
4. Vào **Combo**, chọn rạp, thêm combo, sửa giá và bỏ chọn **Đang bán** để ẩn khỏi API công khai.

## Chuyển giữa các màn hình quản lý

Từ **Phòng chiếu**, chọn **Lịch chiếu của rạp**. Khi chuyển giữa **Suất chiếu**, **Giá vé** và **Combo**, các liên kết giữ rạp, ngày và trạng thái trong URL. Trang combo chỉ truy vấn theo rạp. Bấm tên phòng trong danh sách suất để xem sơ đồ ghế. Với suất qua nửa đêm, kiểm tra cả ngày kết thúc trong biểu mẫu và danh sách.

Quản lý chỉ thấy rạp được gán, có thể lập lịch và xem giá. Admin có thể sửa rạp, phòng, giá và combo. Nếu URL chứa mã rạp ngoài phạm vi quản lý, chọn lại rạp được phép trước khi tạo suất.

## Giá mặc định theo rạp

Admin vào **Giá vé**, chọn rạp, bấm **Thiết lập giá mặc định**, điền ba mức giá và lưu. Manager tạo suất tại rạp được gán rồi kiểm tra giá trên thẻ suất trước khi mở bán. Các suất tạo trước khi đổi giá vẫn giữ giá cũ. Với suất nháp chưa có giá, Admin dùng **Đặt giá** trên chính suất đó.

## Vận hành suất

Kiểm tra phim, định dạng, rạp, phòng và ngày giờ trong hộp xác nhận. Với suất qua nửa đêm, hộp thoại hiển thị cả ngày kết thúc. Nút **Bắt đầu chiếu** và **Kết thúc suất** hiện mốc thao tác theo giờ máy chủ khi chưa đến giờ. Nếu quên ghi nhận lúc bắt đầu, sau giờ kết thúc chỉ chọn **Xác nhận đã chiếu** khi suất đó thực sự diễn ra.

## Chỉnh sơ đồ

Vào **Rạp → Phòng chiếu → Sơ đồ ghế** trên một phòng mới. Chọn **Tạo sơ đồ ghế**, nhập tên hàng và số ô, rồi chọn **Thêm hàng**. Chọn Thường, VIP, Đôi hoặc Lối đi và bấm vào các ô cần đổi. Nút cộng và trừ điều chỉnh cuối hàng. Nút thùng rác bỏ một hàng khỏi bản nháp.

Kiểm tra mã ghế và sức chứa trước khi chọn **Lưu sơ đồ → Xác nhận**. Để bỏ bản nháp, chọn **Hủy sửa**. Nếu một Admin khác đã lưu trước, chọn **Tải lại** để xem phiên bản mới. Phòng có suất đang bán, đang chiếu, đơn chờ thanh toán hoặc đơn đã xác nhận của suất chưa hoàn tất chỉ cho xem sơ đồ. Nếu chỉ còn đơn đã xác nhận của suất đã kết thúc, chọn **Bảo trì ghế** để đổi trạng thái từng ghế. Sơ đồ và mã ghế cũ được giữ nguyên.

Với phòng chưa khóa, chọn **Bảo trì** rồi bấm ghế để ngừng bán hoặc khôi phục. Một ghế đôi bảo trì giảm hai chỗ có thể bán. Kiểm tra số chỗ có thể bán trước khi mở bán.

## Kiểm thử

Chạy `npm run test:e2e -- tests/e2e/admin-cinemas.spec.ts` với web và Core trỏ tới dữ liệu kiểm thử đã seed. Playwright mặc định mở cổng 8080. Đặt `E2E_BASE_URL=http://localhost:5173` nếu chạy Vite. Test ghi dữ liệu rạp, phòng, suất và combo vào CSDL đang kết nối.
