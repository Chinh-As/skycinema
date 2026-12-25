# Thiết kế CSDL — Rạp, phòng, ghế, suất chiếu và giá

- Phụ trách: **Phan Văn Việt**.
- Database: **Core**.
- Bảy bảng của mô-đun lưu rạp, phòng, ghế, suất, giá mặc định, giá theo suất và combo. `movies` thuộc mô-đun phim. View `cinema_report_showtimes` cung cấp sức chứa cho báo cáo.
- [Hướng dẫn API](../../services/core/src/modules/cinemas/README.md) · [Nghiệm thu và số đo truy vấn](../cinemas-acceptance.md).

## ERD

```mermaid
erDiagram
    CINEMAS ||--o| CINEMA_DEFAULT_PRICES : configures
    CINEMAS ||--o{ ROOMS : contains
    ROOMS ||--o{ SEATS : has
    ROOMS ||--o{ SHOWTIMES : hosts
    MOVIES ||--o{ SHOWTIMES : screens
    SHOWTIMES ||--o{ PRICE_RULES : prices
    CINEMAS ||--o{ COMBOS : offers

    CINEMAS {
        uuid id PK
        varchar code UK
        boolean is_active
    }
    ROOMS {
        uuid id PK
        uuid cinema_id FK
        varchar code
        integer layout_version
    }
    SEATS {
        uuid id PK
        uuid room_id FK
        varchar code
        varchar seat_type
        boolean is_available
    }
    MOVIES {
        uuid id PK
        integer duration_minutes
    }
    SHOWTIMES {
        uuid id PK
        uuid movie_id FK
        uuid room_id FK
        timestamptz starts_at
        timestamptz ends_at
        varchar status
        integer capacity_at_sale
    }
    CINEMA_DEFAULT_PRICES {
        uuid cinema_id PK, FK
        integer standard
        integer vip
        integer couple
    }
    PRICE_RULES {
        uuid showtime_id PK, FK
        varchar seat_type PK
        integer price_vnd
    }
    COMBOS {
        uuid id PK
        uuid cinema_id FK
        varchar code
        integer price_vnd
        boolean is_active
    }
```

## Rạp, phòng và ghế

Các bảng dùng `id uuid` làm PK với mặc định `gen_random_uuid()`, và `created_at`, `updated_at` kiểu `timestamptz`, mặc định `now()`. Các cột bên dưới đều bắt buộc. API cập nhật `updated_at` khi sửa.

