# Kết quả kiểm thử và nghiệm thu - 28/12/2026

## Phiên bản và môi trường

Main đối chiếu `8b72642` sau PR #71, cộng các thay đổi trên nhánh `feat/project-requirements-hardening` về Ed25519, Context/reducer, Redocly và hiệu năng. Đây là bằng chứng chạy local trước khi push; không thay cho CI của commit PR hoặc kết quả cloud sau deploy.

- Node.js 26 trên Windows; cấu hình dự án hỗ trợ Node >=22.22.0.
- PostgreSQL 17 trong Docker; database test tách biệt, `REQUIRE_PG_TESTS=1`.
- Bộ Compose sạch dùng project/cổng riêng, migrate và seed từ mã nguồn; web production qua Nginx, Mailpit riêng.
- Môi trường nghiệm thu bảo vệ Core → Payment/Notification đặt `SERVICE_AUTH_MODE=ed25519`, không dùng legacy để chứng minh yêu cầu JWT dịch vụ.

## Kết quả

| Nhóm                                                | Kết quả                                      |
| --------------------------------------------------- | -------------------------------------------- |
| Unit/API/component + PostgreSQL/Mailpit integration | **1.255/1.255 test, 98 file qua**            |
| Playwright E2E trên Compose                         | **64/64 qua**                                |
| Typecheck / lint / format / build                   | Qua                                          |
| OpenAPI legacy và Ed25519                           | Redocly CLI thật kiểm tra ba service đều qua |
| Coverage statements                                 | **83,95%**                                   |
| Coverage branches                                   | **73,27%**                                   |
| Coverage functions                                  | **86,74%**                                   |
| Coverage lines                                      | **84,86%**                                   |

Coverage là phạm vi cấu hình Vitest (service source và contracts), không phải mọi dòng frontend/service-kit. Có test riêng cho provider Flux và thư viện service JWT. Test xanh không thay thế việc lập ma trận mọi endpoint/role hoặc chứng nhận bảo mật độc lập.

Lượt E2E cuối chạy trên project Compose sạch `sky-delivery-20261228`: **64/64 qua trong 1,4 phút**, sau khi bỏ MoMo. Test reload hồ sơ chờ trang sẵn sàng trước khi reload để không chủ động hủy request xoay refresh token đang chạy.

## Các luồng có bằng chứng

- Đăng ký → email Mailpit → xác thực → đăng nhập/refresh → hồ sơ; quản trị users và phạm vi rạp.
- CRUD rạp/phòng/ghế, sức chứa/bảo trì, lập lịch/giá/combo và mở bán.
- Chọn/giữ ghế, đổi suất, phục hồi khi API lỗi, đồng bộ WebSocket, guest checkout và nhận vé.
- Thanh toán giả lập/callback, QR nhiều lượt vào, tra cứu, audience và check-in; replay/voided bị từ chối.
- Báo cáo sau bán vé và vận hành completed; lọc/CSV và giới hạn manager.
- SSR tắt JavaScript, giao diện/auth/booking tại 360/768/1280px, axe ở các luồng chính.
- Provider Context/reducer: hai state consumer cập nhật đồng bộ sau dispatch, reset/flow isolation.
- JWT dịch vụ: audience/scope đúng, không chấp nhận sai khóa, hết hạn, cấp trong tương lai hoặc lifetime >60 giây; strict mode từ chối shared secret không có JWT; đủ bốn transport Payment có scope tương ứng.

## Smoke test Ed25519 thật giữa các service

Trên Compose riêng với strict mode:

1. Payment và Notification trả **401 INVALID_SERVICE_TOKEN** khi chỉ có shared secret, không JWT.
2. Core tạo/đọc/mô phỏng giao dịch qua JWT → Payment callback HMAC → đơn confirmed và phát hành vé.
3. Khách hủy đơn test còn đủ thời hạn → Core gọi refund với scope riêng → **refunded đủ 95.000 đ**.
4. Ba job email vé, hủy và cập nhật hoàn tiền được Notification đánh dấu `sent` sau SMTP accepted trong Mailpit. Email hoàn dùng template `booking_cancelled` với `isRefundUpdate` và idempotency key `refund_completed:...`, không nhầm số template với số loại thông báo.

Không phát sinh giao dịch tiền thật. Smoke chỉ dùng dữ liệu local riêng, không đổi dữ liệu cloud.

## OpenAPI và quy tắc lint

