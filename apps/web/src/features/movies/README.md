# movies (Frontend)

Mô-đun **Phim, Thể loại & Lịch chiếu** (Đặng Quốc An — TV2), kết nối Core API qua `api/movies-api.ts` và `api/showtimes-api.ts`. Xem hợp đồng backend tại [services/core/src/modules/movies/README.md](../../../../../services/core/src/modules/movies/README.md).

## Các màn hình đã triển khai

### Khách hàng (`CustomerLayout`)

- `/` (`pages/home-page.tsx`): Trang chủ với phim nổi bật, tìm kiếm nhanh và điều hướng đặt vé.
- `/movies` (`pages/movies-page.tsx`): Danh sách phim đang chiếu/sắp chiếu, tìm kiếm không dấu, lọc theo thể loại/rạp/ngày/định dạng/khung giờ.
- `/movies/:movieId` (`pages/movie-detail-page.tsx`): Chi tiết phim và lịch chiếu theo suất. Phim sắp chiếu đã mở bán sớm vẫn hiện lịch chiếu và nút "Đặt vé"; chưa có suất thì báo "Chưa mở bán".
- `/showtimes` (`pages/showtimes-page.tsx`): Lịch chiếu công khai và liên kết sang chọn ghế (`/showtimes/:showtimeId/seats`).

### Quản trị (`AdminLayout`, yêu cầu đăng nhập `admin`)

- `/admin/movies` (`admin/admin-movies-page.tsx`): Quản lý phim (CRUD, `featuredRank`, trạng thái).
- `/admin/genres` (`admin/admin-genres-page.tsx`): Quản lý thể loại phim.
