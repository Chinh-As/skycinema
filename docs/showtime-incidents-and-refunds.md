# Hủy suất do sự cố rạp và hoàn tiền

## Phạm vi và chính sách

- Thanh toán/hoàn tiền vẫn là **mô phỏng**, đúng phần bắt buộc của đề. Không tích hợp MoMo Sandbox hoặc chuyển tiền thật trong thay đổi này.
- Khách tự hủy đơn đã trả tiền: giữ quy tắc trước giờ chiếu ít nhất 60 phút, chưa check-in. Đơn chưa trả tiền: hủy, giải phóng ghế, không hoàn tiền.
- Rạp không thể phục vụ: admin hoặc manager được phân công tại rạp có thể hủy suất đang mở bán hoặc đang chiếu. Bắt buộc nhập lý do 10–500 ký tự và xác nhận thao tác.
- Toàn bộ đơn `pending_payment`/`confirmed` của suất chuyển sang `cancelled`. Đơn đã trả được hoàn toàn bộ tổng tiền đã chốt, gồm vé và combo; không áp dụng mốc 60 phút hoặc điều kiện chưa check-in. Vé valid/used đều bị vô hiệu, giữ nguyên lịch sử check-in.
- Không cho hủy sự cố đối với suất đã xác nhận `completed`. Không tự đổi suất hoặc phát voucher.
- Suất hủy không được mở lại. Lý do, người hủy, vai trò, thời điểm và lịch sử đơn được giữ lại; yêu cầu lặp không ghi đè người/lý do đầu tiên.

## Giao diện và API

Vào **Quản trị → Suất chiếu**, tìm suất đang mở bán/đang chiếu, chọn **Hủy do sự cố**. Đọc phần ảnh hưởng, nhập lý do và đánh dấu xác nhận. Kết quả hiển thị số đơn hủy, phiên giữ ghế được giải phóng và yêu cầu hoàn tiền được xếp hàng. Đây không phải thông báo mọi giao dịch đã hoàn xong.

`POST /api/v1/admin/showtimes/:id/cancel`

```json
{ "reason": "Máy chiếu gặp sự cố, rạp không thể tiếp tục phục vụ." }
```

- 200: đã hủy hoặc phát lại yêu cầu đã hủy. Trả `showtimeId`, `status`, `reason`, `cancelledAtIso`, `alreadyCancelled`, `cancelledBookings`, `releasedHolds`, `refundJobs`.
- 400: ID/lý do không hợp lệ; 401: chưa đăng nhập; 403: sai vai trò/phạm vi; 404: không có suất; 409: suất đã kết thúc.
- Người dùng/role/phân công rạp được kiểm tra trực tiếp từ DB qua middleware, không chỉ tin JWT cũ.
- Lý do hiện trên thẻ suất hủy trong trang quản trị. Chính sách sự cố cũng hiển thị ở chi tiết booking.

## Transaction và chống tranh chấp

Core khóa dòng suất trước khi hủy, sau đó giải phóng hold, hủy booking, vô hiệu vé, ghi lịch sử và xếp hàng email/refund trong cùng transaction. Không gọi Payment/SMTP bên trong transaction hủy suất.

Tạo hold, chuyển hold thành booking và check-in lấy shared lock của suất trước các khóa hold/booking. Vì vậy, các thao tác đồng thời hoặc đang dùng layout cache cũ không thể bán/check-in vào suất sau khi transaction hủy đã commit. Callback thanh toán khóa booking và đọc lại trạng thái: tiền về sau khi hủy không làm sống lại đơn hoặc phát hành vé mới.

Sau commit, Core gửi seat delta để client tải lại trạng thái. WebSocket lỗi không làm mất kết quả hủy đã lưu.

## Hoàn tiền bền vững

