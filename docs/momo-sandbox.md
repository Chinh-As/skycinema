# MoMo Sandbox cho SkyCinema

Tích hợp này chỉ gọi `https://test-payment.momo.vn`, không dùng tiền thật và không hỗ trợ cổng production. Mặc định vẫn là `PAYMENT_GATEWAY=simulator`; không bật Sandbox khi chưa có bộ khóa của chính dự án.

## Chuẩn bị tài khoản

1. Đăng ký/đăng nhập [MoMo Business](https://business.momo.vn/) và làm theo hướng dẫn cấp môi trường thử nghiệm của MoMo.
2. Lấy **Partner Code**, **Access Key**, **Secret Key** của môi trường Sandbox. Không dùng khóa minh họa trên mạng, không commit khóa và không gửi khóa trong chat.
3. Chuẩn bị tài khoản/ứng dụng thử nghiệm theo [hướng dẫn MoMo Developers](https://developers.momo.vn/v3/docs/payment/api/wallet/onetime/). Khả năng cấp tài khoản/khóa phụ thuộc MoMo; chưa có khóa thì chỉ kiểm thử tự động với HTTP giả lập được.

## Cấu hình sau khi có khóa

Trên **Payment service**, đặt:

```env
PAYMENT_GATEWAY=momo_sandbox
PAYMENT_SIMULATION_ENABLED=false
PAYMENT_CALLBACK_ENABLED=true
PAYMENT_FRONTEND_URL=https://skycinema-ecru.vercel.app
MOMO_PARTNER_CODE=<Sandbox Partner Code>
MOMO_ACCESS_KEY=<Sandbox Access Key>
MOMO_SECRET_KEY=<Sandbox Secret Key>
MOMO_IPN_URL=https://skycinema-payment.onrender.com/api/v1/payments/momo/ipn
MOMO_TIMEOUT_MS=30000
```

Giữ nguyên cấu hình callback Payment → Core và các secret nội bộ đang khớp nhau. `MOMO_IPN_URL` phải là HTTPS public trỏ tới Payment, không phải trang web, không có query. Khi chạy local, cần một HTTPS endpoint có thể nhận IPN từ Internet; `localhost` không dùng làm IPN được.

Trên **Core**, đặt `PAYMENT_SIMULATION_ENABLED=false`, giữ `PAYMENT_CALLBACK_ENABLED=true` và URL/secret kết nối Payment hiện tại. Không đặt khóa MoMo trên frontend hoặc dùng tiền tố `VITE_`.

Chạy migration Payment trước khi dùng code mới (`npm run db:migrate -w @skycinema/payment`); start-cloud của Payment cũng tự chạy migration. Deploy Payment, Core và web tương thích cùng đợt. Chưa bật các biến trên cloud nếu chưa hoàn thành cấp khóa.

## Luồng và xử lý lỗi

- Core tạo giao dịch nhanh, Payment lưu công việc trước khi gọi MoMo. Trang thanh toán tự cập nhật và hiện **Mở MoMo Sandbox** khi có URL hợp lệ.
- Create trả `resultCode=0` chỉ có nghĩa giao dịch đã khởi tạo. Trình duyệt quay về và query `resultCode` không xác nhận thanh toán.
- Payment xác minh IPN bằng HMAC, đối chiếu partner/order/request/amount và chỉ ghi thành công với mã giao dịch hợp lệ. IPN được nhận trả HTTP 204. API query đối soát khi thiếu IPN.
- HTTP dùng timeout tối thiểu 30 giây, không giữ khóa DB trong lúc gọi MoMo. Lease và trạng thái được lưu trong DB; khi timeout/crash, worker query trước khi gửi lại cùng mã order/request, không tạo mã thanh toán mới để xử lý kết quả chưa rõ.
- Thông báo trùng không phát sinh thêm callback thành công. Thanh toán đến sau khi đơn hết hạn/hủy vẫn chuyển về Core để hoàn tiền, không phục hồi vé.
- Hoàn tiền được lưu `pending`, chỉ ghi hoàn thành và gửi callback/email khi MoMo xác nhận. Query hoàn tiền phải khớp đúng refund order và số tiền; không dùng kết quả của refund khác.
- Chờ hoàn tiền không tiêu hao ngân sách 8 lần lỗi của Core. Hoàn thất bại cần quản lý kiểm tra; không tự đánh dấu đã hoàn.
- Sau 24 giờ kể từ hết hạn, worker dừng query giao dịch thanh toán chưa rõ và lưu `MOMO_RECONCILIATION_REQUIRED`. Quản lý phải đối soát các dòng này trên MoMo; IPN thành công muộn vẫn được nhận. Hoàn tiền chưa rõ vẫn được query định kỳ.
- Nếu quay lại simulator, giữ bộ khóa/IPN/callback để xử lý giao dịch MoMo tồn đọng. Các giao dịch MoMo cũ luôn bị chặn ở endpoint mô phỏng.

## Nghiệm thu với tài khoản Sandbox thật

1. Đặt vé → mở MoMo → thanh toán → xác nhận đơn, QR và email.
2. Từ chối/thất bại → thử lại khi còn hạn; kiểm tra không dùng giao dịch thất bại cũ.
3. Đóng trình duyệt trước khi quay lại; IPN vẫn xác nhận đơn. Gửi IPN trùng và sai chữ ký; chỉ kết quả hợp lệ được ghi.
4. Giữ ghế hết hạn, rồi nhận thanh toán muộn: không phát hành vé; tạo yêu cầu hoàn tiền.
5. Hủy suất do sự cố, cả vé đã check-in: chặn bán/check-in, hoàn đủ vé và combo, email hoàn thành, QR cũ bị từ chối. Kiểm tra mã hoàn và số tiền trên cổng MoMo Sandbox.
6. Đối chiếu báo cáo: đơn thất bại/hết hạn không là doanh thu; đơn hoàn đã trừ đúng số tiền.

Không ghi nhận đã nghiệm thu MoMo thật chỉ dựa vào test HTTP giả lập. Chưa có merchant keys thì các bước trên còn chờ.

## Kết quả kiểm tra mã nguồn ngày 27/12/2026

- 1.201 test của dự án qua, coverage statements 77,71%, branches 66,23%.
- 35 test tích hợp Payment trên PostgreSQL qua; trong đó 7 test kiểm tra luồng MoMo với HTTP giả lập, gồm lease bị bỏ dở, hết hạn, IPN trùng/sai chữ ký, thanh toán muộn, timeout và hoàn tiền.
- Typecheck, ESLint, build, kiểm tra migration và OpenAPI qua.
- Chưa có tài khoản/khóa merchant Sandbox, vì vậy chưa xác minh giao dịch hoặc hoàn tiền với máy chủ MoMo thật, chưa bật gateway MoMo trên cloud.

## Tài liệu giao thức

- [Create captureWallet](https://developers.momo.vn/v3/docs/payment/api/wallet/onetime/)
- [IPN và HTTP 204](https://developers.momo.vn/v3/docs/payment/api/result-handling/notification/)
- [Query](https://developers.momo.vn/v3/docs/payment/api/payment-api/query/)
- [Refund và query refund](https://developers.momo.vn/v3/docs/payment/api/payment-api/refund/)
- [Mã kết quả](https://developers.momo.vn/v3/docs/payment/api/result-handling/resultcode/)
- [Idempotency](https://developers.momo.vn/v3/docs/payment/api/result-handling/idempotency/)
