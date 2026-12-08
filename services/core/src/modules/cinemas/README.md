# cinemas

Backend cho cụm rạp, phòng chiếu, sơ đồ ghế vật lý và dữ liệu suất chiếu phục vụ đặt chỗ và báo cáo. [Tài liệu CSDL](../../../../../docs/database/cinemas.md) có ERD, truy vấn lấp đầy mẫu và hợp đồng tích hợp.

## Chạy local

1. Khởi động PostgreSQL Core, ví dụ `docker compose up -d core-db`.
2. Tạo `services/core/.env` từ mẫu nếu chưa có. Để thử API qua Swagger hoặc HTTP, đặt `NODE_ENV=development` và tạo giá trị riêng cho `CINEMAS_DEV_TOKEN` bằng `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
3. Từ thư mục gốc chạy `npm run db:migrate -w @skycinema/core`, `npm run db:seed -w @skycinema/core`, rồi `npm run dev -w @skycinema/core`.
4. Mở Swagger tại `http://localhost:3001/docs`. Chọn **Authorize** rồi nhập token local, hoặc gửi header `Authorization: Bearer <token local>`.

Token này chỉ dùng để thử quản trị khi Core chạy chế độ development. Core mặc định trả 503 cho nhóm route này ở production. Khi ghép mô-đun tài khoản, hãy truyền middleware phân quyền quản trị vào `createApp({ authorizeCinemas })` và kiểm tra phạm vi rạp cho các thao tác được giao cho manager trước khi mở endpoint.

## API tuần 1

Các đường dẫn tương đối với `/api/v1/cinemas`.

| Method     | Đường dẫn                          | Hành động                                                               |
| ---------- | ---------------------------------- | ----------------------------------------------------------------------- |
| GET        | `/`                                | Liệt kê rạp theo mã.                                                    |
| POST       | `/`                                | Tạo rạp với `code`, `name`, `address` và `isActive` tùy chọn.           |
| GET, PATCH | `/{cinemaId}`                      | Xem hoặc sửa các trường của rạp.                                        |
| GET, POST  | `/{cinemaId}/rooms`                | Liệt kê phòng hoặc tạo phòng với `code`, `name` và `isActive` tùy chọn. |
| GET, PATCH | `/{cinemaId}/rooms/{roomId}`       | Xem hoặc sửa các trường của phòng thuộc rạp.                            |
| GET        | `/{cinemaId}/rooms/{roomId}/seats` | Lấy sơ đồ ghế vật lý của đúng phòng và rạp.                             |

API danh sách dùng `page` (mặc định 1), `pageSize` (mặc định 20, tối đa 100) và trả `{ data, pagination: { page, pageSize, total } }`. POST trả 201 và header `Location`. PATCH cần ít nhất một trường cho phép. Dữ liệu sai trả 400, thiếu quyền truy cập local trả 401, không tìm thấy trả 404, mã bị trùng trả 409.

## Tích hợp đặt chỗ

`GET /api/v1/showtimes/{showtimeId}/seat-layout` cấp UUID suất, UUID ghế và giá theo suất cho mô-đun đặt chỗ. Ví dụ chạy local với suất mở bán từ seed `006`.

```text
http://localhost:3001/api/v1/showtimes/00000000-0000-4000-8000-000000000704/seat-layout
```

Đặt `CINEMAS_API_BASE_URL=http://localhost:3001` ở tiến trình đặt chỗ và dùng nguyên UUID tìm được trong phản hồi khi gọi API giữ ghế. Ghế đôi có một UUID, `seatCount: 2` và giá cho cả cặp. Seed `006` cấp ngày tương lai trong lần tạo suất mẫu đầu tiên và giữ nguyên dữ liệu khi chạy lại.

## Dữ liệu và kiểm thử

- Migration `202612070002_cinemas_rooms_seats.cjs` tạo các bảng `cinemas`, `rooms` và `seats`.
- Seed `004_cinemas_demo.cjs` tạo rạp `DEMO-CINEMA` (`00000000-0000-4000-8000-000000000401`) và phòng `ROOM-01` (`00000000-0000-4000-8000-000000000501`). Phòng có 8 mục ghế gồm 3 thường, 3 VIP và 2 ghế đôi, tổng sức chứa 10. Chạy lại seed giữ nguyên ID và các chỉnh sửa đã lưu.
- Migration `202612070003_showtime_reporting.cjs` tạo bảng `showtimes` và view `cinema_report_showtimes`. Khóa ngoại dùng bảng `movies` từ migration của An.
- Seed `005_showtimes_reporting_demo.cjs` chạy sau seed phim và phòng để tạo ba suất đã hoàn tất. Chạy lại seed giữ nguyên các suất đã tạo.
- Chạy `npm test -- tests/cinemas.test.ts`. Đặt `CINEMAS_TEST_DATABASE_URL` trỏ đến PostgreSQL 17 dành cho kiểm thử để chạy ca tích hợp. Bộ test tạo rồi dọn một schema riêng. CI cấp sẵn database kiểm thử. Nếu biến chưa được đặt, lệnh chỉ chạy ca kiểm tra quyền truy cập và OpenAPI.

| UUID suất                              | Phim         | Giờ Việt Nam     | Sức chứa khi mở bán |
| -------------------------------------- | ------------ | ---------------- | ------------------- |
| `00000000-0000-4000-8000-000000000701` | Mùa Hoa Đá   | 05/12/2026 14:00 | 10                  |
| `00000000-0000-4000-8000-000000000702` | Qua Tầng Mây | 05/12/2026 19:00 | 10                  |
| `00000000-0000-4000-8000-000000000703` | Mùa Hoa Đá   | 06/12/2026 14:00 | 10                  |
