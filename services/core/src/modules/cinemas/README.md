# cinemas

Backend cho cụm rạp, phòng chiếu, sơ đồ ghế vật lý và dữ liệu suất chiếu phục vụ đặt chỗ và báo cáo. [Tài liệu CSDL](../../../../../docs/database/cinemas.md) có ERD, truy vấn lấp đầy mẫu và hợp đồng tích hợp.

[Báo cáo bàn giao của Việt](../../../../../docs/cinemas-handover-viet.md) tổng hợp kịch bản demo, kết quả kiểm thử và ảnh giao diện.

## Chạy local

1. Khởi động PostgreSQL Core, ví dụ `docker compose up -d core-db`.
2. Tạo `services/core/.env` từ mẫu nếu chưa có. Tại gốc repo chạy `npm run db:migrate -w @skycinema/core`, `npm run db:seed -w @skycinema/core`, rồi `npm run dev -w @skycinema/core`.
3. Tại http://localhost:3001/docs gọi `POST /api/v1/auth/login` bằng [tài khoản demo](../auth/README.md). Dán `data.accessToken` vào **Authorize → cinemasBearer**. Admin có quyền ghi toàn bộ. Manager chỉ đọc rạp, phòng, giá và quản lý suất tại các rạp thuộc `cinemaIds`. Chỉ admin sửa bảng giá và quản lý combo. Truy cập sai vai trò trả 403, tài nguyên ngoài phạm vi trả 404.

## Rạp và phòng

Các đường dẫn tương đối với `/api/v1/cinemas`.

| Method     | Đường dẫn                          | Hành động                                                               |
| ---------- | ---------------------------------- | ----------------------------------------------------------------------- |
| GET        | `/`                                | Liệt kê rạp theo mã.                                                    |
| POST       | `/`                                | Tạo rạp với `code`, `name`, `address` và `isActive` tùy chọn.           |
| GET, PATCH | `/{cinemaId}`                      | Xem hoặc sửa các trường của rạp.                                        |
| GET, POST  | `/{cinemaId}/rooms`                | Liệt kê phòng hoặc tạo phòng với `code`, `name` và `isActive` tùy chọn. |
| GET, PATCH | `/{cinemaId}/rooms/{roomId}`       | Xem hoặc sửa các trường của phòng thuộc rạp.                            |
| GET        | `/{cinemaId}/rooms/{roomId}/seats` | Lấy sơ đồ ghế vật lý của đúng phòng và rạp.                             |
| PUT        | `/{cinemaId}/rooms/{roomId}/seats` | Admin lưu toàn bộ sơ đồ và nhận lại phiên bản mới.                      |

API danh sách dùng `page` (mặc định 1), `pageSize` (mặc định 20, tối đa 100) và trả `{ data, pagination: { page, pageSize, total } }`. POST trả 201 và header `Location`. PATCH cần ít nhất một trường cho phép. Dữ liệu sai trả 400, thiếu quyền truy cập local trả 401, không tìm thấy trả 404, mã bị trùng trả 409.

## Giá mặc định của rạp

Chạy `npm run db:migrate -w @skycinema/core` trước khi triển khai Core và Web. Migration `202612270001_room_capacity.cjs` cập nhật sức chứa dùng cho báo cáo. Migration `202612270002_ticket_categories.cjs` bổ sung giá HSSV-U22 và lưu loại vé khi giữ ghế, đặt chỗ.

Admin dùng `PUT /api/v1/cinemas/{cinemaId}/default-prices` với `{"adult":90000,"adultCouple":170000,"student":65000,"studentCouple":120000}`. Mỗi giá là số nguyên VND dương, giá đôi tính cả cặp. Admin và Manager được gán rạp có thể GET cùng đường dẫn. Rạp chưa cấu hình trả `{"data":null}`.

Ghế thường và VIP là vị trí đơn. Mỗi ghế đôi dùng một mức giá đôi và tính hai chỗ. Trong `POST /api/v1/showtimes/{id}/holds`, gửi `seatIds` và `studentSeatIds` là tập con không trùng của các ghế đã chọn. Ghế còn lại áp giá người lớn. Core lấy giá từ suất và giữ nguyên đơn giá khi tạo đơn. Các suất cũ giữ giá theo loại ghế, giá HSSV-U22 mặc định bằng giá gốc của ghế. Bảng giá mới áp cùng giá đơn cho ghế thường và VIP.

