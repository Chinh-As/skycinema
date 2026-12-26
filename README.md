# SkyCinema — Hệ thống đặt vé xem phim trực tuyến

SkyCinema là đồ án nhóm xây dựng website đặt vé cho một chuỗi rạp tại Việt Nam. Hệ thống hỗ trợ tìm phim và suất chiếu, chọn ghế, thanh toán giả lập, nhận vé QR qua email, vận hành rạp và báo cáo. Nhóm chọn bổ sung đăng nhập Google, cập nhật ghế bằng WebSocket và trợ lý tra cứu dùng LLM.

**Trạng thái hiện tại (2026-12-24):** đã triển khai và kiểm chứng cục bộ toàn bộ các luồng chính gồm `auth` (refresh cookie xoay vòng, thu hồi tức thì 0 giây, xác thực email, quên/đổi mật khẩu, hồ sơ, quản trị người dùng `/admin/users`, Google OAuth 2.0 + PKCE), `movies`, `cinemas`, `bookings` (giữ ghế nguyên tử, đồng bộ ghế real-time qua WebSocket `/api/v1/showtimes/:showtimeId/seats/stream` & SSE `LISTEN/NOTIFY`, reaper tự hết hạn, combo theo rạp, thanh toán thật qua Core BFF, hủy/hoàn tiền, soát vé `/admin/check-in` và khán giả `/admin/showtimes/:showtimeId/audience`), `payment` (giao dịch, simulator, callback HMAC & refund API), `notification` (email xác thực tài khoản + outbox từ Core → email giao dịch & vé QR qua Mailpit), `reports` (dashboard `/admin` và phân tích Recharts/CSV `/admin/reports`), widget trợ lý công khai trong `CustomerLayout` (chưa nối LLM server), cùng gói dùng chung `@skycinema/service-kit` (Pino, graceful shutdown 503 drain, W3C `traceparent`, Prometheus `/metrics`). Chưa triển khai cloud (Vercel/Render).

### Migration sản xuất (Production)

Dockerfile backend dùng chung không tự chạy seed. Riêng Compose local tự migrate cả ba dịch vụ và nạp seed Core trước khi mở server; chạy `docker compose up --build -d --wait` là đủ, không cần migrate/seed thủ công. Xem [kết quả rà kiến trúc và Docker](docs/architecture-docker-audit.md). Khi triển khai môi trường production, chạy migration tách bước trước khi khởi động replicas:

```bash
npm run check:migrations
npm run db:migrate -w @skycinema/core
npm run db:migrate -w @skycinema/payment
npm run db:migrate -w @skycinema/notification
```

## 1. Thông tin đồ án

| Nội dung           | Thông tin                                                                   |
| ------------------ | --------------------------------------------------------------------------- |
| Tên dự án          | SkyCinema                                                                   |
| Đề tài             | Cinema Ticket Booking System                                                |
| Số thành viên      | 5                                                                           |
| Thời hạn           | 5 tuần; chưa bổ sung ngày bắt đầu và hạn nộp cụ thể                         |
| Thời lượng theo đề | 160 giờ cho cả nhóm                                                         |
| Kiến trúc          | Một React SPA và ba dịch vụ Express theo SOA                                |
| Vai trò người dùng | Guest, Customer, Staff, Manager, Admin                                      |
| Triển khai đã chọn | Vercel cho frontend; Render cho ba dịch vụ và PostgreSQL                    |
| Giao diện          | Tiếng Việt, chủ đạo xanh da trời nhạt; thời gian Asia/Ho_Chi_Minh, tiền VND |

## Tài liệu theo dõi quá trình thực hiện

- [Brief dựng UI: nội dung từng trang, nút điều hướng và hiệu ứng](docs/screens-and-navigation.md).

- [Quy tắc giao diện chung: màu sắc, font, layout và component](docs/design.md).

