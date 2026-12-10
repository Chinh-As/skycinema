# Tích hợp Payment với Core — tuần 1

- Tạo/tra cứu giao dịch nội bộ, simulator và callback sender/worker đã được triển khai local; xem [README Payment](../../../README.md).
- Theo `proxy.md` của Thái: frontend chỉ gọi Core; Core kiểm tra chủ đơn. Core gọi Payment với `X-Service-Secret`; checkoutUrl là URL đầy đủ `/payments?bookingRef=<bookingCode>` trên frontend đã cấu hình. Không gửi secret xuống browser.
- Core tính số tiền/hạn thanh toán; Payment không đọc database Core. Schema local dùng `packages/contracts/src/payment.ts`; khi ghép PR Thái, loại bỏ schema trùng trong index.
- Callback HMAC-SHA256 theo raw body và timestamp giây, retry giữ event ID. Đã kiểm thử bằng Core giả lập; chưa ghép endpoint callback Core thật.
- Hoàn tiền: theo hợp đồng mới Core khởi động lời gọi refund API của Payment, không tự hoàn chỉ vì ACK có `refundRequired`. Refund và email vé thuộc tích hợp tuần 2; hiện worker chỉ lưu cờ để đối soát.
- UI tuần 1 dùng dữ liệu mẫu, không gọi Payment hay Core. Xem `apps/web/src/features/payments/README.md` và `docs/week-1-chinh.md`.