Trong form tạo suất, tìm tên không dấu hoặc bật **Chỉ nguồn TMDB**. `GET /api/v1/admin/showtimes/films` lấy phim đang hoạt động và bản nháp đã nhập có `tmdb_id`. Dùng UUID của Core để tạo suất. Phim nháp phải được kích hoạt trước khi mở bán. Nút quay lại từ sơ đồ phòng giữ rạp, ngày, trạng thái, trang và vị trí suất.

Khi tạo suất, Core sao chép bảng giá theo rạp của phòng trong cùng transaction. Giá mặc định thay đổi chỉ ảnh hưởng suất tạo sau đó. Nếu chưa có bảng giá, Admin đặt giá riêng cho suất nháp trước khi Manager mở bán. Khi sửa suất chỉ đổi phòng trong cùng rạp.

## Lưu sơ đồ ghế

Migration ghế hiện có tên `202612220003_seat_availability.cjs`. Với CSDL mới, chạy `npm run db:migrate -w @skycinema/core` như thường lệ.

Nếu CSDL Core đã chạy bản `202612220001_seat_availability.cjs`, sao lưu và tạm dừng các tiến trình migrate trước khi cập nhật lịch sử Knex một lần. Hai bản chỉ khác tên tệp. Kiểm tra đúng schema Core, chạy lệnh sau và xác nhận đúng một dòng được cập nhật trước khi chạy migrate. Nếu số dòng khác 1, kiểm tra lại lịch sử và cấu trúc bảng trước khi tiếp tục.

```sql
UPDATE knex_migrations
SET name = '202612220003_seat_availability.cjs'
WHERE name = '202612220001_seat_availability.cjs'
  AND NOT EXISTS (
    SELECT 1 FROM knex_migrations WHERE name = '202612220003_seat_availability.cjs'
  )
  AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'seats' AND column_name = 'is_available'
  );
```

Lấy `version` và `locked` từ GET sơ đồ phòng. Ví dụ PUT cho phòng mới có lối đi ở cột 3, sức chứa 4 chỗ và 3 chỗ có thể bán.

```json
{
  "version": 0,
  "seats": [
    { "row": "A", "col": 1, "type": "standard" },
    { "row": "A", "col": 2, "type": "vip", "isAvailable": false },
    { "row": "A", "col": 4, "type": "couple" }
  ]
}
```

Mỗi hàng có tên gồm 1–3 chữ cái A–Z, cột từ 1 đến 100. Gửi 1–1000 vị trí riêng biệt. Server đánh số ghế, bỏ qua lối đi và tính ghế đôi cho cả cặp. Phiên bản cũ trả 409 `STALE_LAYOUT`. Phòng đã khóa cần xác nhận khi lưu. Manager chỉ được xem sơ đồ thuộc rạp được gán.

GET trả `locked` khi phòng có suất đang bán, đang chiếu hoặc có đặt chỗ chưa hoàn tất. Với vé lịch sử, `maintenanceOnly` giới hạn trình sửa cũ ở thao tác bảo trì. Admin dùng **Sửa sức chứa và trạng thái ghế** rồi xác nhận để gửi `confirmPublishedChanges: true`. Core trả 409 `LAYOUT_LOCKED` nếu thay đổi ghế đang giữ hoặc đã bán ở suất chưa hoàn tất, nếu thiếu giá cho loại ghế mới hoặc không còn ghế để bán ở suất sắp chiếu.

Nhập sức chứa rồi chọn **Áp dụng sức chứa** để xem trước. Khi tăng, hệ thống thêm hàng ghế thường. Khi giảm, hệ thống bỏ từ cuối sơ đồ và từ chối tách cặp. Sau khi lưu, các suất đang bán chưa bắt đầu dùng `adjusted_capacity` trong lịch và view `cinema_report_showtimes`. Sức chứa gốc `showtimes.capacity_at_sale` và báo cáo của suất đã qua không đổi.

Trong **Chỉnh sửa sơ đồ**, admin chọn **Bảo trì** và bấm vào ghế để tạm ngừng bán hoặc khôi phục, sau đó lưu. API nhận toàn bộ sơ đồ. Nếu bỏ qua `isAvailable`, Core giữ trạng thái ở vị trí cũ và mặc định cho bán ghế mới. GET trả `capacity` cho sức chứa vật lý và `sellableCapacity` cho số chỗ có thể mở bán. Ghế đôi bảo trì trừ hai chỗ. Phòng cần ít nhất một chỗ có thể bán và đủ giá cho mọi loại ghế trước khi mở bán.

