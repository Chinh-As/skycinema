# Môi trường dùng chung — frontend local kết nối Core cloud

| Thành phần     | Địa chỉ                                     |
| -------------- | ------------------------------------------- |
| Web Production | https://skycinema-ecru.vercel.app           |
| Core API       | https://skycinema.onrender.com/api/v1       |
| Core Swagger   | https://skycinema.onrender.com/docs         |
| Core readiness | https://skycinema.onrender.com/api/v1/ready |

Payment và Notification chưa có URL cloud được nghiệm thu. Chưa coi luồng thanh toán/email trên cloud là hoàn tất.

## Thành viên chạy frontend trên máy

Cập nhật main có thay đổi cấu hình Vite đi kèm tài liệu này. Tại thư mục gốc repository, sao chép mẫu sang apps/web/.env.local (kiểm tra file cũ trước, không ghi đè các thiết lập riêng):

```dotenv
VITE_API_URL=/api/v1
CORE_PROXY_TARGET=https://skycinema.onrender.com
```

Mẫu có tại [env/frontend-cloud/.env.example](env/frontend-cloud/.env.example). Sau khi lưu:

```powershell
npm ci
npm run dev -w @skycinema/web
```

Mở http://localhost:5173. Khởi động lại Vite khi đổi env. Vite đọc CORE_PROXY_TARGET từ apps/web/.env.local; biến process env cùng tên được ưu tiên. Trình duyệt gọi /api/v1 trên localhost, Vite chuyển tiếp đến Core cloud, bao gồm proxy WebSocket. Không đặt VITE_API_URL trực tiếp sang domain Render để tránh thay đổi cơ chế cookie và CORS. Luồng Google OAuth, WebSocket và email vẫn cần nghiệm thu riêng trên cloud.

Nếu dùng Docker Compose, không áp dụng riêng mẫu Vite này; Compose có cấu hình môi trường/proxy riêng. Nếu chạy Core backend local, dùng services/core/.env.example và database local của thành viên; không đổi DATABASE_URL sang cloud.

## Dữ liệu và bảo mật

Đây là database dùng chung: thêm/sửa phim, rạp hoặc đặt vé sẽ tác động dữ liệu nhóm đang demo. Không chạy seed, reset, rollback hoặc E2E ghi dữ liệu trên cloud để thử tùy ý. Phim TMDB ở trạng thái nháp cần kiểm tra metadata và nhãn tuổi trước khi công khai.

Không cần DATABASE_URL cloud, JWT secret, service secret, TMDB token hoặc Gemini key để chạy frontend. Không chia sẻ các khóa này trong nhóm chat hoặc biến VITE_*. Tài khoản kiểm thử và quyền quản trị do leader cấp riêng.

Vercel Production tiếp tục dùng VITE_API_URL=/api/v1 và rewrite trong apps/web/vercel.json; CORE_PROXY_TARGET chỉ dành cho Vite dev server, không cấu hình proxy Production trên Vercel.