| Bảng      | Cột bổ sung                                                                                                                                                | Ràng buộc và chỉ mục                                                                                                                                                                         |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cinemas` | `code varchar(32)`, `name varchar(120)`, `address varchar(255)`, `is_active boolean DEFAULT true`                                                          | `code` duy nhất. Tên và địa chỉ có nội dung.                                                                                                                                                 |
| `rooms`   | `cinema_id uuid`, `code varchar(32)`, `name varchar(120)`, `is_active boolean DEFAULT true`, `layout_version integer DEFAULT 0`                            | FK đến `cinemas.id`, `ON DELETE RESTRICT`. Unique `(cinema_id, code)` phục vụ liệt kê phòng theo rạp.                                                                                        |
| `seats`   | `room_id uuid`, `code varchar(32)`, `row_label varchar(3)`, `column_number smallint`, `seat_type varchar(8)`, `is_available boolean NOT NULL DEFAULT TRUE` | FK đến `rooms.id`, `ON DELETE RESTRICT`. Unique `(room_id, code)` và `(room_id, row_label, column_number)`. Hàng gồm 1–3 chữ in hoa, cột từ 1 đến 100, loại `standard`, `vip` hoặc `couple`. |

Mã rạp/phòng dùng chữ in hoa, số và dấu gạch ngang giữa các nhóm ký tự. Mã ghế và vị trí duy nhất trong một phòng. Cột là thứ tự của mục chọn trong hàng. Một mục `couple` đại diện cả cặp, có một UUID ổn định và tính hai chỗ. Sức chứa là tổng số chỗ từ sơ đồ, gồm hai chỗ cho mỗi ghế đôi.

Cờ `is_active` cho phép ngừng sử dụng rạp hoặc phòng. Giữ ghế, trạng thái ghế theo suất và lịch sử vé thuộc mô-đun đặt chỗ.

## Chỉnh sơ đồ và bảo trì

Mỗi lần sửa sơ đồ, Core khóa bản ghi phòng, đối chiếu `layout_version` và kiểm tra trạng thái suất cùng đặt chỗ. Suất `on_sale`, `started`, đơn `pending_payment` hoặc đơn `confirmed` của suất chưa hoàn tất khóa toàn bộ sơ đồ. Nếu chỉ có đơn `confirmed` của suất `completed`, Admin được cập nhật `is_available` tại chỗ. Core giữ nguyên hàng, cột, loại, mã và UUID ghế. Phòng không có các ràng buộc này cho phép sửa cấu trúc. Sức chứa lịch sử nằm trong `capacity_at_sale`.

Khi thay đổi sơ đồ, phiên bản tăng một lần. Vị trí giữ nguyên hàng, cột, mã và loại ghế giữ nguyên UUID. Các vị trí đổi mã hoặc loại được thay thế trong cùng transaction. Mã ghế được đánh lại theo hàng, bỏ qua khoảng trống. Xem [hợp đồng API](../../services/core/src/modules/cinemas/README.md#lưu-sơ-đồ-ghế).

## Dữ liệu suất chiếu cho báo cáo

`showtimes` có khóa chính `id uuid`, `room_id uuid` FK đến `rooms`, `movie_id uuid` FK đến `movies`, `starts_at` và `ends_at` kiểu `timestamptz`, `format` (`2D`, `3D`, `IMAX`), `status` mặc định `draft`, `capacity_at_sale integer NULL` và timestamps. Hai FK dùng `ON DELETE RESTRICT`. Có chỉ mục thời gian và chỉ mục theo phim/phòng kết hợp thời gian.

- PostgreSQL chặn hai khoảng chiếu giao nhau trong cùng phòng bằng exclusion constraint trên `room_id` và `tstzrange(starts_at, ends_at, '[)')`. Suất đã hủy nhường lại khung giờ cho suất mới.
- Khi mở bán, trigger tính `capacity_at_sale` từ các ghế có `is_available = true` trong phòng đang hoạt động, với ghế đôi tính hai chỗ. Trigger giữ nguyên sức chứa, phòng, phim, giờ chiếu, định dạng và ID sau lần mở bán đầu tiên. Suất hủy trước khi mở bán có sức chứa `NULL`.
- `cinema_report_showtimes` là view trong Core, mỗi dòng một suất. View cung cấp UUID suất và phim, tên phim, UUID/mã/tên rạp và phòng, giờ bắt đầu/kết thúc, định dạng, trạng thái và sức chứa lúc mở bán.
- Seed báo cáo có ba suất đã hoàn tất trong ngày **05–06/12/2026** theo giờ Việt Nam, mỗi suất có sức chứa 10 khi chạy với sơ đồ ghế mẫu. [UUID và cách chạy](../../services/core/src/modules/cinemas/README.md).

### Chính — lấy dữ liệu lấp đầy trong Core

[Suất vận hành mẫu và cách thử với Thái](../../services/core/src/modules/cinemas/README.md#demo-vận-hành-và-đối-chiếu-lấp-đầy) dùng rạp `DEMO-CINEMA`, phòng `OPS-01`. Chạy truy vấn sau để đối chiếu riêng suất 705.

```sql
SELECT showtime_id, cinema_id, cinema_code, status, capacity_at_sale
FROM cinema_report_showtimes
WHERE showtime_id = '00000000-0000-4000-8000-000000000705';
```

Mẫu số là **9 chỗ** tại thời điểm mở bán. Giữ ghế tạm thời không làm thay đổi mẫu số hoặc tăng số chỗ đã bán. Ví dụ một đơn đã xác nhận gồm A1 và C1–C2 chiếm 3 chỗ, tỷ lệ lấp đầy của riêng suất này là **33,33%**.

Dùng UUID `cinema_id` để áp dụng phạm vi rạp của Manager. Truy vấn dưới đây lọc theo ngày chiếu `starts_at`. Dashboard dùng ngày xác nhận `confirmed_at` cho doanh thu và số vé, ngày chiếu cho sức chứa. Nếu khách mua trước ngày chiếu, xem [cách chọn khoảng ngày và đối chiếu hai tỷ lệ](../cinemas-acceptance.md). Mốc lọc chuyển từ ngày theo `Asia/Ho_Chi_Minh` sang hai thời điểm có múi giờ, lấy đầu mút bắt đầu và loại đầu mút kết thúc.

Ví dụ truy vấn Knex raw sau khi ghép bảng đặt chỗ của Thái. Hai tham số `from_at` và `to_at` là các mốc đã đổi sang thời điểm có múi giờ. Truy vấn quản lý rạp cần thêm điều kiện `cinema_id` theo quyền ở CTE đầu.

```sql
WITH showtime_scope AS (
  SELECT *
  FROM cinema_report_showtimes
  WHERE starts_at >= :from_at
    AND starts_at < :to_at
    AND status IN ('on_sale', 'started', 'completed')
    AND capacity_at_sale > 0
), sold AS (
  SELECT s.showtime_id, SUM(bs.seat_count) AS sold_places
  FROM showtime_scope AS s
  JOIN bookings AS b
    ON b.showtime_id = s.showtime_id::text AND b.status = 'confirmed'
  JOIN booking_seats AS bs
    ON bs.booking_id = b.id AND bs.showtime_id = b.showtime_id AND bs.is_active
  GROUP BY s.showtime_id
)
SELECT s.cinema_id,
       s.cinema_name,
       COALESCE(SUM(sold.sold_places), 0) AS sold_places,
       SUM(s.capacity_at_sale) AS capacity,
       ROUND(100.0 * COALESCE(SUM(sold.sold_places), 0)
             / NULLIF(SUM(s.capacity_at_sale), 0), 2) AS occupancy_pct
