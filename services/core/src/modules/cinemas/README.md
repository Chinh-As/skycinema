# cinemas

Backend cho cụm rạp, phòng chiếu, sơ đồ ghế vật lý và dữ liệu suất chiếu phục vụ đặt chỗ và báo cáo. [Tài liệu CSDL](../../../../../docs/database/cinemas.md) có ERD, truy vấn lấp đầy mẫu và hợp đồng tích hợp.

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

## Lưu sơ đồ ghế

Chạy migration `202612190001_room_layout_version.cjs` trước khi dùng. Lấy `version` và `locked` từ GET sơ đồ phòng. Ví dụ PUT cho phòng mới có lối đi ở cột 3 và sức chứa 4 chỗ.

```json
{
  "version": 0,
  "seats": [
    { "row": "A", "col": 1, "type": "standard" },
    { "row": "A", "col": 2, "type": "vip" },
    { "row": "A", "col": 4, "type": "couple" }
  ]
}
```

Mỗi hàng có tên gồm 1–3 chữ cái A–Z, cột từ 1 đến 100. Gửi 1–1000 vị trí riêng biệt. Server đánh số ghế, bỏ qua lối đi và tính ghế đôi cho cả cặp. Phiên bản cũ trả 409 `STALE_LAYOUT`. Phòng đã khóa trả 409 `LAYOUT_LOCKED`. Manager chỉ được xem sơ đồ thuộc rạp được gán.

## Tích hợp đặt chỗ

`GET /api/v1/showtimes/{showtimeId}/seat-layout` cấp UUID suất, UUID ghế và giá theo suất cho mô-đun đặt chỗ. Ví dụ chạy local với suất mở bán từ seed `006`.

```text
http://localhost:3001/api/v1/showtimes/00000000-0000-4000-8000-000000000704/seat-layout
```

Core lấy sơ đồ trực tiếp qua repository khi nhận UUID. Nếu cấu hình `CINEMAS_API_BASE_URL`, Core gọi API theo URL đó. Dùng nguyên UUID tìm được trong phản hồi khi gọi API giữ ghế. Ghế đôi có một UUID, `seatCount: 2` và giá cho cả cặp. Seed `006` cấp ngày tương lai trong lần tạo suất mẫu đầu tiên và giữ nguyên dữ liệu khi chạy lại.

## Suất chiếu, bảng giá và combo

Các đường dẫn sau dùng tiền tố `/api/v1`. Danh sách có `page`, `pageSize` (tối đa 100), trả `data` và `pagination`. Xem [schema chung](../../../../../packages/contracts/src/scheduling.ts) và [hướng dẫn giao diện](../../../../../apps/web/src/features/cinemas/README.md).

| Phương thức | Đường dẫn                    | Hành động                                                       |
| ----------- | ---------------------------- | --------------------------------------------------------------- |
| GET         | /admin/showtimes/films       | Phim hoạt động kèm thời lượng để chọn khi xếp lịch              |
| GET         | /admin/showtimes             | Lọc như lịch công khai, thêm status, gồm cả bản nháp và suất cũ |
| POST        | /admin/showtimes             | Tạo bản nháp từ movieId, roomId, format và startsAtIso          |
| PATCH       | /admin/showtimes/{id}        | Sửa một hoặc nhiều trường của bản nháp, hoặc chỉ gửi status     |
| PUT         | /admin/showtimes/{id}/prices | Admin đặt đủ ba giá VND cho bản nháp                            |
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

1. Dùng `data.id` cho PUT giá với `{"standard":75000,"vip":95000,"couple":190000}`, sau đó PATCH với `{"status":"on_sale"}`.
2. GET `/api/v1/showtimes?date=2030-03-15&format=2D&fromTime=19:00&toTime=21:00`. Có thể thêm movieId và cinemaId. Lọc theo giờ Việt Nam, gồm mốc đầu và loại mốc cuối. Dùng id của suất để chuyển sang `/showtimes/{id}/seats`. Tắt nút đặt nếu onlineBookingClosed bằng true.
3. GET `/api/v1/combos?cinemaId=00000000-0000-4000-8000-000000000401`. Ví dụ tạo combo bằng POST quản trị với `{"cinemaId":"00000000-0000-4000-8000-000000000401","code":"FAMILY","name":"Combo gia đình","priceVnd":150000}`. Để ngừng bán, PATCH `{"isActive":false}`. Khi tạo đơn, phía đặt chỗ cần kiểm tra lại combo còn bán đúng rạp và chụp giá từ server.

Giờ kết thúc bằng giờ bắt đầu cộng thời lượng phim. Khoảng chiếu liền nhau hợp lệ. PostgreSQL từ chối trùng phòng kể cả khi nhiều yêu cầu đến cùng lúc (409). Chỉ bản nháp được phép hủy. Mở bán cần phim, phòng và rạp hoạt động, phòng có ghế và đủ giá, còn hơn 15 phút trước suất. Mở bán chốt lịch, sức chứa và giá. Từ giờ chiếu có thể chuyển `on_sale → started → completed`.

## Dữ liệu và kiểm thử

