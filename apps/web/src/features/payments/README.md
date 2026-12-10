# payments — Bàn giao giao diện mẫu tuần 1

Phụ trách: Nguyễn Trung Chính. Route khách hàng dùng layout chung hiện có:

- `/payments?bookingRef=SKY-DEMO-0001`: thông tin phim/rạp/suất/ghế/combo mẫu, tổng 305.000 đ, đồng hồ 5 phút, xác nhận kết quả mô phỏng.
- `/payments/result?bookingRef=SKY-DEMO-0001`: chờ, thành công, thất bại, hết hạn; đọc phiên mẫu trong bộ nhớ/sessionStorage, không lấy kết quả từ URL.

Đây là bản xem trước, không gọi API, không thu tiền, không giữ ghế, không cấp vé. Chỉ hỗ trợ mã mẫu trên; đơn khác không được thay bằng mẫu âm thầm. Không chứa service secret. Query `status=succeeded` không tạo kết quả thành công.

## Nút và điều hướng

- Thành công/thất bại → dialog xác nhận → trang kết quả; đóng dialog không đổi trạng thái.
- Xem kết quả mẫu → trang kết quả với trạng thái đang có.
- Bắt đầu lượt mô phỏng mới → reset phiên mẫu 5 phút, chỉ dùng trong preview.
- Quay lại cổng mô phỏng → `/payments`; Về trang chủ → `/`.
- Bộ nút “Xem các trạng thái mẫu” phục vụ review 4 trạng thái, không sửa dữ liệu server.

Thông tin cố định tại `demo-payment.ts`; state/đồng hồ trong `payment-preview-layout.tsx`; CSS có tiền tố `payment-preview`, dùng token chung. Hiệu ứng xuất hiện 180ms, bỏ khi `prefers-reduced-motion: reduce`. Không thay layout, theme hay component chung của An.

Khi ghép PR giao diện của An: giữ thư mục `features/payments`, thêm route parent `payments` dùng `PaymentPreviewLayout` với hai route con index/result, bỏ placeholder tương ứng. Button và Dialog dùng API chung hiện có. Chưa merge PR của An trong lần làm này.

## Kiểm thử

`npm test -- tests/payment-preview.test.ts`: biên hết hạn, không đổi kết quả terminal, dữ liệu lưu hỏng, xác nhận/đóng, điều hướng, tải lại, URL giả kết quả, đơn không hỗ trợ, lỗi storage.

`npm run test:e2e -- tests/e2e/payment-preview.spec.ts`: browser thật, không gọi `/api`, điều hướng, tải lại và 360/768/1280px. Chạy Vite hoặc web Compose trước, đặt `E2E_BASE_URL` nếu dùng port 5173. Ảnh ở `test-results/`.

Tuần 2: thay nguồn preview bằng Core BFF sau khi có hợp đồng endpoint và quyền chủ đơn. Không bật preview này thành cổng thanh toán thật bằng cách tin sessionStorage hoặc query string.

## Đồng bộ nền Sky của An — PR #5, c7f74ab

- Đã đọc design.md, dùng SkyBand, page-container, Fraunces, token nền Sky, Badge/Button/Dialog/EmptyState và lib/format.ts của An. CSS riêng chỉ bố trí tính năng, không khai báo màu hex hay font riêng, không thêm animation riêng.
- Bản local đã áp dụng frontend của An, giữ nguyên backend và phần Payment; chưa merge PR hoặc push. Hai placeholder payment được thay bằng route thật; các route của thành viên khác giữ theo bản An.
- CustomerLayout của An remount khi đổi pathname. Kết quả demo được ghi trước điều hướng; nếu storage bị chặn thì chuyển snapshot mẫu đã kiểm tra schema qua navigation state. Đây chỉ là dữ liệu preview, không phải chứng cứ thanh toán thật.
- E2E kiểm tra cả day/dawn/dusk, 360/768/1280px và chuyển trang khi storage không ghi được.
