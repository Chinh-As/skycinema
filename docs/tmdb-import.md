# Nhập phim từ TMDB

Chạy tại thư mục gốc repository. Token chỉ nằm trong môi trường của phiên PowerShell; không commit token, không đặt trong biến VITE_* và không gửi trong chat.

```powershell
$tmdbSecret = Read-Host 'TMDB API Read Access Token' -AsSecureString
$env:TMDB_READ_ACCESS_TOKEN = [System.Net.NetworkCredential]::new('', $tmdbSecret).Password
Remove-Variable tmdbSecret
```

## Xem trước

```powershell
npm run movies:import-tmdb -w @skycinema/core -- 550
npm run movies:import-tmdb -w @skycinema/core -- --list now_playing --limit 20
npm run movies:import-tmdb -w @skycinema/core -- --list upcoming --limit 10
```

Danh sách dùng region=VN, language=vi-VN theo dữ liệu TMDB tại thời điểm chạy, không phải cam kết lịch chiếu của SkyCinema. Tối đa 50 ID mỗi lần; danh sách phân trang tối đa 10 trang, lọc nội dung adult. Limit là số phim ứng viên, không đảm bảo tất cả đủ metadata. Phim thiếu ngày phát hành hoặc thời lượng hợp lệ được báo invalid và bỏ qua trong chế độ danh sách.

## Ghi database

Nhập DATABASE_URL của database cần ghi bằng Read-Host -AsSecureString tương tự token. Khi kết nối Render từ máy cá nhân, dùng External Database URL và PGSSLMODE=require. Kiểm tra đúng database trước khi chạy:

```powershell
npm run db:migrate -w @skycinema/core
npm run movies:import-tmdb -w @skycinema/core -- --list now_playing --limit 20 --apply
```

Phim mới là draft. Nhãn T18 là giá trị tạm để đáp ứng schema, phải kiểm tra phân loại trước khi công khai. Ngày TMDB là ngày phát hành do TMDB trả về, cần kiểm tra lại ngày chiếu tại Việt Nam. Không tự tạo suất chiếu, giá, ghế hoặc sửa phim mẫu. ID TMDB có unique constraint; nhập lại không ghi đè phim đang có.

## Đạo diễn, diễn viên, trailer và bổ sung phim đã nhập

Credits lấy từ TMDB; tối đa 10 diễn viên theo thứ tự credit, tên nằm trong giới hạn cột database. Trailer chỉ nhận YouTube loại Trailer, ưu tiên official; thử tiếng Anh nếu không có bản tiếng Việt. Thiếu trailer hoặc credits thì để trống, không bịa dữ liệu. Không tải hoặc lưu video.

Xem trước các phim TMDB đã lưu (cần DATABASE_URL để đọc danh sách):

```powershell
npm run movies:import-tmdb -w @skycinema/core -- --existing --fill-missing --limit 50
```

Sau khi xem kết quả, bổ sung các ô trống:

```powershell
npm run movies:import-tmdb -w @skycinema/core -- --existing --fill-missing --limit 50 --apply
```

Chế độ này chọn tối đa limit phim theo tmdb_id tăng dần. Với nhiều hơn 50 phim, truyền từng nhóm ID cụ thể cùng --fill-missing để xử lý phần còn lại. Chỉ điền director, cast_members, trailer_url đang NULL hoặc chuỗi rỗng; không thay tên, mô tả, phân loại, trạng thái, poster hoặc dữ liệu đã sửa. Chuỗi “Đang cập nhật” nếu thực sự được lưu trong database được coi là nội dung đã có, không bị ghi đè. Summary phân biệt imported, enriched, skipped, invalid, preview.

Mỗi phim ghi trong một transaction; lỗi API/database dừng lệnh, những phim đã ghi trước đó được giữ. Có thể chạy lại; duplicate protection và fill-missing giúp giữ dữ liệu đã có.

```powershell
Remove-Item Env:TMDB_READ_ACCESS_TOKEN -ErrorAction SilentlyContinue
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:PGSSLMODE -ErrorAction SilentlyContinue
```

## Ghi nguồn

Footer có mục Nguồn dữ liệu phim, logo TMDB chính thức và thông báo bắt buộc. Logo lưu nguyên bản tại apps/web/public/tmdb-logo.svg từ:
https://www.themoviedb.org/assets/2/v4/logos/v2/blue_square_2-d537fb228cf3ded904ef09b136fe3fec72548ebc1fea3fbbd1ad9e36364db38b.svg

Quy định: https://developer.themoviedb.org/docs/faq
API details/credits/videos: https://developer.themoviedb.org/reference/movie-details

## Kiểm thử

```powershell
node --test services/core/scripts/import-tmdb.test.cjs
```

Bản logo nguyên dạng được tải qua Wikimedia do nguồn trực tiếp từ TMDB bị chặn: https://commons.wikimedia.org/wiki/File:Tmdb.new.logo.svg — Travis Bell, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/), không sửa thiết kế.
