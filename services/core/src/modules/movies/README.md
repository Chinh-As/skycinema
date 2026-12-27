# movies

Mô-đun phim và thể loại của Core (TV2). Thiết kế bảng: [docs/database/movies.md](../../../../../docs/database/movies.md).
Schema zod dùng chung FE/BE: [packages/contracts/src/movies.ts](../../../../../packages/contracts/src/movies.ts).

## File

| File                   | Vai trò                                                                     |
| ---------------------- | --------------------------------------------------------------------------- |
| `movies.router.ts`     | Khai báo route, kiểm tra đầu vào bằng zod, phân quyền admin, đổi lỗi → JSON |
| `movies.repository.ts` | Truy vấn Knex (tìm kiếm, lọc, phân trang, thêm/sửa/xóa) và đổi dòng → DTO   |
| `movies.helpers.ts`    | Allowlist sắp xếp, escape `LIKE`, tạo slug, lớp lỗi `MovieError`            |
| `movies.openapi.ts`    | Đăng ký đường dẫn vào Swagger (`/docs`)                                     |

## API công khai (khách, không cần đăng nhập)

| Phương thức | Đường dẫn                          | Mô tả                                                                                               |
| ----------- | ---------------------------------- | --------------------------------------------------------------------------------------------------- |
| GET         | `/api/v1/movies`                   | Danh sách phim `active`, tìm không dấu, lọc, sắp xếp, phân trang                                    |
| GET         | `/api/v1/movies/featured`          | Phim nổi bật cho trang chủ theo `featuredRank`; chưa chọn phim nào thì trả tối đa 7 phim đang chiếu |
| GET         | `/api/v1/movies/suggestions?q=`    | Gợi ý autocomplete, tối đa 6 phim                                                                   |
| GET         | `/api/v1/movies/:movieId`          | Chi tiết phim `active` (nháp/ngừng → 404)                                                           |
| GET         | `/api/v1/movies/:movieId/related`  | Tối đa 4 phim cùng thể loại: có suất trước, rồi tới số thể loại chung                               |
| GET         | `/api/v1/movies/showtime-options`  | Ngày, rạp, phim đang có suất cho bộ lọc, khỏi tải toàn bộ lịch chiếu                                |
| GET         | `/api/v1/movies/seat-availability` | Suất sắp hết hoặc đã hết chỗ; lọc theo `cinemaId`, `movieId`, `date`                                |
| GET         | `/api/v1/genres`                   | Danh sách thể loại                                                                                  |

Tham số của `GET /api/v1/movies` (tham số lạ → 400):

| Tham số                                                                                                             | Giá trị                                                                                                                                                         | Mặc định                                           |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `releaseState`                                                                                                      | `now-showing` \| `coming-soon` (so ngày giờ Việt Nam)                                                                                                           | `now-showing`                                      |
| `q`                                                                                                                 | ≤ 100 ký tự, không phân biệt dấu/hoa thường. Tìm theo tên phim, tên gốc; từ 3 ký tự thì tìm thêm đầu từ trong tên đạo diễn, diễn viên. Khớp tên phim đứng trước |                                                    |
| `genreId`                                                                                                           | Một hoặc nhiều UUID thể loại, cách nhau bằng dấu phẩy (tối đa 20). Phim thuộc ít nhất một thể loại được giữ lại                                                 |                                                    |
| `cinemaId`, `date` (`YYYY-MM-DD`), `format` (`2D`/`3D`/`IMAX`), `timeSlot` (`morning`/`afternoon`/`evening`/`late`) | Chỉ giữ phim có một suất còn đặt được online khớp mọi điều kiện: đang mở bán, đủ giá, phòng có ghế khả dụng, rạp và phòng hoạt động, còn hơn 15 phút mới chiếu  |                                                    |
| `sort`                                                                                                              | `featured` \| `nextShowtime` \| `releaseDate` \| `-releaseDate` \| `title` \| `duration`                                                                        | `featured` (đang chiếu), `releaseDate` (sắp chiếu) |
| `page`, `pageSize`                                                                                                  | Số nguyên ≥ 1; `pageSize` ≤ 100                                                                                                                                 | 1, 12                                              |

Danh sách, phim nổi bật và chi tiết kèm `nextShowtime` (`id`, `startsAtIso`, `cinemaName`): suất gần nhất còn đặt được
online, tính trong phạm vi bộ lọc đang chọn; không có suất thì `null`. Khi không truyền `sort`, phim đang chiếu có suất
đứng trước phim chưa có suất. `sort=nextShowtime` xếp theo suất gần nhất khớp bộ lọc, phim chưa có suất đứng cuối; nếu có
`q` thì phim khớp tên vẫn đứng trước.