Đã bổ sung servers, ID operation ổn định, response rate-limit, security cho mô phỏng/transport nội bộ, API enqueue email còn thiếu và webhooks callback Payment. Các schema trùng không được tham chiếu được loại khỏi components, không bỏ schema của endpoint.

CI chạy Redocly thay cho kiểm tra version/info/paths đơn giản. Hai ngoại lệ công khai trong `redocly.yaml`: không tự đặt license của repo riêng; OAuth trả 302 được script kiểm tra là success redirect thay vì bịa response 200. Các quy tắc operationId, 4xx và unused-components được nâng thành error; không dùng ignore file hàng loạt.

## Hiệu năng

Tối ưu mới: đánh dấu contracts không có side effect để bundler bỏ các module schema không dùng, và tách tải danh sách phim dưới màn hình bằng lazy/viewport; giữ carousel, theme và đặt vé nhanh.

Lighthouse 13.9.1 desktop, Chromium Playwright, ba lượt liên tiếp trên **cùng URL Docker local**:

| Lượt Docker | Performance |    TBT |
| ----------- | ----------: | -----: |
| 1           |          69 | 720 ms |
| 2           |          95 | 150 ms |
| 3           |          99 |   0 ms |

Trung vị **95 ≥80**. Có một lượt thấp nên không tuyên bố mọi lần đo đều đạt hoặc mọi máy đều đạt. Lượt Vite preview riêng đạt 99, không gộp vào trung vị Docker. Bản cloud chưa được deploy tối ưu này và chưa có số đo sau deploy.

Số đo API trước sửa trên cùng main/database mẫu: danh sách suất median 18,30 ms, P95 21,82 ms; ghế median 8,18 ms, P95 11,52 ms. Đây là 20 GET tuần tự sau 3 warm-up, không phải đo tải đồng thời/SLA cloud. [Số đo SQL và EXPLAIN của module rạp](../cinemas-performance.md).

[Bằng chứng JSON tổng hợp](../evidence/hardening-20261228.json). Log/LCOV và Lighthouse JSON đầy đủ được lưu ở bộ hồ sơ rà soát local của leader; khi nộp gắn artifact CI của commit cuối, không dùng log cũ thay bản phát hành.

## Tái hiện và phần chưa chốt

- Xem `.github/workflows/ci.yml` để dựng database test/môi trường Compose tương ứng.
- `npm run test:week1:coverage` cần URL DB test riêng; Playwright dùng `E2E_BASE_URL` và Mailpit phù hợp với bộ Compose.
- Nếu chạy lại trên database đã có vé, test ghế cố định A8 có thể thất bại do dữ liệu cũ; dùng project/volume test riêng, không xóa dữ liệu cloud để làm test xanh.
- Sau khi push/merge/deploy, cần xác nhận ba service đang chạy bản mới, bật Ed25519 theo rollout rồi kiểm tra cloud lại.
- MoMo Sandbox đã được loại khỏi phạm vi; hệ thống không còn adapter/IPN/worker/UI/cấu hình MoMo. Migration đã áp dụng vẫn được giữ nguyên vì là lịch sử database. Không cần chờ khóa MoMo để nghiệm thu phần bắt buộc.

## Bổ sung sau test tay: đồng hồ và email local

- Kim phút/giây của thành phần dùng chung ở chọn ghế, combo và thanh toán lấy cùng giá trị với số đếm; bỏ animation tự bắt đầu lại khi mount.
- Giờ máy chủ ở chọn ghế/checkout neo vào thời điểm query nhận dữ liệu (`dataUpdatedAt`), không tính lại offset từ thời điểm render dữ liệu cache cũ. Chi tiết đơn và lịch sử đã có neo thời gian; payment live ghi nhận thời điểm nhận booking trước request giao dịch, preview dùng deadline tuyệt đối.
- Hồi quy riêng sau thay đổi: **44/44 test component/client**, **5/5 E2E**. E2E đi chọn ghế → checkout → quay lại ghế → checkout với dữ liệu cache; kim và số giữ cùng deadline. Typecheck/lint qua; đã dựng lại web Docker cổng 18080, giữ database. Các số toàn bộ suite/coverage phía trên là lượt trước thay đổi nhỏ này, không cộng lẫn các lượt test.
- Đơn local `SKC-20261228-GU6GYQ9G` đã có email hủy và hoàn tiền trong Mailpit cổng **18025**. Compose local dùng SMTP Mailpit, không chuyển tới Gmail; không phải do chưa merge.
