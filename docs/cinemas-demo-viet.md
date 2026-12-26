# Kịch bản quay demo vận hành rạp

**Phan Văn Việt · SkyCinema · Khoảng 3 phút**

[Suất 19:00 ngày 27/12/2026](https://skycinema-ecru.vercel.app/showtimes/64d67aa6-9daa-4e1a-9bd8-3f91fc707155/seats) · [Trang quản lý](https://skycinema-ecru.vercel.app/admin/showtimes?cinemaId=00000000-0000-4000-8000-000000000401&date=2026-12-27) · [Minh chứng và kết quả cloud](cinemas-cloud-2026-12-26.md)

## Chuẩn bị

- Trước giờ quay, mở [Core ready](https://skycinema.onrender.com/api/v1/ready). Chờ HTTP 200 và trạng thái `ready`. Dùng một cửa sổ quản trị và hai phiên khách độc lập. Tránh đưa mã đơn, mã QR, email, cookie hoặc thông tin đăng nhập vào khung hình.
- Nếu cần giữ ghế cho suất 19:00, quay trước 18:45 giờ Việt Nam ngày 27/12. Kiểm tra dữ liệu bằng lệnh trong tài liệu nghiệm thu. Nếu đã qua ngày, dùng UUID một suất mới, ghi lại số chỗ ban đầu và thay ngày lọc.
- Trên bản cloud kiểm tra ngày 26/12, khâu thanh toán dừng ở HTTP 503. Khi chưa tích hợp xong, chỉ giữ rồi nhả ghế trong video. Dùng phần [đối chiếu trên Docker](cinemas-acceptance.md) có ghi rõ môi trường để minh họa đơn đã thanh toán.

## Thao tác và lời thuyết trình

| Thời lượng   | Thao tác                                                                                                                                                            | Lời thuyết trình                                                                                                                                                                     |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0–30 giây    | Mở [sơ đồ OPS-01](https://skycinema-ecru.vercel.app/admin/rooms/00000000-0000-4000-8000-000000000506/seats?cinemaId=00000000-0000-4000-8000-000000000401).          | Phòng vận hành có 10 chỗ. A2 đang bảo trì nên khi mở bán, hệ thống ghi nhận sức chứa là 9. Mỗi cặp ghế ở hàng C có hai chỗ.                                                          |
| 30–65 giây   | Lọc ngày 27/12 và rạp Nguyễn Trãi. Mở ảnh [lịch trùng](cinemas-evidence/2026-12-26/overlap.png) và [suất đã mở bán](cinemas-evidence/2026-12-26/ops27-on-sale.png). | Phim Mùa Hoa Đá dài 98 phút. Chọn 19 giờ thì hệ thống tính giờ kết thúc là 20 giờ 38. Nếu phòng đã có lịch trùng, Core từ chối lưu. Khi mở bán, hệ thống chốt lịch, giá và sức chứa. |
| 65–105 giây  | Chọn phim từ lịch khách, chọn 3 vé rồi chọn A1 và C1–C2.                                                                                                            | A1 giá 75.000 đồng. Cặp C1–C2 giá 190.000 đồng. Hai mục chọn tương ứng ba vé, tổng tiền ghế là 265.000 đồng.                                                                         |
| 105–145 giây | Giữ ghế ở phiên A và quan sát phiên B. Nhả ngay nếu chỉ quay đồng bộ.                                                                                               | Máy chủ cấp hạn giữ ghế và gửi thay đổi qua WebSocket. Ở phiên thứ hai ghế bị khóa. Khi phiên thứ nhất nhả ghế, khách khác có thể chọn lại.                                          |
| 145–180 giây | Mở [báo cáo](https://skycinema-ecru.vercel.app/admin/reports), chọn rạp, phim và cùng ngày chiếu. Phân biệt dữ liệu cloud và Docker.                                | Báo cáo cộng sức chứa các suất trong kỳ. Riêng OPS-01 có 9 chỗ. Cùng phim và rạp ngày 27 còn một suất ở Phòng 01 có 10 chỗ. Vì vậy mẫu số cho bộ lọc này là 19.                      |

## Đối chiếu với Chính và Thái

Nếu Payment đã được cấu hình, dùng môi trường thử nghiệm của nhóm. Thêm một SOLO giá 65.000 đ vào lựa chọn trên. Dừng nếu tổng khác 330.000 đ hoặc màn hình không ghi rõ thanh toán thử nghiệm. Chỉ tính đơn sau khi Core xác nhận.

- Với số liệu ban đầu bằng 0 và không có đơn khác, kết quả dự kiến là 3 vé, 330.000 đ doanh thu, 3/9 chỗ của riêng suất (33,33%) và 3/19 chỗ trên bộ lọc cả ngày (15,8%).
- Nếu mua trước ngày chiếu, doanh thu vào ngày xác nhận đơn, còn số chỗ đã bán thuộc ngày chiếu. Khi đối chiếu CSV, lọc theo ngày xác nhận đơn.
- Chỉ bắt đầu suất từ 19:00 và trước 20:38. Chỉ kết thúc từ 20:38 khi suất đã bắt đầu. Nếu quay sớm, trình bày nút bị khóa và dùng kết quả [bài kiểm thử đồng hồ mô phỏng](../tests/e2e/cinema-operations.spec.ts) cho hai bước này.
