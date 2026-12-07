# Thiết kế CSDL — Rạp, phòng, ghế, suất chiếu và giá

- Phụ trách: **Phan Văn Việt**.
- Database: **Core**.
- Tuần 1 triển khai `cinemas`, `rooms` và `seats`.
- Tuần 2 dự kiến triển khai `showtimes`, `price_rules` và `combos` sau review.

## ERD

```mermaid
erDiagram
    CINEMAS ||--o{ ROOMS : contains
    ROOMS ||--o{ SEATS : has
    ROOMS ||--o{ SHOWTIMES : hosts
    MOVIES ||--o{ SHOWTIMES : screens
    SHOWTIMES ||--o{ PRICE_RULES : prices
    CINEMAS ||--o{ COMBOS : offers
```

## Bảng tuần 1

Các bảng dùng `id uuid` làm PK với mặc định `gen_random_uuid()`, và `created_at`, `updated_at` kiểu `timestamptz`, mặc định `now()`. Các cột bên dưới đều bắt buộc. API cập nhật `updated_at` khi sửa.

| Bảng      | Cột bổ sung                                                                                                  | Ràng buộc và chỉ mục                                                                                                                                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cinemas` | `code varchar(32)`, `name varchar(120)`, `address varchar(255)`, `is_active boolean DEFAULT true`            | `code` duy nhất. Tên và địa chỉ có nội dung.                                                                                                                                                 |
| `rooms`   | `cinema_id uuid`, `code varchar(32)`, `name varchar(120)`, `is_active boolean DEFAULT true`                  | FK đến `cinemas.id`, `ON DELETE RESTRICT`. Unique `(cinema_id, code)` phục vụ liệt kê phòng theo rạp.                                                                                        |
| `seats`   | `room_id uuid`, `code varchar(32)`, `row_label varchar(3)`, `column_number smallint`, `seat_type varchar(8)` | FK đến `rooms.id`, `ON DELETE RESTRICT`. Unique `(room_id, code)` và `(room_id, row_label, column_number)`. Hàng gồm 1–3 chữ in hoa, cột từ 1 đến 100, loại `standard`, `vip` hoặc `couple`. |

Mã rạp/phòng dùng chữ in hoa, số và dấu gạch ngang giữa các nhóm ký tự. Mã ghế và vị trí duy nhất trong một phòng. Cột là thứ tự của mục chọn trong hàng. Một mục `couple` đại diện cả cặp, có một UUID ổn định và tính hai chỗ. Sức chứa là tổng số chỗ từ sơ đồ, gồm hai chỗ cho mỗi ghế đôi.

Quản lý tuần 1 hỗ trợ ngừng sử dụng bằng `is_active`. Việc sửa sơ đồ, xóa rạp/phòng và thay đổi bố trí của phòng đã mở bán cần quy tắc riêng với mô-đun đặt chỗ. Giữ ghế, trạng thái ghế theo suất và lịch sử vé thuộc mô-đun đặt chỗ.

## Bảng dự kiến tuần 2

| Bảng          | Cột và quan hệ đề xuất                                                                                                                                                                                            | Ràng buộc và chỉ mục                                                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `showtimes`   | `id uuid` PK, `room_id uuid` FK đến `rooms`, `movie_id uuid` FK đến `movies`, `starts_at`, `ends_at` kiểu `timestamptz`, `format varchar(8)`, `status varchar(16) DEFAULT 'draft'`, timestamps                    | Cột bắt buộc. FK `ON DELETE RESTRICT`. `ends_at > starts_at`. `format` gồm `2D`, `3D`, `IMAX`. Index `(movie_id, starts_at)` và `(room_id, starts_at)`. |
| `price_rules` | `showtime_id uuid` FK đến `showtimes`, `seat_type varchar(8)`, `price_vnd integer`, timestamps                                                                                                                    | PK `(showtime_id, seat_type)`. Cột bắt buộc. Giá là số nguyên VND không âm cho một mục chọn. Giá ghế đôi trả cho cả cặp.                                |
| `combos`      | `id uuid` PK, `cinema_id uuid` FK đến `cinemas`, `code varchar(32)`, `name varchar(120)`, `description text DEFAULT ''`, `image_url text NULL`, `price_vnd integer`, `is_active boolean DEFAULT true`, timestamps | FK `ON DELETE RESTRICT`. Unique `(cinema_id, code)`. Giá là số nguyên VND không âm.                                                                     |

- Chống trùng lịch bằng PostgreSQL exclusion constraint theo `room_id` và `tstzrange(starts_at, ends_at, '[)')` với `btree_gist`. Chỉ loại trạng thái `cancelled` khỏi ràng buộc. Dùng `ends_at` làm mốc phòng sẵn sàng theo thời lượng đã chốt, kể cả thời gian dọn phòng nếu nhóm chọn.
- Luồng đề xuất: `draft → on_sale → started → completed`. Cho hủy từ `draft` hoặc `on_sale` theo chính sách phối hợp với đặt chỗ. Khi mở bán, kiểm tra rạp/phòng hoạt động, sơ đồ có ghế và có giá cho đủ loại ghế. Sau khi phát sinh lượt giữ hoặc mua, giữ nguyên phòng, giờ và sơ đồ của suất, hoặc dùng quy trình hủy và tạo suất thay thế.
- Mô-đun rạp cung cấp giá áp dụng phía server. Mô-đun đặt chỗ lưu bản chụp giá ghế/combo lúc tạo đơn để thay đổi giá sau đó không làm đổi đơn cũ.

## Hợp đồng đề xuất để tích hợp

### An — lịch chiếu công khai

`GET /api/v1/showtimes?movieId=<uuid>&cinemaId=<uuid>&date=YYYY-MM-DD&format=2D&fromTime=HH:mm&toTime=HH:mm&page=1&pageSize=20`

- Mọi bộ lọc đều tùy chọn. `date` và khoảng giờ theo `Asia/Ho_Chi_Minh`. Khoảng giờ lấy đầu mút bắt đầu và loại đầu mút kết thúc. Kết quả công khai lấy suất tương lai đang mở bán, xếp theo giờ bắt đầu rồi ID.
- Trả `{ data: [...], pagination: { page, pageSize, total } }`. Mỗi suất gồm `id`, `movieId`, `cinemaId`, `cinemaName`, `roomId`, `roomName`, `format`, `startsAtIso`, `endsAtIso`, `status`, `minPriceVnd` và `onlineBookingClosed`. Mốc ngừng bán tính từ giờ server và giờ bắt đầu.
- Dùng UUID của bảng phim từ nhánh của An. Nhóm cần review các tham số và trường hiển thị trước khi triển khai endpoint.

### Thái — sơ đồ ghế và giá

- Tuần 1 có `GET /api/v1/cinemas/{cinemaId}/rooms/{roomId}/seats` trả `{ data: { cinemaId, roomId, capacity, rows, seats } }`. Mỗi nhóm ghế có `id`, `code`, `row`, `col`, `type`, `seatCount` và `pairId` với ghế đôi. `pairId` bằng UUID của mục ghế đôi. Phòng chưa có ghế trả mảng rỗng và sức chứa 0.
- Endpoint tuần 2 dự kiến `GET /api/v1/showtimes/{showtimeId}/seat-layout`, khớp đường dẫn mà nhánh đặt chỗ đã dự trù. Trả `{ data: { showtimeId, movieId, movieTitle, ageRating, formatLabel, durationMinutes, cinemaId, cinemaName, roomName, startsAtIso, rows, seats } }`. Mỗi ghế có thêm `priceVnd` là giá nguyên VND cho một mục chọn, kể cả cả cặp. Suất không tồn tại trả 404.
- Cần chốt với Thái cách truyền trạng thái suất khi tích hợp. Mô-đun đặt chỗ phải kiểm tra quyền bán và hạn giữ từ dữ liệu Core trước khi tạo giữ ghế.

### Nhật — quyền quản lý

Các API tuần 1 quản lý dữ liệu rạp/phòng và đọc bố trí phòng. Khi tích hợp tài khoản, áp dụng middleware chung cho quản trị và giới hạn theo cụm rạp ở các nghiệp vụ được cấp cho manager. `user_cinema_assignments.cinema_id` dùng UUID và có thể thêm FK đến `cinemas.id` bằng migration tích hợp sau khi hai nhánh được ghép.

## Bàn giao tuần 1 — 08/12/2026

- Migration và seed thuộc [Core](../../services/core/README.md). API, dữ liệu mẫu và lệnh test nằm trong [README mô-đun rạp](../../services/core/src/modules/cinemas/README.md).
- Hợp đồng lịch chiếu, sơ đồ theo suất và quy tắc giá là đề xuất đối chiếu với nhánh Phim và Đặt chỗ. Xác nhận của An, Thái và leader vẫn cần qua review.
