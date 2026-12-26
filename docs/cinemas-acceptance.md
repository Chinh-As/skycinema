# Nghiệm thu vận hành rạp ngày 25/12/2026

**Phan Văn Việt · SkyCinema**

> [Xem kết quả kiểm tra lại sau triển khai ngày 26/12](cinemas-cloud-2026-12-26.md). Bản mới đã nhận được WebSocket và hiển thị đúng giá ghế đôi. Các kết quả ngày 25/12 dưới đây được giữ để so sánh.

Đã kiểm tra dữ liệu công khai trên Vercel và Render. Các thao tác quản trị, giữ ghế, thanh toán và kiểm tra báo cáo được thực hiện trên Docker Compose.

## Đối chiếu trên cloud

Lúc 21:10–21:18 ngày 25/12/2026 giờ Việt Nam, [trang chọn ghế OPS-01](https://skycinema-ecru.vercel.app/showtimes/00000000-0000-4000-8000-000000000705/seats) và [Core trên Render](https://skycinema.onrender.com/api/v1/showtimes/00000000-0000-4000-8000-000000000705/seats) trả cùng suất Mùa Hoa Đá lúc 19:00 ngày 26/12. [Ảnh chụp trên Vercel](cinemas-evidence/vercel-ops.png).

- **An** · Danh sách phim buổi tối khớp với lịch của từng rạp trong khung 17:00–22:00 gồm 10 suất. Hai bài Playwright kiểm tra bộ lọc và đường dẫn chọn ghế đều qua trên bản công khai trước khi bổ sung điều kiện WebSocket.
- **Thái** · Đã so sánh lịch, sơ đồ và dữ liệu đặt vé cho 29 suất của 3 rạp ngày 26/12. Mã ghế, số chỗ, giá và trạng thái bảo trì khớp. Tổng cộng 1.202 chỗ vật lý qua các suất, 1.201 chỗ mở bán. Giá của 6 combo trùng nhau giữa API rạp và đặt vé. Tất cả dùng nguồn `cinemas_api`.
- **Chính** · Riêng OPS-01 có 9 chỗ trống, 0 đang giữ, 0 đã bán, A2 bảo trì. Giá API và combo khớp bảng dưới. Dữ liệu cloud có thể thay đổi sau lần kiểm tra. Cần lấy lại số đầu kỳ trước khi đối chiếu doanh thu.
- **Nhật và Chính** · Chưa dùng tài khoản quản trị trên cloud để tạo, mở bán, bắt đầu hoặc kết thúc suất. Chưa tạo đơn hay kiểm tra CSV trên cloud.

### Giá hiển thị khi chọn ghế

Trên bản Vercel lúc kiểm tra, chú thích ghi 210.000 đ/cặp trong khi API và nút C1–C2 trả 190.000 đ. Bản sửa lấy giá từng loại từ sơ đồ của suất. [Ảnh bản dựng cục bộ dùng API cloud](cinemas-evidence/price-preview.png) cho thấy chọn C1–C2 tính 2 chỗ, chú thích và tạm tính đều là 190.000 đ. A2 vẫn bị khóa sau khi chọn số lượng vé. Không gửi yêu cầu giữ ghế.

### Đồng bộ ghế sau khi triển khai

Bản web công khai trả HTTP 404 khi mở WebSocket qua tên miền Vercel. Cùng trình duyệt nhận `heartbeat` khi nối trực tiếp tới Render. Bản sửa đã được dựng cục bộ với `VERCEL=1` và kiểm tra bằng Playwright với API thật. Khi `VITE_API_URL` là đường dẫn tương đối, Vite lấy tên miền Core từ quy tắc `/api/:path*` trong [vercel.json](../apps/web/vercel.json). HTTP vẫn đi qua Vercel. Docker và Vite cục bộ tiếp tục dùng proxy cùng nguồn.

Sau khi triển khai lại web, kiểm tra `VERCEL=1` ở bước build và `CORS_ORIGIN` của Core có đúng tên miền web. Chạy lại lệnh sau từ gốc repo bằng PowerShell. Bài kiểm tra chờ tín hiệu của đúng suất đã chọn để tránh bỏ sót lỗi khi trình duyệt vẫn lấy được sơ đồ qua HTTP.

```powershell
$env:E2E_BASE_URL = 'https://skycinema-ecru.vercel.app'
npx playwright test tests/e2e/movies-showtimes-smoke.spec.ts --workers=1
```

## Suất bàn giao cho Thái và Chính trên Docker

| Dữ liệu             | Giá trị đã kiểm tra                                                                                              |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Phim                | Mùa Hoa Đá, 2D, 98 phút, UUID `00000000-0000-4000-8000-000000000301`                                             |
| Rạp và phòng        | SkyCinema Nguyễn Trãi · DEMO-CINEMA · OPS-01 (Phòng vận hành)                                                    |
| Suất mở bán         | 19:00–20:38 ngày 26/12/2026 giờ Việt Nam, UUID `00000000-0000-4000-8000-000000000705`                            |
| Sơ đồ               | A1–A3 thường, B1–B3 VIP, C1–C2 và C3–C4 là hai cặp. 8 mục chọn, 10 chỗ vật lý, A2 bảo trì, 9 chỗ chốt khi mở bán |
| Giá vé              | Thường 75.000 đ, VIP 95.000 đ, đôi 190.000 đ cho cả cặp                                                          |
| Combo               | SOLO 65.000 đ, DUO 95.000 đ                                                                                      |
| Sau giao dịch local | A1 và C1–C2 đã bán, A2 không bán, 6 chỗ trống và 0 chỗ đang giữ                                                  |

[Seed và UUID liên quan](../services/core/src/modules/cinemas/README.md#demo-vận-hành-và-đối-chiếu-lấp-đầy) · [ERD và mô tả bảng](database/cinemas.md) · [Lịch sử công việc](cinemas-handover-viet.md)

## Kết quả theo vai trò trên Docker

| Thao tác                                             | Kết quả quan sát                                                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Staff tạo suất                                       | Core trả 403 `FORBIDDEN`                                                                            |
| Manager sửa giá của suất nháp 10:00                  | Core trả 403 `FORBIDDEN`                                                                            |
| Manager tạo suất 19:15 trong OPS-01 đã có suất 19:00 | Core trả 409 `SCHEDULE_CONFLICT`                                                                    |
| Manager bấm bắt đầu trước giờ                        | Core trả 409 `TOO_EARLY`                                                                            |
| Customer giữ A2                                      | Bị từ chối với 409 `SEAT_UNAVAILABLE`                                                               |
| Customer giữ A1 và C1–C2                             | 2 mục chọn, 3 chỗ, tiền ghế 265.000 đ                                                               |
| Customer thêm 1 SOLO và thanh toán giả lập           | Payment nhận 330.000 đ, Core xác nhận đơn và cấp 3 vé                                               |
| Admin và Manager lọc cùng rạp, ngày 25–26/12         | API tổng hợp và CSV khớp giữa hai vai trò. CSV có 1 đơn, 3 vé, 65.000 đ combo và 330.000 đ tổng thu |

### Đối chiếu hai tỷ lệ lấp đầy

**Riêng OPS-01 lúc 19:00** có 3/9 chỗ đã bán, đạt **33,33%**. [SQL đối chiếu từng suất](../scripts/reconcile-cinema-show.sql) cộng số chỗ từ `booking_seats.seat_count`, đếm vé độc lập và kiểm tra tiền ghế, combo, tổng đơn. Với ghế đôi, cộng giá một lần và tính hai lượt vào rạp. Kết quả `reconciled = true`.

**Toàn rạp trong hai ngày** có 20 chỗ của 2 suất ngày 25/12 và 49 chỗ của 5 suất ngày 26/12. Dashboard hiển thị 3/69 = **4,3%**. Suất nháp 10:00 chưa nằm trong mẫu số. [Core](../services/core/src/modules/reports/reports.repository.ts) lọc đơn theo ngày xác nhận và sức chứa theo ngày bắt đầu chiếu. Chọn cả hai ngày nếu muốn xem doanh thu ngày 25 và tỷ lệ lấp đầy của suất ngày 26 cùng lúc. Khi có thêm suất mở bán, mẫu số của rạp sẽ thay đổi.

[Ảnh sơ đồ OPS-01 trên tablet 768 px](cinemas-evidence/ops-768.png) · [Ảnh báo cáo Manager trên desktop 1280 px](cinemas-evidence/report-1280.png)

### Báo cáo sau khi tách ngày mua và ngày chiếu

Đơn xác nhận ngày 25/12/2026 cho suất ngày 26/12. Kiểm tra lại trên Docker với cùng tài khoản Manager và Admin tại SkyCinema Nguyễn Trãi.

| Lọc báo cáo            | Doanh thu | Vé bán trong kỳ | Chỗ của suất trong kỳ | Lấp đầy |
| ---------------------- | --------: | --------------: | --------------------: | ------: |
| 25/12 · tất cả phim    | 330.000 đ |               3 |                  0/20 |      0% |
| 26/12 · tất cả phim    |       0 đ |               0 |                  3/49 |    6,1% |
| 25–26/12 · tất cả phim | 330.000 đ |               3 |                  3/69 |    4,3% |
| 25–26/12 · Mùa Hoa Đá  | 330.000 đ |               3 |                  3/19 |   15,8% |

Bộ lọc phim gồm cả hai suất của Mùa Hoa Đá tại rạp trong kỳ, tổng 19 chỗ. Suất OPS-01 riêng lẻ có 9 chỗ. File CSV cho Mùa Hoa Đá ghi một đơn, 3 vé, 65.000 đ combo, 330.000 đ tổng thu. Staff và Customer nhận 403 khi đọc bộ lọc và CSV. Manager nhận 403 khi truy cập báo cáo rạp khác.

[Ảnh báo cáo 768 px](cinemas-evidence/report-filter-768.png) · [Ảnh báo cáo 1280 px](cinemas-evidence/report-filter-1280.png)

## Kiểm tra tích hợp và giao diện

- 88/88 bài Vitest cho rạp và lịch dùng chung, chạy với PostgreSQL. Các bài kiểm tra dùng schema riêng.
- [Playwright vận hành](../tests/e2e/cinema-operations.spec.ts) chạy trên CSDL độc lập với suất bàn giao. Admin cấu hình giá, Manager tạo và mở bán suất, Customer thanh toán, Staff check-in rồi quét trùng nhận 409. Manager bắt đầu và hoàn tất theo đồng hồ mô phỏng của tiến trình kiểm thử. Sau bảo trì, báo cáo giữ nguyên 1 vé, 82.000 đ và 10% trên 10 chỗ ban đầu.
- [Playwright giao diện](../tests/e2e/cinema-accessibility.spec.ts) kiểm tra 6 trang rạp, phòng, ghế, suất, giá và combo ở 768 × 1024 và 1280 × 800, kèm 360 × 800. Cả 18 trường hợp đều không tràn ngang và không phát hiện lỗi Axe mức serious hoặc critical trong nhóm WCAG 2.1 A/AA đã chọn. Chưa thử trình đọc màn hình thủ công.

## Đo truy vấn

Dùng `node --import tsx scripts/measure-cinemas.ts` với Core trên Node.js 26.10.0, PostgreSQL 17.12 trong Docker và 175 suất trong danh sách. Phòng dùng để đo có 48 chỗ, khác phòng OPS-01. Làm nóng 3 lần, sau đó đo 25 yêu cầu tuần tự mỗi API trên localhost.

| API              | Trung vị (ms) | p95 (ms) | Lớn nhất (ms) |
| ---------------- | ------------: | -------: | ------------: |
| Trang 20 suất    |         18,03 |    23,98 |         25,86 |
| Combo theo rạp   |          4,06 |     5,42 |          5,71 |
| Sơ đồ ghế vật lý |          7,71 |     9,02 |         12,08 |
| Trạng thái ghế   |         13,18 |    19,78 |         28,51 |

| EXPLAIN ANALYZE | Node gốc    | Dòng trả về | Lập kế hoạch (ms) | Thực thi (ms) | Shared hits |
| --------------- | ----------- | ----------: | ----------------: | ------------: | ----------: |
| Danh sách suất  | Limit       |          20 |             0,711 |         6,177 |       1.493 |
| Sơ đồ ghế       | Sort        |          44 |             0,094 |         0,082 |           3 |
| Ghế đã bán      | Nested Loop |           0 |             0,240 |         0,080 |           1 |

Phép đo truy vấn ghế đã bán dùng suất chưa có giao dịch. [Phương pháp đo](cinemas-performance.md) chưa đánh giá tải đồng thời hoặc độ trễ cloud.

## Chuẩn bị Core trên Render

Chỉ thực hiện trên dịch vụ và PostgreSQL dành riêng cho demo. Dùng lệnh khởi động `node services/core/start-cloud.cjs` từ gốc repo, hoặc `node start-cloud.cjs` từ `services/core`. Mặc định chỉ chạy migration.

- Để nạp danh mục, đặt `CINEMA_DEMO_SEED=true` trên Core cho một lần khởi động. Script dùng một transaction cho phim, thể loại, rạp, phòng, ghế, bảng giá, combo và suất. Script bỏ qua các đơn, vé mẫu lịch sử và không tạo tài khoản khi thiếu mật khẩu riêng.
- Khi cần tạo tài khoản demo mới, đặt thêm secret `CINEMA_DEMO_PASSWORD` riêng cho môi trường demo, tối thiểu 16 ký tự và tối đa 72 byte. Không dùng mật khẩu local. Tài khoản đã có giữ nguyên mật khẩu, quyền và trạng thái. Kiểm tra phân công rạp nếu Manager hoặc Staff đã tồn tại.
- Kiểm tra log `Cinema demo seed completed`, `/api/v1/ready`, lịch, giá và sơ đồ bằng công cụ bên dưới. Sau khi nạp thành công, bỏ hai biến để lần khởi động tiếp theo chỉ chạy migration. Có thể bật lại khi cần bổ sung suất cho ngày mới.
- Trước khi thử giao dịch, xác nhận Core và Payment đang dùng chế độ giả lập cùng callback và email đi vào hộp thư thử nghiệm của nhóm.

## Chạy lại trên môi trường demo của nhóm

1. Xác nhận Core đã chạy migration, gồm `202612250001_cinema_default_prices.cjs`. Chỉ seed trên CSDL demo. Seed `010` tạo lịch ngày mai ở khung giờ còn trống. Kiểm tra tài khoản Manager và Staff có quyền tại Nguyễn Trãi.
2. Sau khi cài phụ thuộc, kiểm tra **hai lần** bằng địa chỉ gốc của Core và địa chỉ web. Thay `<origin>` bằng URL thực, ví dụ `http://localhost:8080`. Lệnh chỉ gửi GET, mặc định chọn ngày mai theo giờ Việt Nam. Tham số ngày tùy chọn có dạng `YYYY-MM-DD`. Công cụ kiểm tra đúng dữ liệu mẫu trong bảng đầu trang, kể cả giá. Nếu nhóm chủ động đổi giá hoặc sơ đồ, cần ghi nhận chênh lệch trước khi dùng các phép tính mẫu.

```sh
node --import tsx scripts/verify-cinema-demo.ts <origin> [YYYY-MM-DD]
```

3. Dùng `showtimeId` và `seatPath` vừa in để kiểm tra ghế, combo và giá. Xác nhận ghế thử còn trống trước khi đặt. Dùng thanh toán mô phỏng của môi trường nhóm. Ghi số liệu trước và sau để tách giao dịch thử khỏi đơn có sẵn.
4. Đối chiếu trên Core bằng tài khoản PostgreSQL được quyền đọc. Đổi `<uuid>` thành UUID thực. Truy vấn trả một hàng cho suất tồn tại, không ghi dữ liệu.

```sh
psql -v ON_ERROR_STOP=1 -v showtime_id=<uuid> -f scripts/reconcile-cinema-show.sql
```

5. Manager tạo suất mới tại khung giờ trống trước giờ chiếu hơn 15 phút. Thử tạo trùng, mở bán suất hợp lệ và kiểm tra giá. Chỉ bấm bắt đầu từ giờ chiếu, kết thúc từ giờ phim kết thúc. Lưu ảnh, URL, UUID và giờ thực tế cho lần nghiệm thu cloud. Giữ nguyên trạng thái suất bàn giao trong lúc các thành viên còn thử đặt chỗ.