- Hướng dẫn chạy, phân công, kế hoạch và phạm vi hiện được tổng hợp ngay trong README này.
- Tài liệu API tự sinh khi chạy: [Core Swagger](http://localhost:3001/docs), [Payment Swagger](http://localhost:3002/docs), [Notification Swagger](http://localhost:3003/docs).
- Source kiểm thử: [API mẫu](tests/scaffold.test.ts), [E2E khung](tests/e2e/scaffold.spec.ts), cùng các bộ test unit, integration và Playwright E2E theo từng mô-đun trong `tests/`.
- [Thiết kế CSDL và nơi nộp ERD theo từng thành viên](docs/database/README.md): đã có migration/seed theo mô-đun và tài liệu làm việc, chưa có file ERD tổng hợp (`skycinema-erd.*`).
- Hợp đồng API nghiệp vụ: chưa hoàn thiện.
- Link bảng công việc và biên bản họp: chưa bổ sung.
- URL cloud và video demo: chưa có.

Các địa chỉ localhost chỉ truy cập được sau khi khởi động hệ thống trên máy người đọc. Không đánh dấu hoàn thành hoặc thêm liên kết tài liệu chưa tồn tại.

## 2. Thành viên và phân công

| STT | MSSV     | Họ và tên          | Vị trí và phạm vi                                                                   |
| --- | -------- | ------------------ | ----------------------------------------------------------------------------------- |
| 1   | 24120403 | Nguyễn Lê Đức Nhật | Tài khoản, hồ sơ, quản lý người dùng, JWT/refresh token, phân quyền và Google Login |
| 2   | 24120253 | Đặng Quốc An       | Phim, thể loại, trang chủ, tìm kiếm/lọc, hiển thị lịch chiếu và trợ lý LLM          |
| 3   | 24120244 | Phan Văn Việt      | Cụm rạp, phòng, sơ đồ ghế, suất chiếu, bảng giá và combo                            |
| 4   | 24120224 | Nguyễn Anh Thái    | Giữ ghế, đặt chỗ, vé QR, tra cứu/hủy, check-in và WebSocket ghế                     |
| 5   | 24120271 | Nguyễn Trung Chính | Thanh toán giả lập, thông báo email, API báo cáo và dashboard                       |

**Trưởng nhóm:** Nguyễn Trung Chính

## 3. Công nghệ

| Thành phần              | Công nghệ                                                                 |
| ----------------------- | ------------------------------------------------------------------------- |
| Frontend                | React 19, Vite, TypeScript                                                |
| Điều hướng và dữ liệu   | React Router Data Router, TanStack Query 5                                |
| Giao diện               | Tailwind CSS 4, cấu hình shadcn/ui, component chung; Recharts cho báo cáo |
| Biểu mẫu                | react-hook-form, zod 4, @hookform/resolvers                               |
| Backend                 | Node.js 22 LTS trở lên, Express 5, TypeScript, ES Module                  |
| Database                | PostgreSQL 17, Knex 3 cho truy vấn/migration/seed                         |
| API                     | REST JSON, zod, OpenAPI 3.1 sinh từ schema, Swagger UI                    |
| Bảo mật                 | bcrypt, jose, cookie-parser, helmet, cors, express-rate-limit             |
| Nhật ký                 | pino, pino-http, request ID                                               |
| Email và vé             | Nodemailer, qrcode; Mailpit cho hộp thư giả lập                           |
| Kiểm thử                | Vitest, Supertest, React Testing Library, Playwright                      |
| Môi trường và quy trình | npm workspaces, Docker Compose, GitHub Actions, ESLint, Prettier          |
| Cloud                   | Vercel và Render — chưa triển khai                                        |

Thư viện được cài không đồng nghĩa chức năng đã hoàn thành. Dùng `npm ci` và `package-lock.json` để các máy cài cùng phiên bản. Khi phát triển nên dùng Node.js 22 bản cập nhật mới, tối thiểu 22.22.0 để tương thích bộ công cụ hiện tại.

**Phiên bản Router:** dùng `react-router` 8.5.5 ở Data Mode. Router 8 bỏ gói `react-router-dom`; import API từ `react-router`, riêng `RouterProvider` cho trình duyệt từ `react-router/dom`. Yêu cầu Node >=22.22.0 và React/React DOM >=19.2.7. Nâng phiên bản không tự bổ sung loader/action hay SSR.

## 4. Kiến trúc dự kiến

```text
Người dùng: Guest / Customer / Staff / Manager / Admin
                         |
                  React SPA — Vercel
                         | REST JSON
                  Core API — Render
                    |           |
             Payment API   Notification API
                Render           Render
                    |           |
              PostgreSQL    PostgreSQL

Core API có PostgreSQL riêng cho tài khoản, phim, rạp,
suất chiếu, đặt chỗ, vé và báo cáo.
```

- Mỗi dịch vụ chỉ đọc/ghi database của chính mình; trao đổi liên dịch vụ qua API có xác thực.
- Frontend không kết nối trực tiếp PostgreSQL.
- Luồng thanh toán: Core tạo giao dịch → Payment báo kết quả đã xác thực → Core xác nhận đặt chỗ/phát hành vé → Notification gửi email.
- WebSocket truyền trạng thái ghế; transaction và ràng buộc CSDL chịu trách nhiệm chống bán trùng.
- Local dùng Docker Compose; bản cloud vẫn giữ ranh giới ba dịch vụ.

## 5. Chức năng dự kiến

### Bộ khung đã có

- [x] React/TypeScript, theme xanh da trời nhạt và layout khách hàng/quản trị.
- [x] Thư mục tính năng và route placeholder cho các thành viên.
- [x] Ba Express service có health/readiness, xử lý lỗi, log và Swagger mẫu.
- [x] PostgreSQL riêng từng dịch vụ, migration/seed mẫu và Mailpit.
- [x] Docker Compose, cấu hình CI, build và kiểm thử khung.

### Chức năng bắt buộc cần triển khai

- [x] Đăng ký, xác thực email, đăng nhập, hồ sơ, JWT/refresh token xoay vòng, quên/đặt lại mật khẩu, quản trị người dùng và phân quyền 5 vai trò.
- [x] Tìm phim/suất với autocomplete; lọc rạp, ngày, định dạng và khung giờ.
- [x] Quản lý phim/thể loại, cụm rạp, phòng, ghế, suất, bảng giá và combo.
- [x] Chọn/giữ ghế, đồng bộ trạng thái thời gian thực (WebSocket + SSE), chống đặt trùng và tính giá phía server.
- [x] Guest/customer checkout, thanh toán giả lập qua Core BFF, callback HMAC và xác nhận đặt chỗ.
- [x] Vé QR qua email (outbox + Notification), lịch sử, tra cứu và hủy/hoàn tiền theo chính sách.
- [x] Danh sách khán giả, check-in hai bước và vận hành trạng thái suất.
- [x] Thống kê doanh thu, vé bán và tỉ lệ lấp đầy theo phim/rạp/thời gian (dashboard `/admin`, báo cáo Recharts & xuất CSV `/admin/reports`).
- [ ] Hoàn thiện nghiệm thu bảo mật, hiệu năng và triển khai cloud (Vercel/Render) theo đề.

### Phần mở rộng đã chọn

- [x] Google Login (OAuth 2.0 + PKCE + liên kết/hủy liên kết), sau đó dùng phiên JWT/refresh token của hệ thống.
- [x] WebSocket (`/api/v1/showtimes/:showtimeId/seats/stream`) cập nhật giữ/giải phóng/bán ghế theo từng suất.
- [x] Trợ lý LLM tra cứu dữ liệu công khai và hướng dẫn; không tự đặt/hủy/thanh toán hoặc đọc dữ liệu riêng của khách.

### Chính sách nhóm đã thống nhất

Đây là lựa chọn triển khai của nhóm, không phải các con số được quy định nguyên văn trong đề.

- Giữ ghế 5 phút, tối đa 8 chỗ/lượt; ghế đôi chọn cả cặp và tính 2 chỗ.
- Ngừng bán online trước suất 15 phút; thời hạn giữ không vượt mốc này.
- Server tính giá, lưu bản chụp giá khi tạo đơn; không tin tổng tiền từ client.
- Hủy đơn chưa thanh toán giải phóng ghế; đơn đã thanh toán chỉ hủy trước giờ chiếu ít nhất 60 phút, chưa check-in, hoàn tiền giả lập toàn bộ.
- Thanh toán về sau khi đơn hết hạn/hủy không làm sống lại đơn; ghi nhận và hoàn tiền giả lập.
- Callback trùng không tạo thêm vé hoặc hoàn tiền trùng.
- Mỗi vé check-in một lần; guest tra cứu bằng mã khó đoán và email phù hợp, có rate limit và che thông tin cá nhân.

## 6. Cấu trúc repository

```text
skycinema/
├── apps/web/                      # Frontend React dùng chung
│   ├── src/
│   │   ├── features/              # auth, movies, cinemas, bookings,
│   │   │                          # payments, reports, assistant
│   │   ├── components/ui/         # Component nền
│   │   ├── layouts/               # Khách hàng và quản trị
│   │   ├── lib/                   # API client và tiện ích
│   │   └── router.tsx
│   ├── Dockerfile
│   └── vercel.json
├── services/
│   ├── core/                      # API lõi, nhiều mô-đun nghiệp vụ
│   ├── payment/                   # Dịch vụ thanh toán
│   └── notification/              # Dịch vụ thông báo
│       # Mỗi service có src/, migrations/, seeds/ và README.md
├── packages/
│   ├── contracts/                 # Schema zod và kiểu dữ liệu chung
│   └── service-kit/               # Runtime Express/Knex/metrics/telemetry chung
├── docs/
│   ├── design.md                  # Quy tắc giao diện chung
│   └── database/                  # Thiết kế bảng và nơi nộp ERD
├── tests/
│   ├── scaffold.test.ts           # API contract mẫu
│   ├── cinemas/                   # Bộ test mô-đun rạp & suất chiếu
│   ├── integration/               # Integration test Payment & Notification
│   ├── web/                       # Unit/component test frontend
│   └── e2e/                       # Kiểm thử Playwright E2E
├── .github/workflows/ci.yml
├── compose.yaml
├── Dockerfile                     # Build backend theo WORKSPACE
├── .env.example
├── package.json                   # npm workspaces và lệnh chung
├── package-lock.json
└── README.md
```

Không sửa trực tiếp `dist/` hoặc `node_modules/`. Các mô-đun `auth`, `movies`, `cinemas`, `bookings`, `reports`, `payments`, `notification` và `assistant` đều đã có mã nguồn triển khai thực tế.

## 7. Bắt đầu làm việc với repository

### Clone repository

Trong Command Prompt tại thư mục muốn chứa dự án:

```cmd
git clone https://github.com/Chinh-As/skycinema.git
cd skycinema
```

Nếu repo private, mỗi người cần được cấp quyền và dùng tài khoản riêng.

### Tạo nhánh cho một đầu việc

Sau khi khung chung đã được đẩy và merge lên GitHub, lưu công việc hiện tại trước khi chuyển nhánh:

```cmd
git switch main
git pull --ff-only origin main
git switch -c feat/ten-cong-viec
```

Ví dụ: `feat/auth-login`, `feat/movies-search`, `feat/showtimes`, `feat/seat-holds`, `feat/payment-webhook`.

Các thay đổi do công cụ tạo nhánh dùng tiền tố `codex/`; thành viên có thể dùng tên nhánh tính năng theo quy ước nhóm. Không gộp trực tiếp vào `main` khi chưa review.

### Làm giao diện theo khung chung

Trước khi làm màn hình, đọc [docs/design.md](docs/design.md). Đây là quy tắc nhóm dùng chung để các trang của 5 thành viên ghép lại đồng nhất.

1. Đọc quy định màu, font, khoảng cách, layout và trạng thái giao diện trong tài liệu.
2. Viết màn hình/component riêng tại `apps/web/src/features/<mô-đun>/`; không tự dựng lại toàn bộ frontend.
3. Dùng layout có sẵn trong `apps/web/src/layouts/` và component tại `apps/web/src/components/ui/` (Button, Input, Dialog, Table, Badge, AgeRatingBadge, Drawer, EmptyState, Field, Pagination, Popover, Select, Skeleton, Tabs, Toast); component khác cần được bổ sung qua PR khi cần.
4. Dùng token trong [styles.css](apps/web/src/styles.css), như `bg-primary`, `text-primary-foreground`, `bg-background`, `bg-card`, `text-foreground`, `border-border`, `bg-accent`; không tự chọn bảng màu riêng cho từng trang.
5. Khi thêm route, phối hợp người quản lý router để ghép vào `apps/web/src/router.tsx`. Muốn đổi theme/layout hoặc props component chung phải trao đổi với leader và cập nhật `docs/design.md` nếu quy tắc thay đổi.
6. Trước PR, kiểm tra ở 360/768/1280px, có loading/empty/error, label/focus/bàn phím và định dạng tiền/ngày/giờ phù hợp. Gửi ảnh giao diện cùng cách kiểm tra; chủ mô-đun sửa lỗi sau review.

Xanh da trời nhạt là màu nhận diện; nút chính dùng xanh đậm hơn với chữ trắng để dễ đọc. Tài liệu quy định cách làm, không đồng nghĩa mọi component hoặc màn hình đã được triển khai sẵn.

## 8. Cài đặt và chạy hệ thống

Đọc [quy chuẩn biến môi trường toàn nhóm](docs/environment.md) để chọn đúng mẫu local/npm, Docker Compose hoặc frontend kết nối Core cloud. Các link cloud đang dùng có trong tài liệu này.

### Công cụ cần có

- Git; Node.js 22 bản cập nhật phù hợp (tối thiểu 22.22.0), npm.
- Docker Desktop đang chạy với Linux containers.
- Các lệnh dưới đây chạy tại thư mục gốc repo; ví dụ trên máy leader là `D:\SkyCinema`.

### Chạy toàn bộ bằng Docker

```cmd
cd /d D:\SkyCinema
copy .env.example .env
docker compose up --build -d --wait
```

Chỉ copy `.env` ở lần thiết lập đầu; không ghi đè cấu hình đã có. Compose có giá trị mặc định cho local. Container backend không tự chạy `db:migrate` hay `db:seed` lúc khởi động (`Dockerfile` chỉ chạy `npm run start`); sau khi dựng DB lần đầu cần chạy migration và seed bằng các lệnh `npm run db:migrate`/`db:seed` bên dưới.

| Thành phần              | Địa chỉ local              |
| ----------------------- | -------------------------- |
| Frontend                | http://localhost:8080      |
| Core Swagger            | http://localhost:3001/docs |
| Payment Swagger         | http://localhost:3002/docs |
| Notification Swagger    | http://localhost:3003/docs |
| Mailpit                 | http://localhost:8025      |
| Core PostgreSQL         | localhost:5541             |
| Payment PostgreSQL      | localhost:5542             |
| Notification PostgreSQL | localhost:5543             |

Liveness của từng API: `/api/v1/health`; readiness kiểm tra CSDL: `/api/v1/ready`. Các cổng database local được chọn để tránh cổng 5432 đã được ứng dụng khác sử dụng trên máy dựng khung.

```cmd
docker compose ps
docker compose logs -f core
docker compose stop
```

`stop` dừng container và giữ dữ liệu. Chạy lại bằng `docker compose up -d`; không dùng tùy chọn xóa volume khi còn cần dữ liệu.

### Chạy Node để phát triển và tự cập nhật khi sửa code

1. Cài dependency và tạo cấu hình từ mẫu nếu chưa có:

```cmd
npm ci
copy apps\web\.env.example apps\web\.env
copy services\core\.env.example services\core\.env
copy services\payment\.env.example services\payment\.env
copy services\notification\.env.example services\notification\.env
```

2. Nếu backend Docker đang chạy, dừng ứng dụng đó để tránh tranh cổng rồi chạy riêng hạ tầng:

```cmd
docker compose stop web core payment notification
docker compose up -d core-db payment-db notification-db mailpit
```

3. Chạy migration/seed cho từng dịch vụ:

```cmd
npm run db:migrate -w @skycinema/core
npm run db:seed -w @skycinema/core
npm run db:migrate -w @skycinema/payment
npm run db:seed -w @skycinema/payment
npm run db:migrate -w @skycinema/notification
npm run db:seed -w @skycinema/notification
```

4. Khởi động frontend và ba backend:

```cmd
npm run dev
```

Frontend phát triển chạy tại http://localhost:5173; Vite proxy `/api` đến Core. Bản frontend trong Docker là bản build, muốn thấy code mới phải build lại image liên quan.

### Cấu hình và triển khai

- Không commit `.env`, token, khóa JWT/Google/LLM hoặc mật khẩu triển khai.
- Không đặt bí mật trong `VITE_*` vì chúng được đưa vào bundle trình duyệt.
- Giá trị mật khẩu trong mẫu Compose chỉ dành cho local.
- Đã chọn Vercel + Render nhưng chưa tạo tài nguyên, chốt gói/ngân sách hoặc deploy.
- `apps/web/vercel.json` còn URL Core mẫu `REPLACE-CORE-SERVICE`; phải thay và kiểm chứng root/build/rewrites trước deploy.
- Cookie refresh cần Secure/HttpOnly/SameSite=Strict theo đề; kiểm chứng proxy cùng origin hoặc các subdomain cùng site. Không hạ bảo mật cookie để chữa lỗi kết nối.

## 9. Dữ liệu và tài khoản demo

### Hiện tại

Core đã có seed cho 4 tài khoản demo (`admin`, `manager`, `staff`, `customer` — xem [tài khoản demo Auth](services/core/src/modules/auth/README.md) và lệnh `npm run db:reset-demo -w @skycinema/core`), cùng dữ liệu mẫu phim/thể loại, cụm rạp/phòng/ghế, suất chiếu và combo. Payment và Notification cũng đã có seed mẫu cho giao dịch và email thử nghiệm. Các route quản trị (`/admin`, `/admin/users`, `/admin/reports`, `/admin/movies`, `/admin/cinemas`, `/admin/bookings`, `/admin/check-in`, ...) và tài khoản (`/profile`, `/verify-email`, `/forgot-password`, `/reset-password`) đều đã kết nối màn hình thực tế và bảo vệ theo vai trò qua `AuthContext` / `RequireRole`.

### Dữ liệu cần chuẩn bị

- Phim/thể loại; cụm rạp/phòng; sơ đồ ghế thường/VIP/đôi.
- Suất chiếu, bảng giá, combo và các trạng thái vận hành phù hợp.
- Guest/customer đặt chỗ ở các trạng thái cần demo; giao dịch thanh toán giả lập, vé/check-in và dữ liệu báo cáo nhất quán.
- Tài khoản customer, staff, manager và admin; guest không cần tài khoản.

Số lượng dữ liệu cụ thể do nhóm thống nhất để đủ kiểm thử các luồng; không lấy số lượng sản phẩm/khách hàng của dự án mẫu MobiHub làm yêu cầu SkyCinema. Chỉ công bố tài khoản dành riêng cho demo, không dùng bí mật thật.

## 10. Kiểm thử

### Lệnh có sẵn

```cmd
npm run typecheck
npm run lint
npm run format:check
npm run check:quiet
npm run test:quiet
npm test
npm run test:coverage
npm run build
```

Để chạy E2E, khởi động Compose rồi chạy:

```cmd
npm ci
npx playwright install chromium
npm run test:e2e
```

CI đã có cấu hình kiểm tra TypeScript, lint/format, test/coverage, build, audit và E2E trên Compose. Cần đẩy repo và xem kết quả thực tế trên GitHub Actions; cấu hình có sẵn không đồng nghĩa CI trên GitHub đã chạy đạt.

### Phạm vi đã xác minh khi dựng khung

- API health, request ID, lỗi 404/JSON không hợp lệ và OpenAPI.
- Frontend gọi Core; kiểm tra viewport mobile, màu chữ nút và chuyển route placeholder.
- Build Windows/Linux, Compose, readiness database và migration/seed mẫu.

### Yêu cầu cần đạt khi hoàn thành

- Unit cho logic thuần/reducer/giá/ghế/chữ ký/schema; mỗi mô-đun tối thiểu 8 trường hợp theo đề.
- Mỗi endpoint chính có test thành công và lỗi; CSDL kiểm thử riêng.
- Test component theo đề và E2E đủ 5 luồng trên Docker Compose.
- Checklist bảo mật, `npm audit`, coverage API lõi tối thiểu 60% theo mục `services/api` trong đề; Core hiện đặt tại `services/core`.
- Đo API danh sách <200 ms, trạng thái ghế <100 ms trên dữ liệu mẫu; Lighthouse desktop trang chủ ≥80; bundle ban đầu ≤250 KB gzip.

Coverage mẫu của khung không thay thế coverage nghiệp vụ. Mỗi thành viên viết và ghi kết quả test phần mình; không đánh dấu đạt trước khi chạy.

## 11. Quy trình phối hợp

- Một mô-đun có chủ sở hữu rõ ràng; thống nhất schema/API và trạng thái trước khi tích hợp.
- Mỗi người làm cả FE/BE/test/tài liệu, không chỉ tạo màn hình riêng lẻ.
- Gửi PR theo phần nhỏ, mục tiêu 2–3 ngày/lần; leader review và yêu cầu người làm sửa.
- Thay đổi bảng/logic của người khác hoặc file dùng chung phải trao đổi và review.
- PR có mô tả, cách kiểm tra, ảnh UI nếu có; cập nhật schema, migration, Swagger và README liên quan.
- Hai buổi đồng bộ ngắn mỗi tuần; demo luồng tích hợp sớm.
- Đánh giá đóng góp bằng công việc thực tế, lịch sử commit/PR và kết quả; không chỉ đếm số commit.

### Quy tắc commit và lưu lịch sử phát triển

- Commit từng thay đổi có ý nghĩa, dùng đúng thông tin tác giả của mình.
- Không dồn toàn bộ công việc vào cuối kỳ hoặc chia sẻ tài khoản Git.
- Không commit secret, dữ liệu runtime, `node_modules/` hoặc build output.
- Thống nhất cách merge để giữ được lịch sử đóng góp; không tự viết lại lịch sử chung.

Ví dụ: `feat(auth): them dang nhap`, `feat(bookings): giu ghe theo suat`, `test(payments): kiem tra callback trung`, `docs: cap nhat huong dan chay`.

**Link bảng công việc:** chưa bổ sung.

**Link biên bản họp:** chưa bổ sung.

**Link video demo:** chưa có.

## 12. Mốc bàn giao

| Thời gian | Mục tiêu                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| Tuần 1    | Chốt ERD/API/chính sách, khung chung, màn hình mẫu; từng người chạy được; deploy khung sớm                          |
| Tuần 2    | Chức năng chính từng mô-đun và dữ liệu mẫu; bắt đầu tích hợp                                                        |
| Tuần 3    | Chạy xuyên luồng guest/customer: tìm phim → đặt chỗ → thanh toán → vé/email → check-in                              |
| Tuần 4    | Hoàn thiện quản trị, hủy, báo cáo, mở rộng; bảo mật, responsive, coverage, hiệu năng; dừng thêm tính năng cuối tuần |
| Tuần 5    | Sửa lỗi, nghiệm thu cloud/Compose, PDF/README/OpenAPI, video tối đa 15 phút và tổng duyệt                           |

Chưa có ngày cụ thể để quy đổi lịch tuần. Ưu tiên yêu cầu bắt buộc; khi có nguy cơ trễ, cả nhóm thống nhất giảm mức độ mở rộng trước. Trước khi nộp, kiểm tra đủ 5 luồng đề bài: thiết lập hệ thống, tài khoản, customer đặt vé, guest đặt vé và vận hành suất.

## 13. Tài liệu tham khảo trong repository

- [Tài liệu làm việc](docs/README.md), [thiết kế CSDL và phân công ERD](docs/database/README.md).

- [Cấu hình và hướng dẫn Core](services/core/README.md).
- [Cấu hình và hướng dẫn Payment](services/payment/README.md).
- [Cấu hình và hướng dẫn Notification](services/notification/README.md).
- [Schema dùng chung](packages/contracts/src/index.ts).
- [Cấu hình Docker Compose](compose.yaml).
- [Pipeline CI](.github/workflows/ci.yml).
- [API test mẫu](tests/scaffold.test.ts), [E2E khung](tests/e2e/scaffold.spec.ts).

Khi nộp cần repo cấp quyền giảng viên và lịch sử commit/PR; README cài đặt/biến môi trường/tài khoản demo; URL cloud SPA/Swagger; báo cáo PDF về yêu cầu, kiến trúc, CSDL/API/frontend, bảo mật, kiểm thử/hiệu năng và quy trình; video tối đa 15 phút trình bày 5 luồng trên bản triển khai. Không đưa token hoặc khóa truy cập vào repository.

## Bàn giao tuần 1 — Chính (lịch sử)

- [Sản phẩm, vị trí mã nguồn và hướng dẫn demo](docs/week-1-chinh.md).
- Giao diện preview tuần 1 (`/payments?bookingRef=SKY-DEMO-0001` và `/payments/result?bookingRef=SKY-DEMO-0001`) hiện chỉ bật khi `DEV` hoặc `VITE_ENABLE_PREVIEW=true`; luồng thanh toán thật đã kết nối qua Core BFF.
