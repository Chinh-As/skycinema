# Thiết kế CSDL và ERD

**Bắt đầu ở đây:** mở file đúng tên mô-đun trong bảng dưới, điền thiết kế vào mẫu và gửi PR. Đây là nơi nhóm lưu thiết kế; bảng thật được tạo bằng migration trong từng backend.

## Mỗi người làm ở file nào?

| Thành viên         | File cần cập nhật                                                      | Nơi viết migration/seed sau khi duyệt                                             |
| ------------------ | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Nguyễn Lê Đức Nhật | [auth.md](auth.md)                                                     | services/core/migrations và seeds                                                 |
| Đặng Quốc An       | [movies.md](movies.md)                                                 | services/core/migrations và seeds                                                 |
| Phan Văn Việt      | [cinemas.md](cinemas.md)                                               | services/core/migrations và seeds                                                 |
| Nguyễn Anh Thái    | [bookings.md](bookings.md)                                             | services/core/migrations và seeds                                                 |
| Nguyễn Trung Chính | [payments-notifications-reports.md](payments-notifications-reports.md) | services/payment, notification; phần báo cáo nếu cần migration thì đặt trong Core |

## Cách nộp ERD

1. Mỗi người sửa file Markdown được giao: bảng, cột/kiểu, khóa, quan hệ, index, quy tắc và phụ thuộc.
2. Nếu dùng draw.io, lưu file gốc <mô-đun>.drawio và ảnh <mô-đun>.png tại docs/database, thêm liên kết trong file của mình. Hoặc dùng Mermaid erDiagram ngay trong Markdown để GitHub hiển thị.
3. Gửi PR kèm các câu hỏi cần thống nhất. Review thiết kế trong ngày 02–03/12; bàn giao phần tuần 1 chậm nhất 08/12/2026.
4. Leader tổng hợp sau khi review thành skycinema-erd.drawio và skycinema-erd.png (hoặc một file Mermaid chung). Các file tổng hiện **chưa được tạo** vì chưa có thiết kế đã duyệt.
5. Chủ mô-đun viết migration/seed phần mình sau khi thống nhất. Mọi thay đổi bảng/quan hệ tiếp theo phải cập nhật cả ERD và migration.

## Ranh giới cần giữ

- Core: tài khoản, phim, rạp, suất, giá, giữ ghế, đặt chỗ, vé và báo cáo.
- Payment: giao dịch/hoàn tiền/sự kiện thanh toán.
- Notification: yêu cầu và lịch sử gửi email.
- FK dùng trong cùng database; khác database trao đổi bằng mã tham chiếu và API.
- Tiền dùng số nguyên VND; thời điểm dùng timestamptz, hiển thị Asia/Ho_Chi_Minh.
- Không tự sửa bảng người khác sở hữu; ghi phụ thuộc trong thiết kế và review cùng nhau.
- Các file hiện là **mẫu để nhóm làm**, không phải ERD hoàn thiện hoặc lệnh tạo bảng tự động.
