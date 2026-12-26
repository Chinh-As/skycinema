# Gửi vé QR tới Gmail của khách

## Hành vi người dùng

Khách đã đăng nhập mặc định nhận vé tại email tài khoản; checkout tự điền và hiển thị địa chỉ đó ở ô chỉ đọc, không có nút chọn nhận/gửi email. Khi gửi yêu cầu tạo đơn, frontend lấy lại email từ phiên tài khoản thay vì dùng giá trị email khác trong form. Khách vãng lai tự nhập email nhận vé. Không giới hạn gmail.com: email hợp lệ khác vẫn dùng được.

Sau khi Core xác nhận thanh toán thành công, hệ thống tự tạo job gửi vé; khách không cần bấm nút để nhận email. Đổi trạng thái giữ ghế hoặc tạo đơn chờ thanh toán không gửi vé.

Core lưu địa chỉ nhận vào đơn, chỉ phát hành vé và thêm email vào outbox sau callback xác nhận thanh toán thành công. Notification nhận job, gửi email có QR PNG inline/đính kèm và lưu kết quả. Có tài khoản Google hoặc một Gmail người nhận không tự tạo khả năng gửi thư: phải cấu hình dịch vụ gửi của hệ thống. Không xin quyền đọc hộp thư Gmail và không lấy mật khẩu Gmail của khách.

## Đăng ký miễn phí cho demo

Có thể dùng Brevo Free. Theo nhà cung cấp, gói Free giới hạn 300 email/ngày; tài khoản phải được duyệt gửi và địa chỉ gửi phải xác minh. Giới hạn/giao diện có thể thay đổi, kiểm tra dashboard trước khi triển khai.

1. Vào https://www.brevo.com/ và đăng ký gói Free bằng email của leader; tự hoàn tất xác minh và thông tin tài khoản theo yêu cầu.
2. Trong Settings → Senders, Domains, IPs → Senders, thêm địa chỉ gửi, hoàn tất mã xác minh được gửi về email đó. Tên hiển thị có thể là SkyCinema.
3. Trong Settings → SMTP & API → SMTP, lấy SMTP login và tạo SMTP key. Đây là khóa gửi mail của hệ thống, không phải mật khẩu Gmail và không phải API key TMDB. Không gửi khóa lên chat/GitHub/screenshot.
4. Kiểm tra Transactional email đã được cho phép gửi. Nếu nhà cung cấp yêu cầu duyệt tài khoản hoặc xác thực domain, hoàn thành yêu cầu đó trước khi coi mailer đã sẵn sàng. Địa chỉ gửi thuộc domain công cộng có thể bị Brevo thay bằng địa chỉ tương thích; khuyến nghị domain riêng đã xác thực khi dùng lâu dài.

## Cấu hình Notification trên Render

Render Free chặn SMTP 25/465/587. Brevo hỗ trợ cổng 2525 thay thế; code yêu cầu STARTTLS cho kết nối bên ngoài trên cổng này. Đây là lựa chọn tương thích được chuẩn bị, cần nghiệm thu kết nối thực tế sau khi có tài khoản.

```dotenv
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=2525
SMTP_FROM=<địa chỉ gửi đã xác minh>
SMTP_USER=<SMTP login từ Brevo>
SMTP_PASSWORD=<SMTP key từ Brevo>
DEMO_EMAIL_ENABLED=false
```

Đồng thời vẫn cần DATABASE_URL Notification, NOTIFICATION_SERVICE_SECRET, NOTIFICATION_SERVICE_TOKEN, NOTIFICATION_PAYLOAD_KEY, METRICS_TOKEN và các cấu hình production trong [hướng dẫn chuẩn bị deploy trong PR #49](https://github.com/Chinh-As/skycinema/pull/49). Nhập các placeholder bằng giá trị thật trong Environment của Render; không copy nguyên dấu <>. Không đặt SMTP_PASSWORD trong VITE_* hoặc frontend. Không tắt TLS/certificate validation để chữa lỗi kết nối.

Sau khi Notification Live, Core cần NOTIFICATION_API_URL=<origin Notification>/api/v1 cho email tài khoản và NOTIFICATION_API_BASE_URL=<origin Notification> cho email vé, cùng khóa tương ứng. Payment và callback vẫn phải hoạt động trước khi thử gửi vé sau thanh toán.

## Kiểm tra trước khi ghi nhận hoàn tất

- Tạo đơn thử với Gmail có thật do người kiểm thử đồng ý nhận; xác nhận đúng địa chỉ tại checkout.
- Thanh toán giả lập/sandbox, chờ Core confirmed và có mã vé; không gửi khi mới giữ ghế hoặc đơn chưa thanh toán.
- Kiểm tra Inbox/Spam, mã đơn, phim, giờ, ghế và ảnh QR trong email; QR có thể phải bật hiển thị ảnh hoặc tải file PNG.
- Callback/gửi lại không tạo thêm vé, job không gửi trùng ngoài cơ chế retry đã có. SMTP chấp nhận thư không bảo đảm đã vào Inbox; kiểm tra cả dashboard nhà cung cấp.
- Thử email đăng ký/đặt lại mật khẩu, sai SMTP key, recipient bị từ chối và thử lại sau lỗi tạm thời.
- Chưa có tài khoản/khóa hoặc chưa deploy thì chỉ ghi nhận code đã kiểm thử; không ghi “Gmail cloud đã hoạt động”.

## Nguồn

- https://help.brevo.com/hc/en-us/articles/10905415650322-Which-SMTP-port-should-I-use-Port-587-465-or-2525
- https://developers.brevo.com/docs/smtp-integration
- https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email
- https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders
- https://www.brevo.com/products/transactional-email/
- https://render.com/docs/free
