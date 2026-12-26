# Deploy Payment và Notification trên Render

## Trạng thái

Core và frontend đã có URL. Tài liệu này chuẩn bị hai dịch vụ còn lại; chưa khẳng định Payment/Notification đã Live hoặc email đã gửi được. Không đưa secrets hoặc URL database thật vào Git/chat.

## Database trước khi tạo dịch vụ

Render giới hạn một instance Postgres Free cho một workspace, nhưng hỗ trợ thêm database trong cùng instance. Có thể tạo hai logical database `sky_payment`, `sky_notification` bên cạnh DB Core trên instance hiện có cho demo, mỗi service dùng DATABASE_URL có tên database riêng. Không dùng chung database/tables với Core. Cùng instance sẽ chia sẻ RAM, kết nối, dung lượng và hạn dùng; đây không phải cách ly bằng ba instance vật lý. Khi cần cách ly quyền truy cập chặt hơn, tạo user riêng và giới hạn quyền sau khi kiểm tra quyền của tài khoản Render.

Dùng External Database URL hiện có trong phiên PowerShell riêng, nhập kín:

```powershell
$cloudDbSecret = Read-Host 'External Database URL của instance Render hiện có' -AsSecureString
$env:DATABASE_URL = [System.Net.NetworkCredential]::new('', $cloudDbSecret).Password
$env:PGSSLMODE = 'require'
Remove-Variable cloudDbSecret
node scripts/prepare-cloud-databases.cjs
```

Lệnh chỉ báo `planned` hoặc `exists`, không in connection string. Sau khi kiểm tra đúng instance:

```powershell
node scripts/prepare-cloud-databases.cjs --apply
```

Chỉ tạo hai database nếu thiếu, không xóa/sửa Core và không reset dữ liệu. Nếu nhận lỗi quyền CREATE DATABASE thì dừng, không đổi quyền hay mua gói tự động. Dùng cùng Internal Database URL từ Render, thay tên database ở cuối URL thành `sky_payment` hoặc `sky_notification` khi cấu hình tương ứng; giữ nguyên hostname, username, password và các tham số URL. Không gửi URL này vào chat.

## Payment — tạo Web Service

| Trường                         | Giá trị                                                |
| ------------------------------ | ------------------------------------------------------ |
| Repository / Branch            | Chinh-As/skycinema / main, sau khi PR startup đã merge |
| Name                           | skycinema-payment (hoặc tên còn trống)                 |
| Language                       | Docker                                                 |
| Region                         | Singapore, cùng database                               |
| Root Directory                 | để trống                                               |
| Dockerfile Path                | ./Dockerfile                                           |
| Docker Build Context Directory | .                                                      |
| Docker Command                 | node /app/services/payment/start-cloud.cjs             |
| Health Check Path              | /api/v1/ready                                          |
| Compute                        | Free; kiểm tra tổng tiền $0 trước khi tạo              |

Biến môi trường của Payment:

```dotenv
WORKSPACE=payment
NODE_ENV=production
PORT=10000
DATABASE_URL=<Internal URL với database sky_payment>
CORS_ORIGIN=https://skycinema-ecru.vercel.app
TRUST_PROXY_HOPS=1
ENABLE_API_DOCS=true
DB_POOL_MIN=0
DB_POOL_MAX=3
PAYMENT_FRONTEND_URL=https://skycinema-ecru.vercel.app
PAYMENT_SERVICE_SECRET=<giá trị giống Core đang deploy>
PAYMENT_CALLBACK_SECRET=<giá trị giống Core đang deploy>
METRICS_TOKEN=<khóa riêng ít nhất 32 ký tự>
PAYMENT_CALLBACK_ENABLED=false
PAYMENT_SIMULATION_ENABLED=false
PAYMENT_CALLBACK_URL=https://skycinema.onrender.com/api/v1/internal/bookings/payment-callback
PAYMENT_REFUND_CALLBACK_URL=https://skycinema.onrender.com/api/v1/internal/bookings/refund-callback
PAYMENT_CALLBACK_TIMEOUT_MS=5000
PAYMENT_CALLBACK_POLL_MS=1000
PAYMENT_CALLBACK_MAX_ATTEMPTS=5
```

