# Báo cáo vận hành

Admin xem toàn hệ thống. Manager chỉ xem rạp được gán. Core kiểm tra tài khoản và quyền hiện tại trên từng yêu cầu. Truy cập rạp ngoài phạm vi trả 403.

| GET                                | Dữ liệu                                                                                                                                |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/v1/admin/reports/filters`    | Các rạp được phép và phim đã có suất mở bán, đang chiếu hoặc hoàn tất trong phạm vi đó. Danh sách độc lập với bảng xếp hạng doanh thu. |
| `/api/v1/admin/reports/summary`    | KPI, chuỗi thời gian và xếp hạng. Hỗ trợ `granularity=day` hoặc `month`.                                                               |
| `/api/v1/admin/reports/export.csv` | CSV UTF-8 BOM theo ngày xác nhận, rạp và phim.                                                                                         |

Summary và CSV nhận `from`, `to` dạng YYYY-MM-DD, gồm cả ngày cuối theo giờ Việt Nam, và hai UUID tùy chọn `cinemaId`, `movieId`. Lọc hai trường đồng thời để lấy giao của hai điều kiện. CSV không nhận `granularity`.

- Doanh thu, vé và combo lấy các đơn `confirmed` theo `confirmed_at`.
- `occupiedSeats` cộng `booking_seats.seat_count` của các đơn đã xác nhận cho suất bắt đầu trong kỳ, gồm cả đơn mua trước. Một ghế đôi tính hai chỗ.
- `totalCapacity` cộng `capacity_at_sale` mỗi suất đúng một lần, kể cả suất chưa có đơn. Chỉ tính `on_sale`, `started` và `completed`.
- `occupancyRatePct` bằng số chỗ đã bán chia cho tổng sức chứa, làm tròn đến một chữ số thập phân theo phần trăm. Khi không có sức chứa, API trả 0 và giao diện hiển thị dấu gạch ngang.

[Xem ví dụ và ảnh kiểm thử](../../../../../docs/cinemas-acceptance.md).
