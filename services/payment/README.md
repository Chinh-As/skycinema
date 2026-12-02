# payment

Khung Express TypeScript, chưa có nghiệp vụ. Liveness: /api/v1/health; database readiness: /api/v1/ready; Swagger: /docs.

Copy .env.example thành .env khi chạy local. Chạy từ gốc: npm run dev -w @skycinema/payment. Migration/seed: npm run db:migrate -w @skycinema/payment, npm run db:seed -w @skycinema/payment.

Thêm router tại src/modules, gắn trong src/app.ts, đăng ký schema/path trong src/openapi.ts và bổ sung test. Bảng scaffold_metadata chỉ là mẫu hạ tầng. Mọi endpoint nghiệp vụ phải được chủ mô-đun bổ sung xác thực/phân quyền trước khi công khai.
