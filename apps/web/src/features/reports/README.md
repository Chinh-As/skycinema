# reports (Frontend)

Mô-đun tổng quan quản trị và báo cáo (`api.ts`, `hooks.ts`, Recharts + xuất CSV), kết nối Core API `/api/v1/admin/reports/*` (yêu cầu vai trò `admin` hoặc `manager`).

- `/admin` (`pages/admin-dashboard-page.tsx`): Tổng quan KPI vận hành.
- `/admin/reports` (`pages/admin-reports-page.tsx`): Lọc ngày, rạp, phim và chu kỳ của biểu đồ. CSV giữ bộ lọc ngày, rạp và phim. Danh sách phim, rạp lấy từ `/filters` nên vẫn chọn được phim chưa phát sinh doanh thu.

Vé bán và doanh thu dùng ngày xác nhận đơn. Thẻ lấp đầy hiển thị số chỗ đã bán trên sức chứa của các suất trong kỳ theo ngày chiếu. Xem [hợp đồng báo cáo](../../../../../services/core/src/modules/reports/README.md).
