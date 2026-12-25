# reports (Frontend)

Mô-đun tổng quan quản trị và báo cáo (`api.ts`, `hooks.ts`, Recharts + xuất CSV), kết nối Core API `/api/v1/reports/*` (yêu cầu vai trò `admin` hoặc `manager`).

- `/admin` (`pages/admin-dashboard-page.tsx`): Tổng quan KPI vận hành.
- `/admin/reports` (`pages/admin-reports-page.tsx`): Biểu đồ doanh thu/vé bán/tỉ lệ lấp đầy và tải CSV.
