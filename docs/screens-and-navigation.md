# SkyCinema — Brief dựng màn hình, điều hướng và hiệu ứng

Mục tiêu: thay các trang trống bằng giao diện mẫu có nội dung, đủ để bấm thử luồng và để thành viên tiếp tục tích hợp API. Đọc cùng [quy tắc giao diện](design.md).

**Trạng thái:** đây là thiết kế cần triển khai, không phải mô tả các chức năng đã hoạt động. Đợt cập nhật tài liệu này không sửa router hoặc tạo màn hình. Leader có thể dựng giao diện bằng fixture; chủ mô-đun vẫn sở hữu logic nghiệp vụ và được cập nhật UI sau review.

## 1. Khung hiện có và những gì cần thay

- Trang `/` hiện là bảng dẫn tới 5 mô-đun: `/login`, `/movies`, `/admin/cinemas`, `/bookings`, `/payments`.
- Các trang đó chủ yếu dùng `pages/placeholder.tsx`; `/admin` có layout riêng nhưng chưa có bảo vệ đăng nhập.
- Khi dựng giao diện, chuyển `/` thành trang chủ xem phim; bỏ các thẻ “Không gian triển khai của thành viên”, nút kiểm tra API và nội dung kỹ thuật khỏi trải nghiệm khách hàng.
- Giữ theme/layout, viết trang trong `apps/web/src/features/<mô-đun>/` và gắn route riêng. Không tạo thêm một frontend hoặc header/footer cho mỗi người.
- Route đánh dấu **Có khung** chỉ có địa chỉ trong router, không có nghĩa màn hình đã hoàn chỉnh; **Thêm** là route được đề xuất trong brief này.

## 2. Header, footer và menu

| Vị trí/nút                                | Đích hoặc hành động                                          | Quy tắc                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Logo SkyCinema                            | `/`                                                          | Mọi trang khách đều quay được về trang chủ                                                   |
| Phim                                      | `/movies`                                                    | Mục đang chọn có nền xanh nhạt hoặc gạch chân, kèm trạng thái active                         |
| Lịch chiếu                                | `/showtimes` — thêm                                          | Có lọc rạp/ngày/định dạng/khung giờ                                                          |
| Tra cứu vé                                | `/lookup` — thêm                                             | Guest tra cứu bằng mã đặt chỗ và email                                                       |
| Đăng nhập                                 | `/login`                                                     | Khách chưa đăng nhập                                                                         |
| Đăng ký                                   | `/register`                                                  | Nút phụ, không cạnh tranh với hành động đặt vé                                               |
| Avatar/tên sau đăng nhập                  | Mở menu: hồ sơ `/profile`, vé của tôi `/bookings`, đăng xuất | Đăng xuất là action; demo không tạo phiên thật                                               |
| Quản trị/Vận hành                         | `/admin`                                                     | Trong sản phẩm thật chỉ hiện với admin/manager/staff; bản mẫu có menu xem trước riêng ghi rõ |
| Footer “Phim”, “Lịch chiếu”, “Tra cứu vé” | Các route tương ứng ở trên                                   | Kèm danh sách rạp, thông tin đồ án, 5 thành viên, nguồn TMDB; không thêm hotline/địa chỉ giả |
| Nút trợ lý nổi góc phải                   | Mở panel chatbot, không chuyển trang                         | Panel có đóng, câu hỏi mẫu, trạng thái trả lời; câu trả lời demo được ghi rõ                 |

Header sáng, logo bên trái; desktop menu bên phải. Mobile nút menu mở drawer, đóng khi chọn mục; Escape/overlay đóng và trả focus về nút mở. Không có hai lớp menu mở chồng nhau.

## 3. Màn hình khách hàng và tài khoản

### 3.1. Trang chủ `/` — An, có khung

