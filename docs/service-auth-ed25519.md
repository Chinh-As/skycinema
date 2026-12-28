# Xác thực dịch vụ Ed25519

Core ký JWT bằng `jose` với Ed25519, issuer `skycinema-core`, subject `core`, audience `payment` hoặc `notification`, scope đúng thao tác và thời hạn 60 giây. Mỗi lần gửi/retry tạo token mới. Payment/Notification giữ public key, không giữ private key. Shared secret/API key vẫn là lớp xác thực bổ sung; HMAC cho callback giữ nguyên.

| API nhận                     | Scope                   |
| ---------------------------- | ----------------------- |
| Payment tạo giao dịch        | `payments:create`       |
| Payment đọc giao dịch        | `payments:read`         |
| Payment hoàn tiền            | `payments:refund`       |
| Payment mô phỏng             | `payments:simulate`     |
| Notification email giao dịch | `notifications:enqueue` |
| Notification email tài khoản | `auth-email:send`       |

## Local/Compose

```sh
node scripts/generate-service-keys.mjs
docker compose --env-file .env.service-auth.local up --build -d --wait
```

Script tạo cặp khóa ngẫu nhiên, ghi file env đã được Git ignore, không in khóa và không ghi đè file có sẵn. File này dành cho local; tạo cặp khác cho cloud. Mặc định không truyền env thì Compose dùng `legacy` để không làm hỏng các bản triển khai cũ trong lúc chuyển đổi. Khi nghiệm thu yêu cầu Ed25519 phải chạy `SERVICE_AUTH_MODE=ed25519`, không dùng kết quả legacy thay thế.

## Chuyển đổi Render

1. Deploy code mới lên cả ba dịch vụ trong chế độ `legacy` trước; xác nhận healthy.
2. Tạo cặp khóa riêng cho cloud. Chỉ Core có `SERVICE_TOKEN_PRIVATE_KEY`; hai dịch vụ nhận có `SERVICE_TOKEN_PUBLIC_KEY`. PEM có thể nhập nhiều dòng hoặc chuỗi chứa `\n`. Không gửi private key trong chat, commit hoặc biến `VITE_*`.
3. Đặt public key trên Payment và Notification, để hai dịch vụ tạm `legacy`. Trên Core đặt private key và `SERVICE_AUTH_MODE=ed25519`, deploy Core để bắt đầu gửi JWT (vẫn gửi API key).
4. Bật `SERVICE_AUTH_MODE=ed25519` trên Payment/Notification, deploy. Trong strict mode, thiếu/sai JWT luôn 401, kể cả shared secret đúng; không có fallback. Cấu hình key sai làm startup thất bại với thông báo không chứa key.
5. Thử tạo/đọc/thử lại giao dịch, refund, đăng ký/xác thực email và email vé. Test callback HMAC riêng vì callback không dùng JWT này.

Không đổi đồng thời mode người nhận sang strict trước khi người gửi có khóa. Khi xoay khóa, dùng trình tự triển khai có kế hoạch; bản này chỉ hỗ trợ một public key hoạt động, không có key ring nhiều khóa. Chế độ legacy là công cụ chuyển đổi, không được coi là đã đạt yêu cầu Ed25519.

## OpenAPI và CI

`npm run openapi-lint` sinh ba JSON rồi gọi Redocly CLI thật. `redocly.yaml` giữ recommended và nâng các lỗi tài liệu chính lên error. Hai ngoại lệ có lý do: không tự gán license cho repo riêng, và OAuth 302 được script kiểm tra là success redirect thay vì khai khống 200. Không dùng ignore file hàng loạt.

Chạy thêm `SERVICE_AUTH_MODE=ed25519 npm run openapi-lint` (PowerShell: đặt `$env:SERVICE_AUTH_MODE`) để kiểm tra tài liệu có yêu cầu JWT cùng API key. Lệnh chỉ sinh/lint đặc tả, không khởi động service hoặc cần in khóa.
