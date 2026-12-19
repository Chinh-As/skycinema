# Đo hiệu năng API rạp và suất chiếu

Đo ngày 19/12/2026 lúc 14 giờ 41 phút theo giờ Việt Nam trên máy phát triển Windows, Node.js 26.10.0 và PostgreSQL 17.12 trong Docker. Core lắng nghe trên loopback. CSDL mới sau 10 migration và 9 file seed có 3 rạp, 5 phòng, 25 suất công khai. Suất thử nghiệm ở Hải Châu có 44 mục ghế, sức chứa 48 chỗ và chưa bán vé.

## Kết quả HTTP

Mỗi API có 3 lượt làm nóng rồi 25 lượt GET tuần tự. Thời gian tính từ lúc gửi yêu cầu đến khi đọc xong JSON. Script kiểm tra schema sau khi dừng đồng hồ. P95 là mẫu thứ 24 trong 25 mẫu xếp từ nhanh đến chậm. Các số trong bảng tính bằng mili giây.

| Đường dẫn sau `/api/v1`       | Trung vị |   P95 | Lớn nhất | Mốc đối chiếu | Số mẫu chạm hoặc vượt mốc |
| ----------------------------- | -------: | ----: | -------: | ------------: | ------------------------: |
| `/showtimes?pageSize=20`      |     6,67 |  7,63 |     8,25 |           200 |                         0 |
| `/combos?cinemaId=…`          |     2,82 |  4,13 |     4,27 |           200 |                         0 |
| `/showtimes/{id}/seat-layout` |     6,08 |  7,50 |    12,24 |           100 |                         0 |
| `/showtimes/{id}/seats`       |     8,16 | 10,67 |    24,29 |           100 |                         0 |

Mốc trong đề là dưới 200 ms cho danh sách và dưới 100 ms cho trạng thái ghế. Sơ đồ vật lý được đối chiếu thêm với mốc 100 ms. Kết quả chỉ phản ánh dữ liệu mẫu với một người dùng tuần tự. Cần đo riêng khi triển khai cloud, khi có nhiều lượt giữ ghế hoặc nhiều người dùng đồng thời.

## Bằng chứng PostgreSQL

Script ghi nhận câu SELECT thực tế từ Knex, giữ nguyên tham số và chạy lại bằng `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` trong transaction chỉ đọc. Bảng dưới ghi kết quả từng câu SQL, không bao gồm các truy vấn khác trong cùng yêu cầu HTTP.

| Truy vấn                                    | Nút gốc     | Dòng trả về | Khối trúng bộ đệm | Lập kế hoạch (ms) | Thực thi (ms) |
| ------------------------------------------- | ----------- | ----------: | ----------------: | ----------------: | ------------: |
| Trang lịch chiếu                            | Limit       |          20 |               235 |             0,519 |         0,788 |
| Ghế vật lý theo phòng                       | Sort        |          44 |                 3 |             0,072 |         0,057 |
| Ghế thuộc đơn đang giữ chỗ hoặc đã xác nhận | Nested Loop |           0 |                 1 |             0,164 |         0,032 |

## Chạy lại

Để tái hiện phép đo, dùng một CSDL kiểm thử trống. Cấu hình `DATABASE_URL` của Core trong môi trường terminal tại thư mục gốc và để trống `CINEMAS_API_BASE_URL` để Core đọc sơ đồ cục bộ. Hai lệnh đầu tạo bảng và dữ liệu mẫu. Bỏ qua nếu đã chuẩn bị xong.

```powershell
npm run db:migrate -w @skycinema/core
npm run db:seed -w @skycinema/core
$env:LOG_LEVEL = 'silent'
node --import tsx scripts/measure-cinemas.ts
```

Script tự chọn suất đang mở bán, ưu tiên phòng 48 chỗ và tự đóng máy chủ khi xong. Ngày chiếu và ID suất thay đổi theo ngày chạy seed.