## Demo vận hành và đối chiếu lấp đầy

[Xem kết quả nghiệm thu ngày 25/12, cách kiểm tra lịch qua web và Core, cùng SQL đối chiếu vé](../../../../../docs/cinemas-acceptance.md).

Tại thư mục gốc, trỏ Core vào PostgreSQL demo và chạy `npm run db:migrate -w @skycinema/core`, sau đó `npm run db:seed -w @skycinema/core`. Seed `010` tạo hai suất **Hexed: Thế Giới Phép Thuật** 2D cho ngày kế tiếp theo giờ Việt Nam. Chạy lại seed vào ngày khác sẽ bổ sung suất cho ngày mai ở khung giờ còn trống nếu rạp, phòng, phim hoạt động và còn ghế khả dụng. Giá mặc định của rạp Nguyễn Trãi được tạo một lần. Seed giữ các chỉnh sửa, không mở lại suất đã hủy hoặc kết thúc. UUID 705 và 706 bên dưới dành cho lần tạo phòng đầu tiên. Với lần chạy sau, tra UUID theo ngày ở `GET /api/v1/admin/showtimes?cinemaId=00000000-0000-4000-8000-000000000401&date=YYYY-MM-DD` và chọn phòng OPS-01.

| Dữ liệu                             | UUID                                   |
| ----------------------------------- | -------------------------------------- |
| SkyCinema Nguyễn Trãi · DEMO-CINEMA | `00000000-0000-4000-8000-000000000401` |
| Phòng vận hành · OPS-01             | `00000000-0000-4000-8000-000000000506` |
| Thái và Chính · 19:00 · đang bán    | `00000000-0000-4000-8000-000000000705` |
| Manager · 10:00 · nháp              | `00000000-0000-4000-8000-000000000706` |
| Ghế A2 bảo trì                      | `00000000-0000-4000-8000-000000000622` |