- Hero tràn viền với slogan “Mỗi bộ phim, một bầu trời”, nút **Đặt vé nhanh** cuộn tới form trong trang và nút **Xem lịch chiếu** đến `/showtimes`.
- Vòng poster phim nổi bật, bên dưới là thanh thông tin của phim đang đứng giữa: thể loại, mô tả ngắn, suất gần nhất (bấm vào đến trang chọn ghế) hoặc ngày khởi chiếu, nút **Đặt vé** đến `/movies/:movieId#showtimes`.
- Nút **Xem trailer** mở Dialog video; phim chưa có trailer thì ẩn nút, không trỏ video rỗng. Video chỉ chạy sau thao tác người dùng và dừng khi đóng.
- Thanh đặt nhanh: rạp → phim → suất; nút **Chọn ghế** đến `/showtimes/:showtimeId/seats` khi đã chọn đủ.
- Hai tab **Đang chiếu / Sắp chiếu**, khoảng 6–8 card mẫu; card có poster, tuổi phân loại, tên, thời lượng, định dạng.
- Bấm poster/tên hoặc **Chi tiết** đến `/movies/:movieId`; nút **Đặt vé** đến phần lịch chiếu của phim. Phim sắp chiếu chưa mở bán chỉ có chi tiết/trailer, không tạo suất giả.
- Nút **Xem tất cả** đến `/movies`. Có section rạp/ưu đãi chỉ khi nhóm có nội dung; không tạo trang ưu đãi chưa định nghĩa.

### 3.2. Danh sách phim `/movies` — An, có khung

- Ô tìm theo tên phim, đạo diễn, diễn viên có autocomplete, tab đang/sắp chiếu kèm số phim, ô **Sắp xếp** (suất gần nhất, mới khởi chiếu, tên, thời lượng).
- Thể loại là các chip chọn được nhiều mục, phim thuộc một trong các thể loại đã chọn đều hiện; chip ít dùng nằm trong **Thêm**.
- Nút **Bộ lọc** mở bảng rạp/ngày/định dạng/khung giờ, bấm **Áp dụng** mới lọc. Điều kiện đang dùng hiện thành chip bỏ được từng cái, kèm **Xóa tất cả**. Tab Sắp chiếu không lọc theo suất.
- Card có poster, tuổi phân loại, tên, thể loại, thời lượng, suất gần nhất, nút trailer và **Đặt vé** hoặc **Chi tiết**.
- Grid poster 2 cột mobile nếu đủ chỗ, tăng dần ở tablet/desktop; phân trang phía dưới. Autocomplete là danh sách chọn được bằng bàn phím.
- Chọn gợi ý hoặc card đến `/movies/:movieId`; đặt vé đến phần lịch chiếu của phim.
- Bộ lọc lưu trên query string để refresh/back không mất ngữ cảnh, ví dụ `/movies?cinema=demo-cinema-01&date=2026-12-20` trong fixture. Không dùng query string để cấp quyền hoặc xác nhận thanh toán.
- Không kết quả: minh họa nhẹ, nội dung “Chưa tìm thấy phim phù hợp” và **Xóa bộ lọc**; lỗi API: **Thử lại**.

### 3.3. Chi tiết phim `/movies/:id` — An, có khung

- Poster, tên, phân loại tuổi, thể loại, thời lượng, ngày khởi chiếu, mô tả, đạo diễn, diễn viên và trailer trên nền ảnh ngang của phim; chưa có đạo diễn, diễn viên thì ẩn dòng đó.
- Mô tả dài thu còn 4 dòng, diễn viên còn 3 người; một nút **Xem thêm** mở cả hai.
- Cuối trang có tối đa 4 phim cùng thể loại; không có thì ẩn mục này.
- Dưới nhãn tuổi có câu giải thích; có tên gốc nếu khác tên phim; bấm thể loại đến `/movies` đã lọc sẵn.
- Section `id="showtimes"`: chọn ngày/rạp/định dạng, nhóm các giờ chiếu theo rạp; mỗi nút giờ có giờ kết thúc dự kiến/phòng/định dạng/giá từ nếu có dữ liệu. Ngày phim không có suất hiện mờ.
- **Chọn ghế** hoặc nút giờ chiếu đến `/showtimes/:showtimeId/seats`; hết bán/hết chỗ thì disable và có nhãn; còn tối đa 10% chỗ thì có nhãn "Sắp hết chỗ".
- **Quay lại danh sách** đến `/movies` và giữ bộ lọc nếu đi từ danh sách. ID không tồn tại có thông báo, không render trang trắng.
- Nút **Chia sẻ**: điện thoại mở bảng chia sẻ của máy, máy tính chép link `/share/movies/:id`; không chép được thì hiện link để tự chép.

