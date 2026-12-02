# Thiết kế CSDL — Giữ ghế, đặt chỗ, vé và check-in

- Phụ trách: **Nguyễn Anh Thái**.
- Database: **Core**.
- Trạng thái: **Chưa thiết kế — chủ mô-đun điền nội dung và gửi PR**.
- Sơ đồ riêng khi tạo: đặt file gốc và ảnh trong thư mục này, tên **bookings.drawio** và **bookings.png**, rồi thêm liên kết vào mục ERD bên dưới.

## 1. Phạm vi cần thiết kế

- Đề xuất bảng giữ ghế, đặt chỗ, chi tiết ghế/combo, vé và check-in.
- Ghi ràng buộc/index/transaction đảm bảo không bán cùng ghế hai lần trong một suất.
- Mô tả trạng thái đặt chỗ/vé, thời hạn giữ, lưu giá tại lúc đặt và điều kiện hủy.
- Guest có thể không gắn user; thống nhất dữ liệu tra cứu và bảo vệ thông tin cá nhân.
- Chốt với Chính mã tham chiếu giao dịch, callback lặp và thanh toán về muộn; không tạo foreign key sang database Payment.

## 2. ERD mô-đun

Chưa có. Vẽ bằng draw.io (file gốc và ảnh) hoặc viết Mermaid erDiagram trực tiếp tại mục này. Không tạo ảnh/file rỗng để giả định đã hoàn thành.

## 3. Danh sách bảng

Thay hàng hướng dẫn bằng các bảng thực tế đã đề xuất.

| Database      | Tên bảng tiếng Anh | Mục đích   | Người sở hữu    |
| ------------- | ------------------ | ---------- | --------------- |
| Điền database | Điền tên bảng      | Điền mô tả | Nguyễn Anh Thái |

## 4. Chi tiết từng bảng

Nhân bản phần này cho mỗi bảng; ghi tên bảng trước phần cột.

| Cột          | Kiểu PostgreSQL | Nullable | Mặc định | PK/FK/Unique/Check | Ý nghĩa |
| ------------ | --------------- | -------- | -------- | ------------------ | ------- |
| Điền tên cột | Điền kiểu       | Có/Không | Nếu có   | Ràng buộc cụ thể   | Mô tả   |

## 5. Quan hệ, chỉ mục và quy tắc

- Ghi quan hệ 1–n/n–n, hành vi khi xóa/cập nhật và nullable của FK.
- Ghi unique/check/index, truy vấn cần tối ưu và quy tắc trạng thái nếu có.
- Liên kết khác database chỉ là mã tham chiếu qua hợp đồng API, không phải FK xuyên database.

## 6. Phụ thuộc và câu hỏi cần review

- Điền mô-đun liên quan, nội dung cần thống nhất và kết quả sau review.

## 7. Migration và seed

- Chưa có migration nghiệp vụ cho bản thiết kế này. Sau khi duyệt, thêm liên kết đến file migration/seed thực tế ở services/<dịch vụ>/migrations và seeds.
- Bảng scaffold_metadata hiện tại chỉ là mẫu khung, không thay thế thiết kế nghiệp vụ.

## 8. Checklist bàn giao tuần 1 — 02–08/12/2026

- [ ] Có ERD mô-đun và danh sách bảng.
- [ ] Có cột, kiểu, khóa, quan hệ, ràng buộc và index.
- [ ] Các phụ thuộc đã trao đổi với thành viên liên quan.
- [ ] Leader đã review, ghi rõ điểm còn mở.
- [ ] Có migration/seed phần được giao triển khai tuần này; phần tuần sau được ghi rõ.
