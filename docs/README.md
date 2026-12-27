# Tài liệu làm việc SkyCinema

- [Hủy suất do sự cố rạp và hàng đợi hoàn tiền](showtime-incidents-and-refunds.md).

- [Bàn giao vận hành rạp của Việt](cinemas-handover-viet.md) · [Nghiệm thu cloud](cinemas-cloud-2026-12-26.md) · [Kịch bản demo](cinemas-demo-viet.md).

- [Brief dựng UI: nội dung từng trang, nút điều hướng và hiệu ứng](screens-and-navigation.md).

- [Quy tắc giao diện chung](design.md): theme, typography, layout, component, responsive và checklist review.

- [Thiết kế CSDL và nơi nộp ERD](database/README.md): thành viên sửa file mô-đun của mình; leader tổng hợp sau review.
- API hiện xem trên Swagger của từng dịch vụ khi chạy local; hợp đồng nghiệp vụ được từng chủ API bổ sung từ schema trong mã nguồn.

Đây là nơi nộp tài liệu thực tế trong quá trình làm. Chưa có ERD hoàn chỉnh; các file thiết kế bên dưới là mẫu làm việc, không phải thiết kế đã duyệt.

## Bàn giao tuần 1 — Chính

- [Sản phẩm, vị trí mã nguồn và hướng dẫn demo](week-1-chinh.md).
- Giao diện mẫu: `/payments?bookingRef=SKY-DEMO-0001` và `/payments/result?bookingRef=SKY-DEMO-0001`; đủ chờ/thành công/thất bại/hết hạn, chưa nối Core thật.

- [Nhập và bổ sung dữ liệu phim từ TMDB](tmdb-import.md).

- [Env cho thành viên kết nối Core cloud](team-cloud-env.md).

- [Quy chuẩn env toàn nhóm: local, Compose và cloud](environment.md).

- [Gửi email vé QR tới Gmail và cấu hình SMTP cloud](email-gmail-cloud.md).