### 3.3b. Trang chia sẻ phim `/share/movies/:id` — An, SSR

- Core dựng sẵn HTML, có thẻ Open Graph để mạng xã hội hiện tên phim, mô tả, ảnh.
- Giao diện giống trang chi tiết: nền trời, header, footer, công tắc Ban ngày/Ban đêm. Các tab, **Đăng nhập**, **Đăng ký** đều đưa về trang tương ứng của web.
- Trang không đọc phiên đăng nhập nên không hiện tên tài khoản; không có trợ lý Mây và bộ lọc rạp/định dạng.
- Có thông tin phim, trailer và lịch chiếu chọn theo ngày, nhóm theo rạp; bấm giờ chiếu đến `/showtimes/:showtimeId/seats`, **Xem chi tiết** đến `/movies/:id`.
- Công tắc Ban ngày/Ban đêm dùng chung lựa chọn với web. Tắt JavaScript vẫn đọc và bấm được.

### 3.4. Lịch chiếu `/showtimes` — An hiển thị, Việt cung cấp dữ liệu; thêm

- Bộ lọc giống yêu cầu đề, thêm lọc theo phim; nhóm suất theo phim hoặc rạp, hiển thị poster/tên/ngày/giờ/định dạng. Poster rộng 96, 136, 176px (điện thoại, máy tính bảng, máy tính) khi nhóm theo phim; 80, 96, 112px khi nhóm theo rạp.
- Tên phim đến chi tiết; nút giờ đến trang chọn ghế. Có empty/loading/error state.
- UI do An sở hữu; không tạo logic sửa lịch hoặc bảng suất thứ hai ở mô-đun phim.

### 3.5. Tài khoản — Nhật

| Route                     | Nội dung                                                                      | Nút và đích                                                                                                                            |
| ------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `/login` — có khung       | Email, mật khẩu, hiện/ẩn mật khẩu, lỗi trường, Google Login                   | Đăng nhập: action, thành công về route nội bộ hợp lệ từ `returnTo` hoặc `/`; Đăng ký → `/register`; Quên mật khẩu → `/forgot-password` |
| `/register` — có khung    | Họ tên, email, mật khẩu/xác nhận, thông tin điều khoản thật khi nhóm chuẩn bị | Đăng ký: action; thành công đến `/verify-email` trạng thái chờ xác thực; Đã có tài khoản → `/login`                                    |
| `/verify-email` — thêm    | Chờ xác thực, thành công, token lỗi/hết hạn; gửi lại có bộ đếm                | Gửi lại: action; Sau xác thực → `/login`                                                                                               |
| `/forgot-password` — thêm | Email và thông báo phản hồi chung tránh lộ tài khoản có tồn tại               | Gửi hướng dẫn: action; Quay lại → `/login`                                                                                             |
| `/reset-password` — thêm  | Mật khẩu mới/xác nhận; trạng thái token hợp lệ/lỗi                            | Lưu: action; thành công → `/login`; token lỗi → `/forgot-password`                                                                     |
| `/profile` — có khung     | Họ tên, email, form chỉnh sửa, mục đổi mật khẩu và liên kết Google            | Lưu/Đổi mật khẩu: action; Vé của tôi → `/bookings`; liên kết Google cần xác minh tài khoản                                             |

- Google là action bắt đầu luồng OAuth backend, không phải link thẳng vào trang quản trị. Chưa tích hợp thì hiển thị trạng thái chưa sẵn sàng.
- Nút hiện/ẩn mật khẩu không submit form. Mật khẩu demo không dùng thông tin cá nhân thật.
- `returnTo` chỉ chấp nhận đường dẫn nội bộ đã kiểm tra; guest đặt vé không bị ép đăng nhập.

## 4. Luồng đặt vé và tra cứu — Thái; thanh toán do Chính

Luồng chuẩn: `/movies/:id` → `/showtimes/:showtimeId/seats` → `/checkout/:bookingId` → `/payments?bookingId=…` → `/payments/result?paymentId=…` → `/bookings/:bookingId`.

