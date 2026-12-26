# Nghiệm thu vận hành rạp trên cloud ngày 26/12/2026

**Phan Văn Việt · SkyCinema · Giờ Việt Nam**

[Suất demo ngày 27/12](https://skycinema-ecru.vercel.app/showtimes/64d67aa6-9daa-4e1a-9bd8-3f91fc707155/seats) · [Quản lý suất](https://skycinema-ecru.vercel.app/admin/showtimes?cinemaId=00000000-0000-4000-8000-000000000401&date=2026-12-27) · [Báo cáo](https://skycinema-ecru.vercel.app/admin/reports) · [Swagger](https://skycinema.onrender.com/docs/)

**Suất 19:00 ngày 27/12 đã mở bán.** Giao dịch thử trên suất ngày 26/12 dừng khi Core yêu cầu tạo giao dịch Payment. Chưa có vé hoặc doanh thu cho đơn này.

## Bàn giao lịch cho An và Thái

| Trường            | Kết quả                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------- |
| Phim và thời gian | Mùa Hoa Đá, 2D, 19:00–20:38 ngày 27/12/2026                                                 |
| Rạp và phòng      | SkyCinema Nguyễn Trãi, OPS-01 (Phòng vận hành)                                              |
| UUID suất mới     | `64d67aa6-9daa-4e1a-9bd8-3f91fc707155`                                                      |
| Số chỗ khi mở bán | 10 chỗ vật lý, 9 chỗ bán được, A2 bảo trì. Hai cặp C1–C2 và C3–C4 đều tính hai chỗ mỗi cặp. |
| Giá               | Thường 75.000 đ, VIP 95.000 đ, đôi 190.000 đ/cặp. SOLO 65.000 đ, DUO 95.000 đ.              |

1. Thử tạo trùng suất 19:00 ngày 26/12 tại OPS-01. Core trả 409 `SCHEDULE_CONFLICT` và [biểu mẫu báo trùng phòng](cinemas-evidence/2026-12-26/overlap.png). Suất nháp 10:00 đã quá hạn mở bán. Nút bắt đầu của suất tối bị khóa trước giờ chiếu.
2. Ngày 27/12, tạo nháp lúc 19:05, sửa thành 19:00, đặt ba giá như trên và mở bán. Core trả 201 khi tạo và 200 khi sửa, lưu giá và mở bán. [Trước khi mở bán](cinemas-evidence/2026-12-26/ops27-draft.png) · [Sau khi mở bán](cinemas-evidence/2026-12-26/ops27-on-sale.png)
3. Chạy [kiểm tra lịch, giá, sức chứa và combo](../scripts/verify-cinema-demo.ts) qua Render và Vercel, cả hai trả 9 chỗ trống, 0 giữ và 0 bán. [Quản trị đã khóa chỉnh sửa sơ đồ](cinemas-evidence/2026-12-26/admin-layout.png). Thời điểm kiểm tra còn trước giờ chiếu nên chưa chuyển trạng thái bắt đầu và kết thúc trên cloud.

```sh
node --import tsx scripts/verify-cinema-demo.ts https://skycinema.onrender.com 2026-12-27
node --import tsx scripts/verify-cinema-demo.ts https://skycinema-ecru.vercel.app 2026-12-27
```

### Đối chiếu trước khi thêm suất ngày 27/12

Từ 12:23 đến 12:29, kiểm tra các suất công khai còn ở phía trước thời điểm truy vấn. Bảng là ảnh chụp số liệu trước khi thêm suất OPS-01 ở trên. Số chỗ được cộng theo từng suất.

| Ngày  | Suất | Rạp | Phim | Chỗ vật lý | Chỗ mở bán |
| ----- | ---: | --: | ---: | ---------: | ---------: |
| 26/12 |   20 |   3 |    7 |        808 |        807 |
| 27/12 |   28 |   3 |    8 |      1.192 |      1.192 |

- Cùng dữ liệu qua hai địa chỉ. Không thấy lịch chồng nhau trong 6 phòng. Giờ kết thúc đúng thời lượng. Hai trang đầu, mỗi trang 5 suất, đúng thứ tự. Ngày sai trả 400 và UUID không tồn tại trả 404.
- Mã ghế, số chỗ, giá, bảo trì và sức chứa khớp giữa lịch, sơ đồ và đặt vé. Giá 6 combo khớp. Hai kịch bản [lọc phim và chọn suất](../tests/e2e/movies-showtimes-smoke.spec.ts) qua trên Vercel.
- Chọn C1–C2 tại OPS-01 tính 2 chỗ và 190.000 đ. Chú thích ghế đôi IMAX tại Hải Châu là 320.000 đ. [Tablet](cinemas-evidence/2026-12-26/ops-cloud-768.png) · [Desktop](cinemas-evidence/2026-12-26/ops-cloud-1280.png) · [Giá IMAX](cinemas-evidence/2026-12-26/imax-cloud.png)
- WebSocket từ Vercel nhận `heartbeat` của đúng suất từ Render. Khách A giữ B1, Core trả 201 với hạn 300 giây. Khách B nhận hai lần `seat_delta`, thấy [B1 bị khóa](cinemas-evidence/2026-12-26/cloud-b1-held.png) và [B1 trống trở lại](cinemas-evidence/2026-12-26/cloud-b1-free.png) ngay khi A nhả qua giao diện, HTTP 200.

## Đối chiếu đơn và báo cáo với Chính

Thử trên [suất ngày 26/12](https://skycinema-ecru.vercel.app/showtimes/00000000-0000-4000-8000-000000000705/seats) để dành suất mới cho buổi quay.

| Bước                                                     | Kết quả thực tế                                                                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Giữ A1 và C1–C2                                          | HTTP 201, 3 chỗ, 265.000 đ                                                                                                      |
| Thêm 1 SOLO, tạo đơn khách                               | HTTP 201, Core tính 330.000 đ                                                                                                   |
| Tạo giao dịch                                            | HTTP 503 `PAYMENT_NOT_CONFIGURED`. Đơn chờ thanh toán, chưa có mã giao dịch, chưa phát hành vé.                                 |
| Hết hạn                                                  | Quản trị ghi nhận đơn hết hạn. Lúc 12:58:14, API đã trả A1 và C1–C2 về trạng thái trống. A2 vẫn bảo trì.                        |
| Lọc riêng từng ngày 26 và 27/12, Nguyễn Trãi, Mùa Hoa Đá | Mỗi ngày đều có 9 chỗ ở OPS-01 và 10 chỗ ở Phòng 01. Cả hai báo cáo trả 0/19, 0 vé, 0 đ. Hai CSV trả 200, chỉ có tiêu đề 7 cột. |

[Ngày 26/12 trên tablet](cinemas-evidence/2026-12-26/report-768.png) · [Ngày 27/12 trên desktop](cinemas-evidence/2026-12-26/ops27-report.png)

### Việc cần kiểm tra ở Render

Thông báo “Dịch vụ thanh toán chưa được cấu hình kết nối nội bộ” xuất phát từ [kiểm tra cấu hình của Core](../services/core/src/modules/bookings/payment-client.ts). Lỗi này xảy ra trước khi gửi yêu cầu tới Payment. Không thể phân biệt biến nào còn thiếu chỉ qua phản hồi công khai.

1. Trên Core, kiểm tra `PAYMENT_API_BASE_URL` là địa chỉ gốc của dịch vụ Payment, không kèm `/api/v1`. Đặt `PAYMENT_SERVICE_SECRET` dài ít nhất 32 ký tự và giống nhau trên hai dịch vụ. Giữ bí mật trong cấu hình triển khai.
2. Để dùng mô phỏng trên môi trường demo, kiểm tra `PAYMENT_SIMULATION_ENABLED=true`, `PAYMENT_CALLBACK_ENABLED=true` và cùng `PAYMENT_CALLBACK_SECRET` trên cả hai dịch vụ. Secret cho callback phải riêng với secret gọi nội bộ. Payment cần `PAYMENT_FRONTEND_URL=https://skycinema-ecru.vercel.app` và `PAYMENT_CALLBACK_URL=https://skycinema.onrender.com/api/v1/internal/bookings/payment-callback`.
3. Triển khai lại dịch vụ có thay đổi. Core cần trả `canSimulatePayment` cho chủ đơn còn hạn, có giao dịch chờ và được bật mô phỏng. Cờ này chỉ điều khiển hiển thị nút. API mô phỏng vẫn kiểm tra lại quyền và giao dịch.
4. Tạo đơn mới và dùng nút xác nhận mô phỏng sau khi kiểm tra số tiền. Đợi Core xác nhận rồi đối chiếu ba vé, một combo và CSV. Không dùng lại đơn đã hết hạn. Không có phép thử nhận email trong lần này.

## Quyền truy cập và kiểm thử

- **Cloud.** Khách được chuyển đến đăng nhập từ trang quản lý suất và báo cáo. Tám API đọc quản trị trả 401. Admin đọc được rạp, phòng, sơ đồ, suất, giá, combo và báo cáo. Cả 14 lượt đo ở 768 và 1280 px không tràn ngang toàn trang. Có lần đầu `health` và `ready` trả 502. Khoảng 32 giây sau Swagger mở được và khi thử lại hai endpoint đều trả 200.
- **Docker.** Admin thấy 3 rạp, Manager thấy 1. Khi lọc rạp thứ hai, Admin thấy 72 suất, Manager nhận danh sách rỗng và bị từ chối báo cáo rạp đó (403). Manager không quản trị combo. Staff và Customer nhận 403 cho cả 9 yêu cầu quản trị đã thử. Đây là kiểm tra tài khoản seed tại máy, chưa dùng các vai trò này trên cloud.
- **Kiểm thử tự động.** 82 kiểm thử mô-đun rạp và 25 kiểm thử tích hợp thanh toán, giao diện đã qua. [Kịch bản vòng đời](../tests/e2e/cinema-operations.spec.ts) chạy trên PostgreSQL thử, dùng đồng hồ kiểm thử để kiểm tra tạo suất, mở bán, thanh toán, callback, soát vé, từ chối soát trùng, bắt đầu, kết thúc và báo cáo. Kiểm tra riêng trạng thái mô phỏng trước và sau khi tạo giao dịch, sau xác nhận và khi người xem không phải chủ đơn.

[ERD và mô tả bảng](database/cinemas.md) · [Số đo PostgreSQL và độ trễ Render](cinemas-performance.md) · [Bộ số liệu Docker có giao dịch](cinemas-acceptance.md)