- **Manager** đăng nhập bằng `manager@skycinema.demo` với mật khẩu demo `SkyCinema@2026`. Vào `/admin/showtimes`, chọn ngày và phòng trên. Với suất 10:00, chọn **Mở bán** khi còn hơn 15 phút. Đến 10:00 chọn **Bắt đầu chiếu**, rồi **Kết thúc suất** lúc 11:38. API tương ứng là `PATCH /api/v1/admin/showtimes/{id}` với `status` lần lượt là `on_sale`, `started`, `completed`. Bắt đầu sớm trả 409 `TOO_EARLY`. Có thể chạy `npx vitest run tests/cinemas/ -t "runs the manager demo"` với `CINEMAS_TEST_DATABASE_URL` trỏ tới PostgreSQL kiểm thử. Test mô phỏng thời gian bắt đầu và kết thúc trong ứng dụng.
- **Thái** mở `/showtimes/00000000-0000-4000-8000-000000000705/seats`. Kiểm tra A1 chọn được và A2 bị khóa. Với tiền tố `/api/v1/showtimes/{id}`, A2 có `isAvailable: false` ở `GET /seat-layout` và `status: unavailable` ở `GET /seats`. Gửi `POST /holds` với `{"seatIds":["00000000-0000-4000-8000-000000000622"]}` trả 409 `SEAT_UNAVAILABLE`. Giá thường 75.000 đ, VIP 95.000 đ, ghế đôi 190.000 đ/cặp. `GET /api/v1/combos?cinemaId=00000000-0000-4000-8000-000000000401` trả SOLO 65.000 đ và DUO 95.000 đ trên dữ liệu ban đầu.
- **Chính** dùng suất 19:00, `capacity_at_sale = 9` gồm 2 chỗ thường, 3 VIP và 2 cặp ghế đôi. Phòng có 10 chỗ vật lý, A2 bảo trì. Xem [truy vấn đối chiếu](../../../../../docs/database/cinemas.md#chính--lấy-dữ-liệu-lấp-đầy-trong-core).

## Tích hợp đặt chỗ

`GET /api/v1/showtimes/{showtimeId}/seat-layout` cấp UUID suất, UUID ghế và giá theo suất cho mô-đun đặt chỗ. Ví dụ chạy local với suất mở bán từ seed `006`.

```text
http://localhost:3001/api/v1/showtimes/00000000-0000-4000-8000-000000000704/seat-layout
```

Core lấy sơ đồ trực tiếp qua repository khi nhận UUID. Nếu cấu hình `CINEMAS_API_BASE_URL`, Core gọi API theo URL đó. Dùng nguyên UUID tìm được trong phản hồi khi gọi API giữ ghế. Ghế đôi có một UUID, `seatCount: 2` và giá cho cả cặp. Seed `006` cấp ngày tương lai trong lần tạo suất mẫu đầu tiên và giữ nguyên dữ liệu khi chạy lại.

## Đối soát lịch và giá

- Chọn **Quá giờ cần đối soát** trong bộ lọc trạng thái hoặc gọi `GET /api/v1/admin/showtimes?status=overdue`. Kiểm tra đơn và vé trước khi xác nhận đã chiếu. Bộ lọc hỗ trợ phân trang, chọn rạp và ngày.
- Khi rạp không thể phục vụ, mở **Hủy do sự cố**. `GET /api/v1/admin/showtimes/{id}/cancel-preview` trả `bookingCount`, `checkedInTickets` và `refundAmountVnd` trong `data`. Admin và Manager có quyền trên rạp được xem. Nếu số liệu không tải được, kiểm tra lại đơn trước khi quyết định. Chỉ sau khi xác nhận, ứng dụng mới gửi `POST /api/v1/admin/showtimes/{id}/cancel` với `reason`. Xem [sơ đồ CSDL và vòng đời hoàn tiền](../../../../../docs/database/cinemas.md#sự-cố-rạp-và-hoàn-tiền).
- Khi thay đổi sơ đồ đang bán, khách nhận sự kiện `seat_delta` rỗng và tải lại sơ đồ sau khi giao dịch lưu thành công. Trang khách cũng đồng bộ định kỳ để khôi phục khi mất thông báo.
- Suất dùng bảng giá cũ vẫn giữ mức thường, VIP và đôi. Với bảng bốn mức, cả hai hạng đơn dùng giá theo nhóm khách. Giá đôi là giá cả cặp. Giá HSSV-U22 nằm trong `studentPriceVnd` khi đã cấu hình.

## Suất chiếu, bảng giá và combo

Các đường dẫn sau dùng tiền tố `/api/v1`. Danh sách có `page`, `pageSize` (tối đa 100), trả `data` và `pagination`. Xem [schema chung](../../../../../packages/contracts/src/scheduling.ts) và [hướng dẫn giao diện](../../../../../apps/web/src/features/cinemas/README.md).

| Phương thức | Đường dẫn                    | Hành động                                                       |
| ----------- | ---------------------------- | --------------------------------------------------------------- |
| GET         | /admin/showtimes/films       | Phim hoạt động kèm thời lượng để chọn khi xếp lịch              |
| GET         | /admin/showtimes             | Lọc như lịch công khai, thêm status, gồm cả bản nháp và suất cũ |
| POST        | /admin/showtimes             | Tạo bản nháp từ movieId, roomId, format và startsAtIso          |
| PATCH       | /admin/showtimes/{id}        | Sửa một hoặc nhiều trường của bản nháp, hoặc chỉ gửi status     |
| PUT         | /admin/showtimes/{id}/prices | Admin đặt giá vé VND cho bản nháp                               |
| GET         | /showtimes                   | Lịch công khai cho An                                           |
| GET         | /combos?cinemaId=UUID        | Combo đang bán của rạp hoạt động cho Thái                       |
| GET, POST   | /admin/combos                | Liệt kê theo cinemaId hoặc tạo combo                            |
| PATCH       | /admin/combos/{id}           | Sửa code, name, description, priceVnd hoặc isActive             |

### Dùng thử trên Swagger

Tạo suất với thời gian còn trống. Ví dụ sau dùng phim và phòng trong seed. Thay ngày nếu đã qua hạn.

```json
{
  "movieId": "00000000-0000-4000-8000-000000000301",
  "roomId": "00000000-0000-4000-8000-000000000501",
  "format": "2D",
  "startsAtIso": "2030-03-15T19:30:00+07:00"
}
```

1. Dùng `data.id` cho PUT giá với `{"adult":90000,"adultCouple":170000,"student":65000,"studentCouple":120000}`, sau đó PATCH với `{"status":"on_sale"}`.
2. GET `/api/v1/showtimes?date=2030-03-15&format=2D&fromTime=19:00&toTime=21:00`. Có thể thêm movieId và cinemaId. Lọc theo giờ Việt Nam, gồm mốc đầu và loại mốc cuối. Dùng id của suất để chuyển sang `/showtimes/{id}/seats`. Tắt nút đặt nếu onlineBookingClosed bằng true.
3. GET `/api/v1/combos?cinemaId=00000000-0000-4000-8000-000000000401`. Ví dụ tạo combo bằng POST quản trị với `{"cinemaId":"00000000-0000-4000-8000-000000000401","code":"FAMILY","name":"Combo gia đình","priceVnd":150000}`. Để ngừng bán, PATCH `{"isActive":false}`. Khi tạo đơn, phía đặt chỗ cần kiểm tra lại combo còn bán đúng rạp và chụp giá từ server.

Giờ kết thúc bằng giờ bắt đầu cộng thời lượng phim. Khoảng chiếu liền nhau hợp lệ. PostgreSQL từ chối trùng phòng kể cả khi nhiều yêu cầu đến cùng lúc (409). Chỉ hủy nháp bằng PATCH. Nếu rạp gặp sự cố, xem quy trình dưới đây. Mở bán cần phim, phòng và rạp hoạt động, phòng có ghế khả dụng và đủ giá, còn hơn 15 phút trước suất. Mở bán chốt lịch, sức chứa và giá.

- Khi tạo, sửa hoặc mở bán, Core đối chiếu ngày bắt đầu suất theo giờ Việt Nam với `releaseDate` từ danh sách phim. Có thể bán vé trước ngày khởi chiếu cho suất diễn ra từ ngày khởi chiếu. Suất sớm hơn bị từ chối với 400 `BEFORE_RELEASE`.
- `GET /api/v1/admin/showtimes` kèm `serverNowIso` và `salesCutoffMs` để giao diện tính thời gian thao tác. Core kiểm tra lại khi nhận PATCH. Chỉ bắt đầu trong khoảng từ giờ chiếu đến trước giờ kết thúc. Trước giờ cho phép trả 409 `TOO_EARLY`, bắt đầu muộn trả 409 `SHOWTIME_ENDED`. Nếu phòng còn suất đang chiếu, trả 409 `ROOM_IN_USE`.
- Từ giờ kết thúc, gửi `status: completed` để kết thúc suất `started`. Nếu quên ghi nhận lúc bắt đầu, chỉ xác nhận trực tiếp từ `on_sale` khi phim thực sự đã chiếu. Core không tự chuyển trạng thái.
- Các seed 005, 006, 008 và 009 bỏ qua phòng không có ghế khả dụng. Sau khi khôi phục ghế, chạy lại seed để thêm suất còn thiếu. Số chỗ của các suất đã mở bán giữ nguyên.

## Dữ liệu và kiểm thử

- Seed `008_cinema_network.cjs` của Việt tạo rạp, phòng, ghế và combo. Mỗi phòng có 44 mục ghế, tương ứng 48 chỗ. Lịch mẫu của seed này có 2 suất lúc 10:00 và 19:30 mỗi ngày trong 3 ngày tới.
- Khi tích hợp mô-đun phim, seed `009_shared_showtimes_demo.cjs` của An chạy sau `008`, chỉ thêm suất và giá vào các phòng có sẵn. Bốn khung giờ bổ sung là 08:00, 14:00, 17:15 và 22:15. Phòng 501 thuộc rạp Nguyễn Trãi do seed `004` tạo.
- Chạy `npm run db:seed -w @skycinema/core` ở thư mục gốc. Nếu UUID hoặc mã đã thuộc rạp hay phòng khác, `008` báo lỗi và hoàn tác giao dịch của chính nó. Với CSDL đã chạy seed Thủ Đức cũ, dùng CSDL thử nghiệm mới hoặc đối chiếu dữ liệu trước khi chuyển đổi. Không đổi UUID của các bản ghi đã có đặt chỗ.

| Đuôi UUID rạp | Mã rạp | Tên rạp            | Phòng 01 / 02 | SOLO / DUO (đ)  |
| ------------- | ------ | ------------------ | ------------- | --------------- |
| 402           | SKY-DN | SkyCinema Hải Châu | 502 / 503     | 60.000 / 90.000 |
| 403           | SKY-HN | SkyCinema Cầu Giấy | 504 / 505     | 65.000 / 95.000 |

- [Kết quả đo HTTP và EXPLAIN ANALYZE](../../../../../docs/cinemas-performance.md).

- Migration `202612160001_cinema_combos.cjs` tạo bảng combos. Seed `007_combos.cjs` cung cấp SOLO và DUO của rạp mẫu, giữ nguyên chỉnh sửa khi chạy lại.

- Migration `202612070002_cinemas_rooms_seats.cjs` tạo các bảng `cinemas`, `rooms` và `seats`.
- Seed `004_cinemas_demo.cjs` tạo rạp `DEMO-CINEMA` (`00000000-0000-4000-8000-000000000401`) và phòng `ROOM-01` (`00000000-0000-4000-8000-000000000501`). Phòng có 8 mục ghế gồm 3 thường, 3 VIP và 2 ghế đôi, tổng sức chứa 10. Chạy lại seed giữ nguyên ID và các chỉnh sửa đã lưu.
- Migration `202612070003_showtime_reporting.cjs` tạo bảng `showtimes` và view `cinema_report_showtimes`. Khóa ngoại dùng bảng `movies` từ migration của An.
- Seed `005_showtimes_reporting_demo.cjs` chạy sau seed phim và phòng để tạo ba suất đã hoàn tất. Chạy lại seed giữ nguyên các suất đã tạo.
- Chạy `npx vitest run tests/cinemas/`. Đặt `CINEMAS_TEST_DATABASE_URL` trỏ đến PostgreSQL 17 dành cho kiểm thử để chạy ca tích hợp. Bộ test tạo rồi dọn một schema riêng. CI cấp sẵn database kiểm thử. Nếu biến chưa được đặt, lệnh chỉ chạy các ca không cần PostgreSQL.

### Kiểm tra tích hợp lịch chiếu và đặt chỗ

Sau khi tích hợp seed `009` của An, dùng ngày mai theo giờ Việt Nam thay cho `YYYY-MM-DD` sau khi seed trên CSDL mới. Tất cả đường dẫn API dưới đây có tiền tố `/api/v1`.

1. An gọi `GET /showtimes?cinemaId=00000000-0000-4000-8000-000000000402&date=YYYY-MM-DD&format=IMAX&fromTime=14:00&toTime=15:00`. Kết quả có một suất 14:00 tại Phòng 01 của Hải Châu. Dùng `movieId` để lọc theo phim và `id` để mở trang web `/showtimes/{id}/seats`.
2. Thái gọi `GET /showtimes/{id}/seat-layout` xem sơ đồ và `GET /showtimes/{id}/seats` xem trạng thái. Giá ghế A1 là 120.000đ, ghế VIP 150.000đ và ghế đôi 320.000đ cho cả cặp.
3. Gọi `GET /combos?cinemaId=00000000-0000-4000-8000-000000000402`. Giữ A1 bằng UUID ghế rồi tạo đơn với `holdId`, thông tin khách và `combos` gồm UUID của SOLO cùng số lượng 1. Tổng tiền Core trả về là 180.000đ. Cùng mã SOLO ở Cầu Giấy có UUID khác và giá 65.000đ.
4. Khi sửa suất nháp, Core tính lại giờ kết thúc. Với suất đã mở bán, lịch và sơ đồ ghế dùng thời lượng đã chốt kể cả khi thời lượng phim được sửa sau đó. Bộ lọc ngày dựa trên lúc bắt đầu, kể cả suất qua nửa đêm.

### Suất lịch sử cho báo cáo

| UUID suất                              | Phim                       | Giờ Việt Nam     | Sức chứa khi mở bán |
| -------------------------------------- | -------------------------- | ---------------- | ------------------- |
| `00000000-0000-4000-8000-000000000701` | Hexed: Thế Giới Phép Thuật | 05/12/2026 14:00 | 10                  |
| `00000000-0000-4000-8000-000000000702` | Khởi Nguyên Giáng Sinh     | 05/12/2026 19:00 | 10                  |
| `00000000-0000-4000-8000-000000000703` | Hexed: Thế Giới Phép Thuật | 06/12/2026 14:00 | 10                  |
