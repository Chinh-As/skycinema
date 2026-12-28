# Thiết kế CSDL và ERD

**ERD tổng hợp đã có:** [skycinema-erd.md](skycinema-erd.md). Đối chiếu ngày 28/12/2026 với schema PostgreSQL thực của bộ Compose đã migrate main 8b72642: **Core 28, Payment 4, Notification 2 bảng nghiệp vụ**.

[Snapshot schema](schema-snapshot.json) lưu toàn bộ cột, PK/FK/check/unique và index, không chứa dữ liệu nghiệp vụ hay bí mật. Sơ đồ chỉ vẽ FK thật; tham chiếu logic/snapshot lịch sử và quan hệ xuyên service được ghi riêng.

## Tài liệu từng module

| Module                                       | Phụ trách                                           | File                                                                   |
| -------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------- |
| Auth/Users                                   | Nguyễn Lê Đức Nhật                                  | [auth.md](auth.md)                                                     |
| Movies/Genres                                | Đặng Quốc An                                        | [movies.md](movies.md)                                                 |
| Cinemas/Rooms/Seats/Showtimes/Pricing/Combos | Phan Văn Việt                                       | [cinemas.md](cinemas.md)                                               |
| Bookings/Holds/Tickets/Check-in              | Nguyễn Anh Thái                                     | [bookings.md](bookings.md)                                             |
| Payment/Notification/Reports                 | Nguyễn Trung Chính phối hợp các thành viên tích hợp | [payments-notifications-reports.md](payments-notifications-reports.md) |

Các bản đề xuất trong file module giữ nguyên mốc ngày của chúng, có thể còn mô tả tuần đầu. Không lấy câu “chưa có API/worker” trong bản thiết kế cũ thay cho migration/mã nguồn và ERD tổng hợp hiện hành.

## Nguồn chuẩn và nguyên tắc

- Migration trong từng `services/*/migrations` tạo schema; không sửa migration đã chạy để làm đẹp sơ đồ.
- Mỗi service chỉ đọc/ghi DB của mình. Không vẽ FK xuyên database Core/Payment/Notification.
- Tiền số nguyên VND; thời điểm lưu timestamptz và hiển thị Asia/Ho_Chi_Minh.
- Giữ rõ snapshot lịch sử và tham chiếu text không có FK. Không xóa dữ liệu đang có vé hiệu lực để làm demo lại.
- Khi thêm migration, cập nhật ERD và snapshot từ database local kiểm thử riêng; không sao chép dữ liệu khách hoặc khóa vào tài liệu.
