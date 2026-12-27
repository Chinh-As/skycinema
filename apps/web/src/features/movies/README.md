# movies (Frontend)

Mô-đun **Phim, Thể loại & Lịch chiếu** (Đặng Quốc An — TV2), kết nối Core API qua `api/movies-api.ts` và `api/showtimes-api.ts`. Xem hợp đồng backend tại [services/core/src/modules/movies/README.md](../../../../../services/core/src/modules/movies/README.md).

## Các màn hình đã triển khai

### Khách hàng (`CustomerLayout`)

- `/` (`pages/home-page.tsx`): Trang chủ với phim nổi bật, tìm kiếm nhanh và điều hướng đặt vé.
- `/movies` (`pages/movies-page.tsx`): Danh sách phim đang chiếu/sắp chiếu, tìm kiếm không dấu theo tên phim, đạo diễn, diễn viên, chọn nhiều thể loại (`genre=a,b` trên URL), lọc theo rạp/ngày/định dạng/khung giờ trong bảng **Bộ lọc** (`movie-filters.tsx`), sắp xếp (`sort` trên URL), số phim trên từng tab. Thẻ phim là `movie-listing-card.tsx`; trang chủ vẫn dùng `movie-card.tsx`.
- Thẻ phim, phim nổi bật và trang chi tiết dùng `nextShowtime` của API (`next-showtime.ts`): có suất thì hiện suất gần nhất và nút "Đặt vé", chưa có thì hiện "Chưa có lịch chiếu" và nút "Chi tiết".
- `/movies/:movieId` (`pages/movie-detail-page.tsx`): Chi tiết phim (`movie-info.tsx`) và lịch chiếu theo suất (`movie-showtimes.tsx`). Phim sắp chiếu đã mở bán sớm vẫn hiện lịch chiếu và nút "Đặt vé"; chưa có suất thì báo "Chưa mở bán".
- `/showtimes` (`pages/showtimes-page.tsx`): Lịch chiếu công khai, nhóm theo phim hoặc rạp (`schedule-list.tsx`), lọc được theo phim (`movie` trên URL); ngày phim không chiếu hiện mờ (`isEmpty` của `date-strip.tsx`) và liên kết sang chọn ghế (`/showtimes/:showtimeId/seats`).
- Bộ lọc ngày, rạp, phim lấy từ `/movies/showtime-options`. Suất gần hết hoặc hết chỗ lấy từ `/movies/seat-availability`, ghép vào suất trong `showtimesApi.list()`; API này lỗi thì lịch chiếu vẫn hiện, chỉ thiếu nhãn.

### Tải dữ liệu bằng route loader

Loader khai báo trong `loaders.ts`, gắn vào route ở `router.tsx`, chạy song song với việc tải mã của trang.

| Route              | Loader              | Cách tải                                                                            |
| ------------------ | ------------------- | ----------------------------------------------------------------------------------- |
| `/`                | `homeLoader`        | Tải trước phim nổi bật và phim đang chiếu, không chờ                                |
| `/movies`          | `moviesLoader`      | Tải trước danh sách theo bộ lọc trên URL, không chờ                                 |
| `/movies/:movieId` | `movieDetailLoader` | Chờ có phim rồi mới mở trang, trang nhận bằng `useLoaderData`; tải trước lịch chiếu |
| `/showtimes`       | `showtimesLoader`   | Tải trước ngày chiếu và rạp, không chờ                                              |

- Loader và hook dùng chung `queryClient` (`lib/query-client.ts`) và query key, nên mỗi dữ liệu chỉ gọi API một lần. Truy vấn dùng ở cả hai nơi khai báo trong `queries.ts`.
- Không có phim thì loader ném `Response` 404. `ErrorBoundary` của `movie-detail-page.tsx` hiện "Không tìm thấy phim"; lỗi khác thì hiện nút "Thử lại" gọi `revalidate()`.
- Khách chuyển trang khi phim chưa tải xong thì request phim bị hủy.
- `revalidateOnPathChange`: đổi bộ lọc trên URL không chạy lại loader, phần lọc vẫn do `useQuery` lo.
- Mở thẳng trang chi tiết thì thấy khung chờ `MovieDetailFallback`; chuyển từ trang khác thì trang cũ được giữ lại và thanh `NavigationProgress` hiện ở mép trên sau 150 ms.

Kiểm thử: `npx vitest run tests/web/movie-loaders.test.tsx`.

### Quản trị (`AdminLayout`, yêu cầu đăng nhập `admin`)

- `/admin/movies` (`admin/admin-movies-page.tsx`): Quản lý phim (CRUD, trạng thái). Đổi nhãn tuổi và thứ tự nổi bật ngay trong bảng (`movie-quick-edit.tsx`); trước khi ngừng hoạt động có báo số suất và đơn đã thanh toán bị ảnh hưởng (`movie-impact.ts`); form cảnh báo phim trùng tên và hỏi lại trước khi đóng nếu chưa lưu. Lọc theo tình trạng (`condition`) và sắp xếp (`sort`) nằm trên URL.
- `/admin/genres` (`admin/admin-genres-page.tsx`): Quản lý thể loại; bấm số phim để mở danh sách phim của thể loại, lọc thể loại chưa có phim.
