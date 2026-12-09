# cinemas

Quản trị rạp tại `/admin/cinemas`, phòng tại `/admin/cinemas/:cinemaId/rooms` và sơ đồ ghế vật lý tại `/admin/rooms/:roomId/seats?cinemaId=…`.

- Chế độ xem trước dùng bộ UUID từ seed Core. Các thay đổi được giữ trong phiên đang mở và mất khi tải lại trang.
- Để thử với Core thật, chạy Core ở chế độ phát triển với `CINEMAS_DEV_TOKEN`. Trong Vite dev, mở **Nguồn dữ liệu** ở cuối trang và nhập token. Trình duyệt giữ token trong bộ nhớ và gọi Core qua proxy `/api` của Vite.
- Bản đồ ghế thể hiện sơ đồ vật lý theo phòng. Ghế đôi là một mục trên sơ đồ và tính hai chỗ trong sức chứa.
