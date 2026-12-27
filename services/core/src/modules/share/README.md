# share

Trang chia sẻ phim dựng bằng SSR (TV2). Core dùng React tạo HTML hoàn chỉnh cho mỗi request để Facebook, Zalo và các ứng
dụng chat đọc được tên phim, mô tả, poster. Trang không hydrate; phần chính của web vẫn là SPA.

## Route

| Phương thức | Đường dẫn                | Kết quả                                                                                                                     |
| ----------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| GET         | `/share/movies/:movieId` | 200 trang phim kèm lịch chiếu · 404 phim nháp, ngừng hoặc không có · 429 mở quá nhiều lần · 503 chưa đọc được cơ sở dữ liệu |

Mọi trường hợp đều trả HTML. Trang lỗi có `noindex` và `Cache-Control: no-store`; trang phim được CDN giữ 10 giây.

## File

| File                                               | Vai trò                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| `share.router.ts`                                  | Route, giới hạn số lần mở, Content Security Policy, trang lỗi      |
| `movie-share-page.tsx`                             | Phần phim, lịch chiếu và thẻ Open Graph                            |
| `share-layout.tsx`                                 | Khung trang: nền trời, header, menu di động, footer                |
| `share-theme-switch.tsx`, `theme-switch-styles.ts` | Công tắc Ban ngày / Ban đêm, chép từ `theme-switch.tsx` của web    |
| `share-format.ts`                                  | Định dạng ngày, giờ, tiền theo Việt Nam; nhóm suất theo ngày → rạp |
| `share-styles.ts`                                  | CSS nhúng trong trang, hai bộ màu Ban ngày và Ban đêm              |
| `share.openapi.ts`                                 | Mô tả route trong Swagger (`/docs`)                                |

## Dữ liệu

Chỉ đọc, không có bảng riêng:

- `createMoviesRepository().getPublic()` của `movies`: chỉ phim `active` (bảng `movies`, `genres`, `movie_genres`).
- `listScreenings(..., 'public')` của `cinemas`: chỉ suất đang bán, đủ giá, chưa chiếu (bảng `showtimes`, `rooms`,
  `cinemas`, `seats`, `price_rules`). Hiện tối đa 100 suất, nhiều hơn thì có link sang trang phim.

## Khi sửa

- Trang phải giống `/movies/:movieId`. Màu, header, footer, công tắc, khối thông tin phim, vé giờ chiếu chép từ `apps/web/src/styles.css` và
  `apps/web/src/components`; đổi ở web thì sửa cả ở đây.
- Trang không biết khách đã đăng nhập hay chưa nên luôn hiện Đăng nhập và Đăng ký. Không gọi `/auth/refresh` từ đây.
- Nút **Xem thêm** là `<details>`, mở mô tả và diễn viên bằng CSS `:has()`, nên không cần JavaScript.
- CSP chặn thuộc tính `style`; mọi kiểu dáng phải nằm trong `share-styles.ts`.
- Trang cần `/theme-init.js`, `/share-page.js`, `/fonts/*.woff2`, `/images/sky/*`, `/images/footer/*`, `/tmdb-logo.svg`
  do web cung cấp.
- `APP_PUBLIC_URL` phải là địa chỉ web khách mở, vì thẻ Open Graph cần link đầy đủ.
- `/share/*` được chuyển về Core trong `apps/web/vercel.json`, `apps/web/nginx.conf`, `apps/web/vite.config.ts`.
- Trên Vercel, máy quét của Facebook, WhatsApp, Telegram, X, Discord, LinkedIn, Slack mở `/movies/:movieId` cũng nhận
  trang này. Không thêm chữ `Zalo` vào danh sách: trình duyệt trong app Zalo cũng có chữ đó, khách sẽ không vào được SPA.

## Kiểm thử

```bash
npx vitest run tests/share-page.test.ts tests/web/share-button.test.tsx
npx playwright test tests/e2e/movie-share.spec.ts
npx tsx scripts/measure-share-page.ts http://localhost:8080
```

Test có PostgreSQL cần `MOVIES_TEST_DATABASE_URL`. Script đo so sánh `/movies/:movieId` (CSR) với trang này (SSR) trên
điện thoại và mạng giả lập; muốn dùng Chrome có sẵn thì đặt `PLAYWRIGHT_CHANNEL=chrome`.