Các ID trên là một luồng fixture thống nhất khi dựng mẫu. Với API thật, bookingId chỉ được tạo sau khi server giữ ghế/tạo đặt chỗ thành công; không dùng fixture để xác nhận giao dịch thật.

### 4.1. Chọn ghế `/showtimes/:showtimeId/seats` — thêm

- Thanh bước, thông tin phim/suất/rạp/phòng; sơ đồ màn hình rạp, hàng ghế thường/VIP/đôi; chú giải trạng thái.
- Sidebar hoặc panel dưới mobile: ghế đang chọn, số lượng, tiền tạm tính, bộ đếm giữ ghế nếu server đã cấp hạn.
- Chọn/bỏ chọn có phản hồi trực quan; ghế bán/ghế người khác giữ không chọn được. Cặp ghế đôi chọn cùng nhau; giới hạn 8 chỗ.
- **Tiếp tục** chỉ bật khi có ghế hợp lệ; action giữ ghế/tạo đặt chỗ thành công mới chuyển `/checkout/:bookingId`. Fixture mô phỏng rõ ràng, chưa gọi API thật.
- **Đổi suất** quay về `/movies/:movieId#showtimes`; nếu đã có giữ ghế, xác nhận giải phóng theo hợp đồng backend trước khi đổi.
- Ghế xung đột hoặc hết hạn: thông báo, cập nhật snapshot, không chuyển tiếp như thành công.

### 4.2. Combo và checkout `/checkout/:bookingId` — thêm

- Danh sách combo có ảnh/tên/giá và nút tăng/giảm; cho phép bỏ qua combo.
- Form họ tên/email/thông tin liên hệ theo hợp đồng API; customer điền sẵn, guest tự nhập.
- Tóm tắt phim/rạp/suất/ghế/combo, tiền từng khoản/tổng và hạn giữ; định dạng VND.
- **Quay lại chọn ghế** về route seats của cùng suất, giữ ngữ cảnh; thao tác thay đổi ghế phải cập nhật qua backend khi tích hợp.
- **Thanh toán** validate form, lưu thông tin/tính lại giá phía server, tạo giao dịch rồi đến `/payments?bookingId=…`. Loading chặn double-submit.
- Đơn hết hạn: CTA **Chọn lại ghế** đến seats; không cho thanh toán tiếp. Thay ID trên URL không được lộ dữ liệu đơn khác.

### 4.3. Thanh toán `/payments` — Chính, có khung

- Có bookingId: tóm tắt đơn/số tiền, mã giao dịch, hạn còn lại, nhãn **Thanh toán giả lập**.
- Bản demo có **Giả lập thành công / Giả lập thất bại**; cả hai chỉ tạo kết quả fixture rõ ràng hoặc gọi backend giả lập khi đã tích hợp.
- **Hủy thanh toán** mở xác nhận; xử lý giao dịch/đặt chỗ theo chính sách rồi về chi tiết đơn. Không tự báo đơn đã hủy chỉ do quay lại trình duyệt.
- Thiếu bookingId: màn hình “Chưa chọn đặt chỗ”, nút **Tìm phim** → `/movies`; không để trống hoặc tạo giao dịch ngẫu nhiên.

### 4.4. Kết quả `/payments/result` — Chính, có khung

- Ba trạng thái: đang xác minh, thành công, thất bại/hết hạn; dùng icon + chữ, không chỉ màu.
- Xác minh bằng paymentId với backend; query `success=true` không có giá trị xác nhận. Bản fixture phải ghi “Kết quả mô phỏng”.
- Thành công: **Xem vé** → `/bookings/:bookingId`, **Về trang chủ** → `/`.
- Thất bại: **Thử thanh toán lại** về `/payments?bookingId=…` chỉ khi server cho phép; hết hạn: **Chọn lại ghế** về seats.
- Email đang gửi/lỗi gửi có thông báo riêng; không biến thanh toán thành thất bại do gửi mail lỗi.

### 4.5. Lịch sử `/bookings` — Thái, có khung

- Customer: tab sắp tới/lịch sử, card có phim/rạp/suất/ghế/tổng/trạng thái, phân trang.
- **Chi tiết** → `/bookings/:id`; **Đặt vé mới** → `/movies`.
- Guest: hướng dẫn **Tra cứu vé** → `/lookup`, **Đăng nhập** → `/login?returnTo=/bookings`. Không bắt guest đăng nhập để lấy vé đã mua.

