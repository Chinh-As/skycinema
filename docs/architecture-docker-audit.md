# Rà kiến trúc frontend và Docker — 26/12/2026

Mốc đối chiếu: main `d0cf297` (đã có PR #50). Không tính mã chưa merge của PR #51.

## Frontend

- React Router: `apps/web/package.json` khai báo `react-router-dom: ^7.0.0`. Chưa đạt yêu cầu React Router 8 đã được Chính xác nhận. Cần nâng phiên bản và kiểm tra tương thích trong thay đổi riêng.
- Data Router đã có: `createBrowserRouter`, route lồng nhau, `lazy`, `errorElement` trong `apps/web/src/router.tsx`.
- Chưa có route `loader` / `action`, `useLoaderData`, `useActionData` hoặc `useFetcher` trong source frontend. `lazy` chỉ tải module, không thay cho loader/action dữ liệu.
- Dữ liệu hiện được tải bằng TanStack Query; ví dụ `useMovie` trong trang chi tiết phim và `useQuery` trong trang chọn ghế. Form hiện gửi API qua handler/mutation, chưa qua route action.
- Chưa có `useReducer` trong source frontend. Trang chọn ghế dùng nhiều `useState` cho số lượng vé, ghế, phiên giữ ghế, lỗi, thông báo và hộp thoại.

### Việc cần triển khai tiếp

1. An: loader thật cho trang chi tiết phim, nhận dữ liệu bằng `useLoaderData`; xử lý lỗi không tìm thấy và hủy request khi chuyển trang. Có thể phối hợp cache QueryClient để tránh gọi API hai lần.
2. Thái: gom trạng thái chọn/giữ ghế vào reducer thuần, với action đổi suất, đổi số lượng, chọn/bỏ ghế, giữ thành công, xung đột và hết hạn. Không thực hiện gọi API hoặc timer trong reducer.
3. Thái phối hợp Chính: chọn một form ghi dữ liệu để dùng route action thực sự, ví dụ tra cứu vé bằng POST; tránh đưa email/điện thoại lên URL. Kiểm tra validation, phản hồi lỗi và trạng thái đang gửi. Không chuyển luồng giữ ghế/thanh toán sang action một cách cơ học.
4. Nhóm: nâng Router 8 trong nhánh riêng và chạy lại kiểm thử route, auth, checkout. Chưa nâng phiên bản trong nhánh Docker này.

Đây là đề xuất phân công theo module, chưa phải xác nhận thành viên đã nhận việc.

## Docker Compose

Compose local chạy migration trước server cho cả Core, Payment và Notification. Core nạp seed demo sau migration. Chỉ khi hai bước này thành công mới chạy server; web đợi Core healthy.

```bash
docker compose up --build -d --wait
```

Không cần chạy các lệnh migrate/seed riêng sau lệnh trên. GitHub Actions cũng dùng cùng cơ chế khởi tạo này, không bổ sung bước migrate/seed để che lỗi Compose.

Đây là hành vi của Compose local dành cho đồ án. Dockerfile chung và lệnh cloud không được đổi sang tự seed toàn bộ dữ liệu demo. Không chạy seed demo trên database cloud.

Dữ liệu nằm trong named volumes và được giữ khi `docker compose down`. Không dùng `down -v` với môi trường có dữ liệu cần giữ. Seed Core được gọi lại khi container khởi động; các seed hiện có chủ yếu thêm dữ liệu thiếu, không thay dữ liệu phim cũ bằng phim mới.

### Kết quả kiểm chứng cục bộ

- Build lại cả bốn image từ source main (không dùng mã trong các image cũ).
- Tạo database bằng các named volume mới của project `sky-bootstrap-fixed`; không dùng database cloud hay volume `mobihub-db`.
- Core: 21 migration, 12 phim, 4 tài khoản, 169 suất chiếu. Payment: 4 migration. Notification: 4 migration.
- Web `/`, API `/api/v1/movies` qua Nginx và readiness của cả ba service trả HTTP 200.
- Restart Core/Payment/Notification và chạy lại Compose: cả ba healthy, số phim/tài khoản/suất giữ nguyên 12/4/169.
- Môi trường thử dùng cổng riêng: web `http://localhost:18080`, Mailpit `http://localhost:18025`.
- Lần tạo container ban đầu bị lỗi gắn cổng do bộ thử trước còn chạy; sau khi dừng bộ trước, Notification còn lỗi DNS với endpoint Docker. Tạo lại container (giữ volume) khắc phục được; không sửa hostname hay dùng địa chỉ IP cố định.
- Kiểm tra cấu hình Compose, Prettier và `git diff --check`: đạt. Chưa chạy lại toàn bộ E2E tại máy này; CI đã được sửa để lần chạy sau nghiệm thu trực tiếp cơ chế bootstrap mới.