FROM showtime_scope AS s
LEFT JOIN sold ON sold.showtime_id = s.showtime_id
GROUP BY s.cinema_id, s.cinema_name;
```

Gom chỗ đã bán theo suất trước khi cộng sức chứa để mỗi suất được tính một lần. Khi chuẩn bị đơn mẫu đã xác nhận cho báo cáo, lấy UUID suất lịch sử từ seed `005` và UUID ghế từ phòng đó. Lưu các UUID này ở `bookings.showtime_id`, `booking_seats.showtime_id` và `booking_seats.seat_id`.

## Giá và combo

| Bảng          | Cột và quan hệ                                                                                                                                                                                                    | Ràng buộc và chỉ mục                                                                                                                                                     |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `price_rules` | `showtime_id uuid` FK đến `showtimes`, `seat_type varchar(8)`, `price_vnd integer`, timestamps                                                                                                                    | Đã triển khai để đọc sơ đồ theo suất. FK `ON DELETE CASCADE`, PK `(showtime_id, seat_type)`. Giá là số nguyên VND không âm cho một mục chọn. Giá ghế đôi trả cho cả cặp. |
| `combos`      | `id uuid` PK, `cinema_id uuid` FK đến `cinemas`, `code varchar(32)`, `name varchar(120)`, `description text DEFAULT ''`, `image_url text NULL`, `price_vnd integer`, `is_active boolean DEFAULT true`, timestamps | Đã triển khai. FK `ON DELETE RESTRICT`. Unique `(cinema_id, code)`. Giá là số nguyên VND không âm.                                                                       |

- `cinema_default_prices` có `cinema_id` vừa là khóa chính vừa là khóa ngoại đến `cinemas.id`. Ba cột `standard`, `vip`, `couple` là số nguyên VND dương theo giới hạn đơn giá của Payment. Core sao chép ba mức giá vào `price_rules` khi tạo suất, không cập nhật ngược các suất đã tồn tại.
- Luồng chính là `draft → on_sale → started → completed`. Chỉ hủy từ `draft`. Mở bán chốt lịch, giá và sức chứa khi có ít nhất một chỗ bán được và đủ giá cho các loại ghế trong phòng. `ends_at` bằng giờ bắt đầu cộng thời lượng phim, chưa cộng thời gian dọn phòng.
- Khi bắt đầu chiếu, Core khóa bản ghi phòng trong transaction và kiểm tra phòng chưa có suất `started`. Chỉ bắt đầu trong khoảng `[starts_at, ends_at)`. Từ `ends_at`, quản lý có thể kết thúc suất hoặc xác nhận `on_sale → completed` nếu đã chiếu nhưng bỏ lỡ thao tác bắt đầu. Thay đổi trạng thái giữ nguyên sức chứa đã chốt.
- Mô-đun rạp cung cấp giá áp dụng phía server. Mô-đun đặt chỗ lưu bản chụp giá ghế/combo lúc tạo đơn để thay đổi giá sau đó không làm đổi đơn cũ.

## Hợp đồng tích hợp

### An — lịch chiếu công khai

`GET /api/v1/showtimes?movieId=<uuid>&cinemaId=<uuid>&date=YYYY-MM-DD&format=2D&fromTime=HH:mm&toTime=HH:mm&page=1&pageSize=20`

- Mọi bộ lọc đều tùy chọn. `date` và khoảng giờ theo `Asia/Ho_Chi_Minh`. Khoảng giờ lấy đầu mút bắt đầu và loại đầu mút kết thúc. Kết quả công khai lấy suất tương lai đang mở bán, xếp theo giờ bắt đầu rồi ID.
- Trả `{ data: [...], pagination: { page, pageSize, total } }`. Mỗi suất gồm `id`, `movieId`, `cinemaId`, `cinemaName`, `roomId`, `roomName`, `format`, `startsAtIso`, `endsAtIso`, `status`, `minPriceVnd` và `onlineBookingClosed`. Mốc ngừng bán tính từ giờ server và giờ bắt đầu.
- Dùng UUID của bảng phim từ nhánh của An. Kết quả có thêm `movieTitle`, `prices` và `capacityAtSale`.

### Thái — dùng UUID suất và ghế từ Core

- Tuần 1 có `GET /api/v1/cinemas/{cinemaId}/rooms/{roomId}/seats` trả `{ data: { cinemaId, roomId, capacity, rows, seats } }`. Mỗi nhóm ghế có `id`, `code`, `row`, `col`, `type`, `seatCount` và `pairId` với ghế đôi. `pairId` bằng UUID của mục ghế đôi. Phòng chưa có ghế trả mảng rỗng và sức chứa 0.
- Mặc định Core đọc trực tiếp sơ đồ cho UUID từ repository. Nếu cần gọi qua HTTP, cấu hình `CINEMAS_API_BASE_URL` để `CinemasApiSeatLayoutProvider` gọi `GET /api/v1/showtimes/{showtimeId}/seat-layout`. API trả `{ data: { showtimeId, movieId, movieTitle, ageRating, formatLabel, durationMinutes, cinemaId, cinemaName, roomName, startsAtIso, rows, seats } }`. Mỗi ghế có `priceVnd` lấy từ bảng giá của chính suất, kể cả giá cho cả cặp ghế đôi.
- Dùng UUID đúng như Core trả về khi mở trang chọn ghế, giữ ghế và ghi `showtime_id`/`seat_id`. Seed `006` có suất đang mở bán với UUID `00000000-0000-4000-8000-000000000704`. Mục ghế đôi `C1-C2` có UUID `00000000-0000-4000-8000-000000000607` và `seatCount: 2`. Các ID `demo-showtime-*` và `seat-*` thuộc luồng mock hiện tại của Thái. Seed đơn tích hợp cần chạy sau seed phim, rạp/phòng và suất.
- API cấp sơ đồ cho suất trong tương lai đang mở bán, phim/rạp/phòng đang hoạt động và giá đã cấu hình đủ. Mô-đun đặt chỗ vẫn kiểm tra mốc dừng bán online trước 15 phút, hạn giữ và quyền thao tác.

### Nhật — quyền quản lý

Các API tuần 1 quản lý dữ liệu rạp/phòng và đọc bố trí phòng. Khi tích hợp tài khoản, áp dụng middleware chung cho quản trị và giới hạn theo cụm rạp ở các nghiệp vụ được cấp cho manager. `user_cinema_assignments.cinema_id` dùng UUID và có thể thêm FK đến `cinemas.id` bằng migration tích hợp sau khi hai nhánh được ghép.

## Bàn giao tuần 1 — 08/12/2026

- Migration và seed thuộc [Core](../../services/core/README.md). API, dữ liệu mẫu và lệnh test nằm trong [README mô-đun rạp](../../services/core/src/modules/cinemas/README.md).
- Hợp đồng lịch chiếu công khai và quy tắc tích hợp cần được An, Thái và leader review.
