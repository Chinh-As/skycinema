# reports

Mô-đun báo cáo doanh thu, vé bán và tỉ lệ lấp đầy của Core (`reports.router.ts`, `reports.service.ts`, `reports.repository.ts`, `reports.openapi.ts`).

- `GET /api/v1/reports/summary`: tổng hợp KPI và chuỗi dữ liệu theo phim/rạp/thời gian (yêu cầu `admin` hoặc `manager`, giới hạn theo cụm rạp với `manager`).
- `GET /api/v1/reports/export.csv`: xuất báo cáo CSV UTF-8 theo khoảng ngày và bộ lọc.
