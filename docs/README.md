# Tài liệu SkyCinema

## Hồ sơ hiện hành - 28/12/2026

- [README và cách chạy](../README.md).
- [ERD tổng hợp ba database](database/skycinema-erd.md) và [snapshot đầy đủ cột/constraint/index](database/schema-snapshot.json).
- [Kết quả kiểm thử, coverage, E2E và hiệu năng](testing/acceptance-2026-12-28.md).
- [Bằng chứng hardening local](evidence/hardening-20261228.json) và [rollout Ed25519](service-auth-ed25519.md).

Các phần hardening mới còn local tại lúc cập nhật, chưa push/deploy/đổi cấu hình Render. Video/PDF báo cáo cuối không nằm trong đợt soạn hồ sơ này.

## Hướng dẫn chức năng và vận hành

- [Môi trường local/Compose/cloud](environment.md), [env dùng chung](team-cloud-env.md).
- [Hủy suất do sự cố và hoàn tiền](showtime-incidents-and-refunds.md).
- [triển khai Payment/Notification](deploy-payment-notification.md), [SMTP/Gmail](email-gmail-cloud.md).
- [Nhập dữ liệu TMDB](tmdb-import.md).
- [Trang và điều hướng](screens-and-navigation.md), [quy tắc giao diện](design.md).
- [Bàn giao rạp](cinemas-handover-viet.md), [nghiệm thu](cinemas-acceptance.md), [đo hiệu năng](cinemas-performance.md).

## Biên bản lịch sử

[Tuần 1 của Chính](week-1-chinh.md), [rà Docker/frontend 26/12](architecture-docker-audit.md), [nâng Router 8](react-router-8-upgrade.md) và các biên bản cloud ngày cũ phản ánh mốc ghi trong từng file. Các câu “chưa triển khai/chưa có loader/action/reducer” trong biên bản cũ không mô tả trạng thái hiện hành; đối chiếu README, mã nguồn và báo cáo 28/12 ở trên.