- Migration thêm `core_refund_jobs`: mỗi giao dịch Payment có một job duy nhất. Enqueue trong cùng transaction hủy/đối soát, không mất yêu cầu khi Core khởi động lại.
- Dùng chung cho khách hủy, rạp hủy suất, callback thành công đến muộn và sai số tiền.
- Worker chạy trong Core mỗi 2 giây, xử lý tối đa 20 job/tick, nhận job bằng `FOR UPDATE SKIP LOCKED`, lease 120 giây và token riêng. Worker khác nhận lại job bị bỏ dở sau khi lease hết hạn.
- Dùng cùng idempotency key cho worker, callback và thao tác thử lại. Payment giữ refund ID ổn định và một refund cho mỗi giao dịch.
- Mạng lỗi, timeout hoặc kết quả chưa hoàn tất: backoff 2/4/8… tối đa 60 giây. Sau 8 lần lỗi, job dừng ở `failed`, booking báo hoàn tiền thất bại để quản lý thử lại tại **Quản lý đặt chỗ**. Không tự khôi phục booking/vé.
- Kiểm tra giao dịch, lý do và số tiền trong kết quả trước khi ghi hoàn thành. Callback thất bại đến sau callback thành công không làm lùi trạng thái đã hoàn.
- Refund toàn bộ có/không truyền số tiền cụ thể được Payment xem là cùng yêu cầu nếu giao dịch, lý do và số tiền thực tế giống nhau. Đổi lý do hoặc số tiền vẫn bị từ chối 409.
- Các job cũ trước migration không được tự suy đoán/backfill. Đơn cũ cần đối soát bằng chức năng hoàn tiền/thử lại hiện có; job mới được tạo cho các nghiệp vụ sau khi deploy.

Email ban đầu thông báo hủy và lý do, số tiền/trạng thái dự kiến. Khi hoàn xong, email thứ hai xác nhận tiền hoàn. Cả hai dùng notification outbox và khóa chống trùng riêng. Nội dung lý do được escape HTML.

## Triển khai

1. Merge thay đổi sau review/CI.
2. Deploy **Notification** trước để nhận payload email bổ sung `reason`/`isRefundUpdate`.
3. Deploy **Payment** với chuẩn hóa idempotency của refund toàn bộ.
4. Deploy **Core**, chạy migration `202612270003_incident_refunds.cjs` qua cơ chế migration khi khởi động hiện có. Không chạy seed đầy đủ trên cloud.
5. Deploy frontend. Không cần khóa/API key mới. Giữ cấu hình Payment/Notification, callback secret và SMTP đã có.
6. Thử trên suất test riêng, không hủy suất thật có khách chỉ để nghiệm thu.

Core cần chạy liên tục để worker tự xử lý job. Free instance bị sleep sẽ làm chậm xử lý; job vẫn được lưu và tiếp tục khi service chạy lại. Theo dõi job `failed`, `last_error_code`, số lần thử và trạng thái hoàn tiền trên booking. Lịch sử hủy/hoàn không được xóa khi dọn dữ liệu phim.

## Kiểm thử

- `tests/cinemas/showtime-incidents.test.ts`: phân quyền, lý do, phạm vi rạp, vé đã check-in/suất đang chiếu, giải phóng hold/đơn chưa trả, hủy đồng thời/lặp, giữ audit gốc, chặn check-in/đặt trên layout cũ, thanh toán muộn, retry khi Payment lỗi, lease và chống hai worker xử lý trùng.
- `tests/web/cancel-showtime-dialog.test.tsx`: xác nhận bắt buộc, giữ form và báo lỗi khi API thất bại.
- `tests/incident-email.test.ts`: escape lý do và phân biệt email hủy với email hoàn tiền thành công.
- Payment integration kiểm tra thêm phát lại hoàn tiền toàn bộ với số tiền tường minh, giữ refund ID và từ chối số tiền khác.
- WebSocket kiểm tra phát trạng thái `unavailable` khi suất bị hủy; client nhận delta và đọc lại trạng thái từ API.
- Các suite PostgreSQL hiện có kiểm tra callback lặp/đến muộn, sai số tiền, hết hạn, thử lại thanh toán và hoàn tiền, chạy trên database kiểm thử riêng.

### Kết quả kiểm tra local ngày 27/12/2026

- Unit/component: 72 file đạt, **889 test đạt**, 144 skipped do điều kiện môi trường. Không tính skipped là đã chạy đạt.
- Core trên PostgreSQL 17 riêng: **74 test đạt** ở 5 file, gồm **12 ca sự cố/hoàn tiền mới**.
- Payment trên database PostgreSQL riêng: **28 test integration đạt** ở 3 file.
- Nhóm WebSocket/hủy/email/dialog sau chỉnh cuối: **34 test đạt**.
- Typecheck toàn workspace, lint, format, build cả bốn workspace có script build, OpenAPI 3.1 và kiểm tra timestamp migration: đạt.
- Chưa deploy hoặc chạy lại E2E Compose/toàn luồng cloud trong thay đổi này. Email được xác minh ở mức payload/render/outbox, chưa gửi thư thử qua SMTP thật từ nhánh này.