### 4.6. Tra cứu `/lookup` — Thái, thêm

- Form mã đặt chỗ + email; nút **Tra cứu** là action, có lỗi chung/rate limit.
- Kết quả tối thiểu được che dữ liệu cá nhân; **Xem chi tiết** đến `/bookings/:id` sau khi có quyền guest hợp lệ từ backend.
- Email/mã hoặc token truy cập guest không đưa vào query string của link điều hướng; để backend thiết kế cơ chế xác minh phù hợp. ID đơn đơn thuần không cấp quyền.

### 4.7. Chi tiết vé `/bookings/:id` — Thái, có khung

- Mã đặt chỗ/trạng thái, vé QR khi đã xác nhận, mã vé dạng chữ, phim/rạp/phòng/ngày/giờ/ghế/combo và tổng tiền.
- Chưa thanh toán: **Thanh toán** đến trang payment nếu còn hạn; đã hủy/hết hạn thì không hiện QR hợp lệ.
- **Hủy đặt chỗ** chỉ hiện khi phù hợp chính sách; Dialog nêu vé, tiền hoàn giả lập, điều kiện và nút **Xác nhận hủy**. Kết quả phải lấy từ server.
- **Về lịch sử** → `/bookings` cho customer hoặc **Tra cứu vé khác** → `/lookup` cho guest.
- Bản mẫu có thể có QR chứa mã fixture vô hại và nhãn “Vé mẫu — không có giá trị”; không tạo vé nhìn như xác thực thật.

## 5. Quản trị và vận hành

Các trang bảng dùng cùng mẫu: breadcrumb/tiêu đề → nút chính → tìm kiếm/bộ lọc → bảng → phân trang. **Thêm/Sửa** mở Dialog hoặc drawer cùng trang để không sinh route không cần thiết; chi tiết phức tạp có route riêng bên dưới.