Danh sách, phim nổi bật và thể loại trả `Cache-Control: public, max-age=0, s-maxage=10, must-revalidate` kèm `ETag`: trình
duyệt luôn hỏi lại và nhận 304 nếu dữ liệu chưa đổi, CDN giữ bản chung tối đa 10 giây. Admin sửa phim thì khách thấy bản
mới ở lần tải sau, chậm nhất khoảng 10 giây khi đi qua CDN.

`GET /api/v1/showtimes` vẫn trả suất sẽ chiếu trong 15 phút tới với `onlineBookingClosed: true`; trang lịch chiếu hiện
"Ngừng bán online" và không cho chọn ghế. Bộ lọc phim bỏ qua các suất này.

`GET /api/v1/movies/seat-availability` (`movie-showtimes.repository.ts`) chỉ đọc bảng đặt chỗ, không giữ hay nhả ghế:

- Chỉ trả suất cần báo. Suất không có trong kết quả là còn nhiều chỗ.
- `sold-out`: mọi ghế khả dụng đã thuộc đơn `confirmed`. Ghế đang giữ có thể được nhả nên chưa tính là hết.
- `low`: còn tối đa 10% số chỗ (`LOW_SEATS_RATIO`, làm tròn lên). Ghế đang giữ hoặc chờ thanh toán còn hạn tính là đã có
  người; ghế đôi tính 2 chỗ; ghế bảo trì không tính.
- `nextShowtime` ưu tiên suất chưa bán hết.

## API quản trị (`Authorization: Bearer <JWT>`, vai trò `admin`)

| Phương thức        | Đường dẫn                       | Lỗi riêng                                                                                  |
| ------------------ | ------------------------------- | ------------------------------------------------------------------------------------------ |
| GET, POST          | `/api/v1/admin/movies`          | 400 `GENRE_NOT_FOUND`                                                                      |
| GET, PATCH, DELETE | `/api/v1/admin/movies/:movieId` | 404 `MOVIE_NOT_FOUND`, 409 `MOVIE_HAS_SHOWTIMES` (xóa), 409 `RELEASE_AFTER_SHOWTIME` (sửa) |
| GET, POST          | `/api/v1/admin/genres`          | 409 `GENRE_EXISTS`                                                                         |
| PATCH, DELETE      | `/api/v1/admin/genres/:genreId` | 404 `GENRE_NOT_FOUND`, 409 `GENRE_IN_USE`                                                  |

Thiếu token → 401 `UNAUTHORIZED`; không phải admin → 403 `FORBIDDEN`; dữ liệu sai → 400 `VALIDATION_ERROR`
(`details.issues` chỉ ra trường lỗi). Phim đã có suất chiếu không xóa được: chuyển `status` sang `inactive`.

- Danh sách phim nhận `q` (chỉ tên phim), `genreId`, `status`, `condition` (`now-showing`, `coming-soon`, `no-showtimes`,
  `featured`, `missing-media`) và `sort` (`created`, `-releaseDate`, `title`, `featured`).
- `PATCH` chỉ cần gửi trường muốn đổi, ví dụ `{ "ageRating": "T13" }` hoặc `{ "featuredRank": null }`.
- Phim quản trị kèm `upcomingShowtimeCount` (suất đang mở bán, chưa chiếu) và `upcomingBookingCount` (đơn đã thanh toán của
  các suất đó) để cảnh báo trước khi ngừng hoạt động. Ngừng hoạt động không sửa suất hay đơn vé.
- Không dời `releaseDate` ra sau suất chưa hủy sớm nhất (giờ Việt Nam). Core khóa dòng phim trong transaction nên không
  lệch với lúc rạp đang xếp suất mới.
- `trailerUrl` chỉ nhận link một video YouTube hoặc file `.mp4`, `.webm`, `.ogv`. Trùng tên phim không bị chặn, giao diện
  chỉ cảnh báo.

## Kiểm thử

```bash
npx vitest run tests/movies-contracts.test.ts            # unit, không cần DB
MOVIES_TEST_DATABASE_URL=postgresql://user:pass@localhost:5432/test_db npx vitest run tests/movies.test.ts tests/shared-showtimes-seed.test.ts
npx playwright test tests/e2e/movies-showtimes-smoke.spec.ts   # cần `docker compose up --build -d --wait`
```

Bộ test API tạo schema tạm `movies_test_<uuid>`, chạy migration + seed 003/004/006, xong thì xóa schema. Khi có
`REQUIRE_PG_TESTS=1` (CI), thiếu `MOVIES_TEST_DATABASE_URL` sẽ báo lỗi thay vì bỏ qua test. Smoke test chạy trên
dữ liệu của seed 009: lọc phim và suất chiếu theo rạp, ngày, định dạng, khung giờ rồi mở sơ đồ ghế.