Các phần `<...>` là hướng dẫn điền, không phải giá trị để copy nguyên văn. Lấy secrets chung từ Environment của Core, không bấm Generate lại riêng cho Payment. Chỉ Generate METRICS_TOKEN riêng. Script tự migrate rồi chạy API, không tự seed.

Đợi Live; kiểm tra `/api/v1/ready` trả 200. Ghi nhận URL Payment thật rồi thêm PAYMENT_API_BASE_URL vào Core (origin, không có /api/v1). Dịch vụ Free dùng URL HTTPS công khai để gọi qua lại, không dùng hostname private của Web Service.

Bật PAYMENT_CALLBACK_ENABLED=true ở cả Core và Payment sau khi kiểm tra URL và secrets. Chỉ bật PAYMENT_SIMULATION_ENABLED=true ở cả hai khi chủ động nghiệm thu simulator có kiểm tra quyền; MoMo Sandbox là tích hợp riêng, không đồng nghĩa bật simulator. Đợi Core/Payment redeploy xong rồi mới test giao dịch. Không thử bằng chuyển tiền thật.

## Notification — chuẩn bị tương tự

Docker build env WORKSPACE=notification; Docker Command `node /app/services/notification/start-cloud.cjs`; PORT=10000; DATABASE_URL trỏ `sky_notification`; /api/v1/ready; region Singapore; Free nếu phù hợp giới hạn.

Bắt buộc NODE_ENV=production, TRUST_PROXY_HOPS=1, CORS_ORIGIN domain web, NOTIFICATION_SERVICE_TOKEN và NOTIFICATION_SERVICE_SECRET giống Core, NOTIFICATION_PAYLOAD_KEY là khóa 64 hex riêng, METRICS_TOKEN ít nhất 32 ký tự riêng, DEMO_EMAIL_ENABLED=false; SMTP_FROM phải là địa chỉ gửi hợp lệ của nhà cung cấp.

**Chưa thể coi email cloud hoàn tất bằng cách dùng Mailpit local.** Adapter hiện tại cần SMTP. Render Free chặn outbound port 25/465/587; cần chốt nhà cung cấp/transport tương thích (HTTP API hoặc SMTP cổng khác được nhà cung cấp hỗ trợ), rồi bổ sung xác thực email phù hợp. Không điền localhost/mailpit vào cloud để giả vờ đã gửi thư.

Sau khi mailer hoạt động: Core NOTIFICATION_API_URL=<URL Notification>/api/v1; NOTIFICATION_API_BASE_URL=<URL Notification> và giữ hai cơ chế khóa đúng hợp đồng. Kiểm tra đăng ký/xác thực và email vé QR bằng hộp thư thử, kể cả retry không gửi trùng. Không bật worker vào dữ liệu thật trước khi mailer được cấu hình đúng.

## Nghiệm thu

- Migration chạy lại không lỗi, không xóa dữ liệu, /ready 200.
- Giao dịch tạo qua Core dùng số tiền server; gọi nội bộ sai secret bị từ chối.
- Callback thành công, tạm lỗi/retry, trùng event không phát hành vé hai lần.
- Core xác nhận đơn trước khi phát hành vé và gửi email.
- Báo cáo/CSV và hủy/hoàn tiền đối chiếu đúng các đơn kiểm thử.
- Không ghi secrets lên README, screenshot, log hoặc public frontend.

## Tài liệu nhà cung cấp

- https://render.com/docs/postgresql-creating-connecting#adding-multiple-databases-to-a-single-instance
- https://render.com/docs/free
- https://render.com/docs/deploys