- Seed `008_shared_showtimes_demo.cjs` dùng chung với mô-đun phim. Hai rạp Thủ Đức và Đà Nẵng có tổng cộng 4 phòng, mỗi phòng 44 mục ghế tương ứng 48 chỗ. Seed xếp các phim đang hoạt động đã đến ngày phát hành vào 09:30, 13:30, 18:00 và 22:15 theo giờ Việt Nam. Lịch bao gồm hôm nay và 7 ngày tiếp theo, bỏ qua suất cách lúc chạy dưới 30 phút và các lịch đã có.
- Seed `009_cinema_combos.cjs` thêm SOLO và DUO cho hai rạp. Chạy lại `npm run db:seed -w @skycinema/core` để bổ sung ngày mới. Các chỉnh sửa về lịch, giá và combo được giữ nguyên.
- Nếu đã nạp `008_cinema_network.cjs` trước đây, UUID đuôi 402 và 403 có thể vẫn mang tên Hải Châu và Cầu Giấy. Seed mới giữ dữ liệu cũ. Dùng CSDL thử nghiệm mới để tái hiện chính xác ví dụ bên dưới.
- [Kết quả đo HTTP và EXPLAIN ANALYZE trên bộ dữ liệu trước khi thống nhất lịch](../../../../../docs/cinemas-performance.md).

- Migration `202612160001_cinema_combos.cjs` tạo bảng combos. Seed `007_combos.cjs` cung cấp SOLO và DUO của rạp mẫu, giữ nguyên chỉnh sửa khi chạy lại.

- Migration `202612070002_cinemas_rooms_seats.cjs` tạo các bảng `cinemas`, `rooms` và `seats`.
- Seed `004_cinemas_demo.cjs` tạo rạp `DEMO-CINEMA` (`00000000-0000-4000-8000-000000000401`) và phòng `ROOM-01` (`00000000-0000-4000-8000-000000000501`). Phòng có 8 mục ghế gồm 3 thường, 3 VIP và 2 ghế đôi, tổng sức chứa 10. Chạy lại seed giữ nguyên ID và các chỉnh sửa đã lưu.
- Migration `202612070003_showtime_reporting.cjs` tạo bảng `showtimes` và view `cinema_report_showtimes`. Khóa ngoại dùng bảng `movies` từ migration của An.
- Seed `005_showtimes_reporting_demo.cjs` chạy sau seed phim và phòng để tạo ba suất đã hoàn tất. Chạy lại seed giữ nguyên các suất đã tạo.
- Chạy `npm test -- tests/cinemas.test.ts`. Đặt `CINEMAS_TEST_DATABASE_URL` trỏ đến PostgreSQL 17 dành cho kiểm thử để chạy ca tích hợp. Bộ test tạo rồi dọn một schema riêng. CI cấp sẵn database kiểm thử. Nếu biến chưa được đặt, lệnh chỉ chạy các ca không cần PostgreSQL.

### Kiểm tra tích hợp lịch chiếu và đặt chỗ

Dùng ngày mai theo giờ Việt Nam thay cho `YYYY-MM-DD` sau khi seed trên CSDL mới. Tất cả đường dẫn API dưới đây có tiền tố `/api/v1`.

1. An gọi `GET /showtimes?cinemaId=00000000-0000-4000-8000-000000000402&date=YYYY-MM-DD&format=IMAX&fromTime=17:00&toTime=22:00`. Kết quả có một suất 18:00 tại Thủ Đức. Dùng `movieId` để lọc theo phim và `id` để mở trang web `/showtimes/{id}/seats`.
2. Thái gọi `GET /showtimes/{id}/seat-layout` xem sơ đồ và `GET /showtimes/{id}/seats` xem trạng thái. Giá ghế A1 là 120.000đ, ghế VIP 150.000đ và ghế đôi 320.000đ cho cả cặp.
3. Gọi `GET /combos?cinemaId=00000000-0000-4000-8000-000000000402`. Giữ A1 bằng UUID ghế rồi tạo đơn với `holdId`, thông tin khách và `combos` gồm UUID của SOLO cùng số lượng 1. Tổng tiền Core trả về là 180.000đ. Cùng mã SOLO ở Đà Nẵng có UUID khác và giá 65.000đ.
4. Khi sửa suất nháp, Core tính lại giờ kết thúc. Với suất đã mở bán, lịch và sơ đồ ghế dùng thời lượng đã chốt kể cả khi thời lượng phim được sửa sau đó. Bộ lọc ngày dựa trên lúc bắt đầu, kể cả suất qua nửa đêm.

### Suất lịch sử cho báo cáo

| UUID suất                              | Phim         | Giờ Việt Nam     | Sức chứa khi mở bán |
| -------------------------------------- | ------------ | ---------------- | ------------------- |
| `00000000-0000-4000-8000-000000000701` | Mùa Hoa Đá   | 05/12/2026 14:00 | 10                  |
| `00000000-0000-4000-8000-000000000702` | Qua Tầng Mây | 05/12/2026 19:00 | 10                  |
| `00000000-0000-4000-8000-000000000703` | Mùa Hoa Đá   | 06/12/2026 14:00 | 10                  |
