# core

Core API dùng Express và TypeScript. Liveness: /api/v1/health; database readiness: /api/v1/ready; Swagger: /docs.

Mô-đun [rạp, phòng, sơ đồ ghế, suất chiếu, giá và combo](src/modules/cinemas/README.md) có API quản trị dùng JWT, lịch chiếu công khai và dữ liệu mẫu.

Copy .env.example thành .env khi chạy local. Chạy từ gốc: npm run dev -w @skycinema/core. Migration/seed: npm run db:migrate -w @skycinema/core, npm run db:seed -w @skycinema/core.

Thêm router tại src/modules, gắn trong src/app.ts, đăng ký schema/path trong src/openapi.ts và bổ sung test. Bảng scaffold_metadata chỉ là mẫu hạ tầng. Mọi endpoint nghiệp vụ phải được chủ mô-đun bổ sung xác thực/phân quyền trước khi công khai.
