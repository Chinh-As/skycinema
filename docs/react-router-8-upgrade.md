# Nâng React Router 8

Nhánh `feat/react-router-8`, dựa trên main `d0cf297`.

## Thay đổi

- Thay dependency `react-router-dom` 7 bằng `react-router` 8.5.5.
- Các API route/component/hook import từ `react-router`; entry trình duyệt dùng `RouterProvider` từ `react-router/dom`.
- Bộ test ngoài workspace web khai báo `react-router` 8 ở devDependencies của workspace gốc, dùng chung một phiên bản với frontend.
- Cập nhật mức tối thiểu Node >=22.22.0, React/React DOM >=19.2.7 và types >=19.2.0. Lockfile hiện có React 19.3.1 nên không cần thay runtime React.
- Giữ Data Mode và cấu trúc route hiện có. Chưa thêm loader/action, useReducer hoặc SSR.

Tham khảo hướng dẫn chính thức: https://reactrouter.com/upgrading/v7

## Kiểm chứng

- Frontend typecheck và production build: đạt.
- ESLint và git diff --check: đạt.
- Vitest: 606 đạt, 128 bỏ qua do không bật hạ tầng tích hợp cho các bài đó.
- E2E Chromium: bài auth screens/Guest/Admin route protection đạt, gồm các viewport 360/768/1280 px. Dùng Core Docker thử nghiệm, không chạy trên cloud.
- npm audit --omit=dev: không có lỗ hổng.
- npm ls xác nhận chỉ có react-router 8.5.5, không còn react-router-dom trong dependency tree.

Chưa chạy toàn bộ bộ E2E, và chưa thử gộp với PR #51. Nếu #51 chưa chuyển import sang Router 8, cần đổi các import react-router-dom còn lại khi tích hợp.