| Route / chủ sở hữu                                   | Nội dung cần dựng                                               | Nút và hành động                                                                                                                             |
| ---------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin` — leader                                    | Trang chào, vai trò/phạm vi rạp; các card lối tắt theo quyền    | Người dùng → users; Phim → movies; Rạp → cinemas; Suất → showtimes; Đặt chỗ → bookings; Báo cáo → reports; staff ưu tiên check-in            |
| `/admin/users` — Nhật; có khung                      | Tên/email/vai trò/cụm rạp/trạng thái; lọc vai trò/trạng thái    | Thêm/Sửa/Gán quyền mở form; Khóa mở xác nhận; không cho manager tự nâng quyền                                                                |
| `/admin/movies` — An; có khung                       | Poster/tên/thể loại/thời lượng/trạng thái                       | Thêm/Sửa mở form; Xem trước → `/movies/:id`; Ngừng hoạt động xác nhận và tuân thủ ràng buộc                                                  |
| `/admin/genres` — An; thêm                           | Danh sách thể loại và số phim                                   | Thêm/Sửa cùng trang; xóa có kiểm tra đang được dùng                                                                                          |
| `/admin/cinemas` — Việt; có khung                    | Rạp/địa chỉ/trạng thái                                          | Thêm/Sửa; **Phòng chiếu** → `/admin/cinemas/:cinemaId/rooms`                                                                                 |
| `/admin/cinemas/:cinemaId/rooms` — Việt; thêm        | Phòng/sức chứa/loại phòng/trạng thái                            | Thêm/Sửa; **Sơ đồ ghế** → `/admin/rooms/:roomId/seats`                                                                                       |
| `/admin/rooms/:roomId/seats` — Việt; thêm            | Hàng/cột/loại ghế, preview và tổng sức chứa                     | Thêm hàng/Đổi loại/Lưu là action; quay lại danh sách phòng; cảnh báo phòng đã có lịch/đặt chỗ                                                |
| `/admin/showtimes` — Việt; thêm                      | Phim/rạp/phòng/giờ/định dạng/trạng thái                         | Thêm/Sửa; Mở bán/Bắt đầu/Kết thúc có xác nhận; **Khán giả** → `/admin/showtimes/:showtimeId/audience`                                        |
| `/admin/pricing` — Việt; thêm                        | Giá cơ sở theo suất, phụ thu loại ghế                           | Thêm/Sửa; xem tổng giá mẫu, không đổi giá bản chụp đơn cũ                                                                                    |
| `/admin/combos` — Việt; thêm                         | Ảnh/tên/mô tả/giá/trạng thái                                    | Thêm/Sửa/Ngừng bán; chưa thêm tồn kho nếu chưa thống nhất phạm vi                                                                            |
| `/admin/bookings` — Thái; có khung                   | Mã đặt chỗ/phim/suất/khách đã che/tổng/trạng thái               | Lọc/tìm; **Chi tiết** mở drawer qua API có quyền vận hành; Hủy chỉ khi đủ quyền/điều kiện                                                    |
| `/admin/showtimes/:showtimeId/audience` — Thái; thêm | Khán giả, ghế, mã vé và trạng thái check-in của suất            | Tìm/lọc; **Soát vé** → `/admin/check-in?showtimeId=…`                                                                                        |
| `/admin/check-in` — Thái; thêm                       | Nhập mã vé, chọn suất/phạm vi rạp; quét QR nếu có hỗ trợ        | **Kiểm tra** chỉ xem kết quả; **Xác nhận check-in** là action riêng; hiển thị vé đã dùng/sai suất/sai rạp. Không tự bật camera trước khi bấm |
| `/admin/reports` — Chính; có khung                   | 3 KPI doanh thu/vé bán/lấp đầy, biểu đồ theo thời gian/phim/rạp | Lọc ngày/rạp/phim, **Áp dụng**, **Đặt lại**; biểu đồ có legend/tooltip; chưa thêm nút xuất file nếu không làm chức năng đó                   |

- Sidebar nhóm “Nội dung”, “Rạp & suất”, “Vận hành”, “Báo cáo”, “Người dùng”; active state khớp route, nhóm có thể thu gọn.
- Admin xem toàn hệ thống, manager chỉ rạp mình, staff chủ yếu danh sách khán giả/check-in; quyền phải được backend kiểm tra.
- Bản xem trước dùng **Chế độ giao diện mẫu** với fixture, không giả lập đăng nhập bằng cách cấp quyền thật từ localStorage.
- Nếu chưa kết nối API, form có thể sửa fixture tạm và hiện “Đã cập nhật dữ liệu mẫu trong phiên xem trước”; không hiện “Đã lưu hệ thống” sai sự thật.
- Trực tiếp mở route sâu phải có dữ liệu fixture mặc định hoặc lỗi có CTA; không phụ thuộc bắt buộc phải bấm từ trang trước.

## 6. Hiệu ứng cụ thể

| Thành phần    | Hiệu ứng mong muốn                                                                    | Giới hạn                                                                                     |
| ------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Button/link   | Đổi nền/viền 150–180ms, focus ring rõ                                                 | Không nảy liên tục hoặc đổi kích thước làm xô nội dung                                       |
| Card phim     | Hover nâng tối đa 4px, bóng nhẹ; ảnh scale tối đa 1.03 trong khung crop               | Focus có trạng thái tương đương; không cần hover để thấy nút quan trọng                      |
| Trang mới     | Fade-in và translateY từ 8px về 0 trong 180–220ms                                     | Không delay tuần tự mọi hàng; reset scroll khi đến trang mới, không reset khi chỉ đổi filter |
| Hero/trailer  | Một hero tĩnh ưu tiên; nếu carousel có nút trước/sau và pause                         | Không autoplay video/audio; không bắt buộc carousel hoặc hiệu ứng phức tạp                   |
| Tab/bộ lọc    | Active nền xanh nhạt, chuyển màu 150ms; giữ khung nội dung khi tải                    | Tìm autocomplete debounce khoảng 300ms; không gửi request mỗi phím nếu không cần             |
| Dialog/drawer | Overlay fade 150ms, panel scale 0.98→1 hoặc slide 12px trong 180ms                    | Focus trap, Escape, khôi phục focus; confirm hủy không tự dismiss khi chưa xử lý xong        |
| Ghế           | Chuyển màu 120–150ms khi chọn, kèm dấu tick; ghế vừa đổi trạng thái có highlight ngắn | Không nhấp nháy lặp; không dùng animation thay phản hồi xung đột từ server                   |
| Loading       | Skeleton cố định đúng vùng card/bảng, shimmer nhẹ nếu chưa giảm motion                | Mẫu demo có thể chọn trạng thái rõ ràng; không giả delay API khắp ứng dụng                   |
| Toast         | Fade/slide nhẹ 150–180ms, thông báo thường tự đóng khoảng 4s                          | Lỗi cần xử lý/hoàn tiền không chỉ xuất hiện trong toast rồi biến mất                         |
| Biểu đồ       | Fade/draw một lần tối đa 300ms khi tải dữ liệu                                        | Không chạy số tiền tăng dần dễ hiểu nhầm doanh thu realtime                                  |
| Chatbot       | Panel hiện 180ms, có trạng thái đang trả lời và hủy/thử lại                           | Không nói đã đặt vé; câu trả lời mẫu không giả làm dữ liệu thật                              |

Toàn bộ hiệu ứng tôn trọng `prefers-reduced-motion`: bỏ transform/scale/shimmer và chuyển trạng thái tức thời hoặc fade ngắn. Không thêm thư viện animation chỉ để làm các hiệu ứng CSS đơn giản này.

## 7. Dữ liệu mẫu để dựng UI không trống

- Tạo fixture dùng chung cho UI trong `apps/web/src/mocks/` (thư mục **chưa có**, tạo khi thực hiện UI): phim, rạp/phòng/suất/ghế, combo, đơn/vé mẫu và báo cáo mẫu.
- Dùng cùng ID xuyên các trang, ví dụ `demo-movie-01`, `demo-showtime-01`, `demo-booking-01`, `demo-payment-01`; không để nút dẫn tới một ID không có dữ liệu.
- Có khoảng 6–8 phim, 2 rạp, nhiều suất/loại ghế, 3 combo và vài trạng thái đơn để đủ xem các trạng thái. Đây là dữ liệu UI demo, không phải số lượng tối thiểu trong đề.
- Chọn bộ ngày suất tương lai nhất quán theo một mốc demo; ngày cố định quá hạn cần cập nhật hoặc có nhãn ngày mô phỏng.
- Tách fixture khỏi component và API client; khi API sẵn sàng, thay lớp lấy dữ liệu, giữ component trình bày. Không dùng fixture làm fallback im lặng khi API thật lỗi.
- Không nhập mật khẩu, email cá nhân, thông tin thanh toán thật vào bản mẫu. Có nhãn nhỏ **Dữ liệu mẫu** tại chế độ xem trước; không dùng thông báo kỹ thuật phủ khắp UI sản phẩm cuối.
- Tối thiểu có trạng thái danh sách có dữ liệu, rỗng, lỗi; vé thành công/chờ/hết hạn; form lỗi; ghế trống/giữ/bán/đang chọn.

## 8. Bàn giao giao diện mẫu cho thành viên

- Nhật: auth/profile/users; An: home/movies/showtimes hiển thị/genres/chatbot; Việt: cinemas/rooms/seats vật lý/showtimes quản lý/pricing/combos; Thái: chọn ghế/checkout/lookup/vé/check-in; Chính: payment/result/reports/email.
- Người dựng UI chung chuẩn bị page shell, fixture và tương tác mẫu. Mọi người vẫn tự triển khai API, auth, giá, transaction, webhook, QR/email, WebSocket/LLM và test nghiệp vụ của phần mình.
- Chốt với chủ mô-đun trước khi thay props/route đã được tích hợp. Không ghi đè phần họ đã làm khi thay placeholder.
- Leader ghép router và menu theo brief; owner màn hình review trước merge. Mỗi nút là một link/action/disabled rõ ràng, không dùng `href="#"` để cho có.
- Kiểm tra khi mở trực tiếp/refresh từng route, bấm Back, thiếu/sai ID, màn hình 360/768/1280px và điều hướng bàn phím.
- Đợt dựng mẫu đầu tiên ưu tiên: trang chủ → phim → ghế → checkout → payment → vé. Sau đó auth và quản trị. Bản mẫu không được tính là đã nghiệm thu 5 luồng nghiệp vụ với backend.
