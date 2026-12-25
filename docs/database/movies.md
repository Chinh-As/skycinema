# Thiết kế CSDL — Phim và thể loại

- Phụ trách: **Đặng Quốc An**.
- Database: **Core** (`sky_core`, PostgreSQL 17).
- Trạng thái: **Đã hoàn thiện bản đề xuất — chờ review của leader và Phan Văn Việt (liên kết phim–suất chiếu)**.
- Sơ đồ ERD: viết bằng Mermaid `erDiagram` tại Mục 2 (khi tổng hợp ERD nhóm cần ảnh riêng sẽ bổ sung `movies.drawio` và `movies.png`).

---

## 1. Phạm vi cần thiết kế

- **Phần tuần 1 (đã có migration/seed):**
  - Bảng thể loại (`genres`).
  - Bảng phim (`movies`): thông tin hiển thị, thời lượng, ngày khởi chiếu, nhãn tuổi, trạng thái, ảnh, trailer, thứ tự phim nổi bật và cột phục vụ tìm kiếm không dấu.
  - Bảng nối phim–thể loại (`movie_genres`), quan hệ nhiều–nhiều.
- **Không thuộc mô-đun này:**
  - Suất chiếu, phòng, định dạng 2D/3D/IMAX, khung giờ: thuộc bảng `showtimes` của Phan Văn Việt. Mô-đun phim **không tạo bảng lịch chiếu thứ hai**; trang chi tiết phim, `/showtimes` và bộ lọc rạp/ngày/định dạng/khung giờ đọc dữ liệu suất chiếu của Việt.
  - Trợ lý LLM (mở rộng) chỉ đọc dữ liệu công khai qua API phim và suất chiếu, không cần bảng riêng ở tuần 1.
- **Nguyên tắc:**
  - Phim đã có suất chiếu thì **không xóa cứng**, chuyển sang `inactive` để giữ lịch sử suất, đặt chỗ và vé.
  - Trạng thái "Đang chiếu / Sắp chiếu" **suy ra từ `release_date`** theo giờ `Asia/Ho_Chi_Minh`, không lưu thành cột.

---

## 2. ERD mô-đun

```mermaid
erDiagram
    movies ||--o{ movie_genres : "có"
    genres ||--o{ movie_genres : "gắn cho"
    movies ||--o{ showtimes : "được chiếu (bảng của Việt)"

    genres {
        uuid id PK
        varchar name "UNIQUE theo LOWER(name)"
        varchar slug UK
        timestamptz created_at
        timestamptz updated_at
    }
    movies {
        uuid id PK
        varchar title
        varchar original_title "NULL"
        text description
        smallint duration_minutes "1-600"
        date release_date
        varchar age_rating "P K T13 T16 T18"
        varchar status "draft active inactive"
        varchar poster_url "NULL"
        varchar backdrop_url "NULL"
        varchar trailer_url "NULL"
        varchar director "NULL"
        varchar cast_members "NULL"
        smallint featured_rank "NULL hoặc 1-20"
        text search_text "cột sinh tự động"
        timestamptz created_at
        timestamptz updated_at
    }
    movie_genres {
        uuid movie_id PK, FK
        uuid genre_id PK, FK
    }
    showtimes {
        uuid id PK
        uuid movie_id FK "ON DELETE RESTRICT, Việt sở hữu"
    }
```

_`showtimes` chỉ vẽ để thể hiện điểm nối; bảng do Phan Văn Việt thiết kế trong [cinemas.md](cinemas.md) và tạo bằng migration riêng._

---

## 3. Danh sách bảng

| Database | Tên bảng tiếng Anh | Mục đích                                                      | Người sở hữu |
| -------- | ------------------ | ------------------------------------------------------------- | ------------ |
| Core     | `genres`           | Danh mục thể loại phim, dùng cho lọc và trang quản trị        | Đặng Quốc An |
| Core     | `movies`           | Thông tin phim hiển thị cho khách, quản trị và nguồn cho suất | Đặng Quốc An |
| Core     | `movie_genres`     | Liên kết nhiều–nhiều giữa phim và thể loại                    | Đặng Quốc An |

---

## 4. Chi tiết từng bảng

### 4.1. `genres`

| Cột          | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                                   | Ý nghĩa                                       |
| ------------ | --------------- | -------- | ------------------- | ---------------------------------------------------- | --------------------------------------------- |
| `id`         | `uuid`          | Không    | `gen_random_uuid()` | PK                                                   | Mã thể loại                                   |
| `name`       | `varchar(50)`   | Không    |                     | CHECK `btrim(name) <> ''`; UNIQUE theo `LOWER(name)` | Tên hiển thị, ví dụ "Tâm lý"                  |
| `slug`       | `varchar(60)`   | Không    |                     | UNIQUE; CHECK `^[a-z0-9]+(-[a-z0-9]+)*$`             | Mã trên URL bộ lọc, ví dụ `?genre=tam-ly`     |
| `created_at` | `timestamptz`   | Không    | `now()`             |                                                      | Thời điểm tạo                                 |
| `updated_at` | `timestamptz`   | Không    | `now()`             |                                                      | Thời điểm sửa gần nhất (tầng API gán khi sửa) |

### 4.2. `movies`

| Cột                | Kiểu PostgreSQL | Nullable | Mặc định            | PK/FK/Unique/Check                       | Ý nghĩa                                                               |
| ------------------ | --------------- | -------- | ------------------- | ---------------------------------------- | --------------------------------------------------------------------- |
| `id`               | `uuid`          | Không    | `gen_random_uuid()` | PK                                       | Mã phim, dùng trong `/movies/:movieId`                                |
| `title`            | `varchar(200)`  | Không    |                     | CHECK `btrim(title) <> ''`               | Tên phim tiếng Việt                                                   |
| `original_title`   | `varchar(200)`  | Có       |                     |                                          | Tên gốc, cũng được tìm kiếm                                           |
| `description`      | `text`          | Không    | `''`                |                                          | Tóm tắt nội dung                                                      |
| `duration_minutes` | `smallint`      | Không    |                     | CHECK `BETWEEN 1 AND 600`                | Thời lượng (phút), dùng tính giờ kết thúc suất                        |
| `release_date`     | `date`          | Không    |                     |                                          | Ngày khởi chiếu; dùng suy ra Đang chiếu / Sắp chiếu                   |
| `age_rating`       | `varchar(3)`    | Không    |                     | CHECK `IN ('P','K','T13','T16','T18')`   | Phân loại phim theo quy định Việt Nam                                 |
| `status`           | `varchar(10)`   | Không    | `'draft'`           | CHECK `IN ('draft','active','inactive')` | Vòng đời phim (Mục 5.3)                                               |
| `poster_url`       | `varchar(500)`  | Có       |                     |                                          | Poster dọc 2:3 cho lưới phim                                          |
| `backdrop_url`     | `varchar(500)`  | Có       |                     |                                          | Ảnh ngang cho carousel "Phim nổi bật" và trang chi tiết               |
| `trailer_url`      | `varchar(500)`  | Có       |                     |                                          | Link trailer                                                          |
| `director`         | `varchar(200)`  | Có       |                     |                                          | Đạo diễn                                                              |
| `cast_members`     | `varchar(500)`  | Có       |                     |                                          | Diễn viên (không đặt tên `cast` vì trùng từ khóa SQL; API trả `cast`) |
| `featured_rank`    | `smallint`      | Có       |                     | CHECK `NULL` hoặc `BETWEEN 1 AND 20`     | Thứ tự trong carousel trang chủ; `NULL` = không nổi bật               |
| `search_text`      | `text`          | Có       | (cột sinh)          | `GENERATED ALWAYS AS (...) STORED`       | `LOWER(unaccent(title + original_title))`, phục vụ tìm kiếm không dấu |
| `created_at`       | `timestamptz`   | Không    | `now()`             |                                          | Thời điểm tạo                                                         |
| `updated_at`       | `timestamptz`   | Không    | `now()`             |                                          | Thời điểm sửa gần nhất (tầng API gán khi sửa)                         |

### 4.3. `movie_genres`

| Cột        | Kiểu PostgreSQL | Nullable | Mặc định | PK/FK/Unique/Check                            | Ý nghĩa  |
| ---------- | --------------- | -------- | -------- | --------------------------------------------- | -------- |
| `movie_id` | `uuid`          | Không    |          | PK kép; FK → `movies.id` `ON DELETE CASCADE`  | Phim     |
| `genre_id` | `uuid`          | Không    |          | PK kép; FK → `genres.id` `ON DELETE RESTRICT` | Thể loại |

---

## 5. Quan hệ, chỉ mục và quy tắc

### 5.1. Quan hệ và hành vi xóa/cập nhật

- `movies` n–n `genres` qua `movie_genres`. PK kép `(movie_id, genre_id)` chặn gắn trùng.
- `movie_genres.movie_id → movies.id`: `ON DELETE CASCADE`, xóa phim (chưa có suất) thì gỡ luôn liên kết thể loại.
- `movie_genres.genre_id → genres.id`: `ON DELETE RESTRICT`, thể loại đang gắn cho phim không xóa được; API trả `409 GENRE_IN_USE`.
- **Đề xuất cho Việt:** `showtimes.movie_id uuid NOT NULL REFERENCES movies(id) ON DELETE RESTRICT`. Phim đã có suất thì DB chặn xóa (mã lỗi PostgreSQL `23503`), API trả `409 MOVIE_HAS_SHOWTIMES` và giao diện gợi ý "Ngừng hoạt động".
- Không có FK xuyên database; mô-đun phim không liên kết trực tiếp với Payment/Notification.

### 5.2. Chỉ mục

| Tên index                        | Bảng           | Biểu thức / Cột                                                       | Mục đích tối ưu                                                           |
| -------------------------------- | -------------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `idx_movies_search_text_trgm`    | `movies`       | `GIN (search_text gin_trgm_ops)`                                      | Tìm kiếm và autocomplete `search_text LIKE '%từ khóa%'`                   |
| `idx_movies_status_release_date` | `movies`       | `(status, release_date)`                                              | Tab Đang chiếu / Sắp chiếu, danh sách khách, sắp xếp theo ngày khởi chiếu |
| `idx_movies_featured_rank`       | `movies`       | `(featured_rank) WHERE featured_rank IS NOT NULL AND status='active'` | Carousel "Phim nổi bật" trang chủ (index một phần, rất nhỏ)               |
| `uq_genres_name_lower`           | `genres`       | `UNIQUE (LOWER(name))`                                                | Chống trùng tên thể loại không phân biệt hoa thường                       |
| `idx_movie_genres_genre_id`      | `movie_genres` | `(genre_id)`                                                          | Lọc phim theo thể loại (PK kép bắt đầu bằng `movie_id` không dùng được)   |

_(PK `movies.id`, `genres.id`, `movie_genres (movie_id, genre_id)` và UNIQUE `genres.slug` đã có index tự động. Sắp xếp theo `title` chưa đánh index vì bảng phim nhỏ; sẽ kiểm chứng bằng `EXPLAIN ANALYZE` trong báo cáo.)_

### 5.3. Quy tắc nghiệp vụ

- **Vòng đời phim:** `draft` (nháp, khách không thấy) → `active` (hiển thị cho khách, được tạo suất) → `inactive` (ngừng hoạt động, khách không thấy, giữ lịch sử). Admin có thể kích hoạt lại `inactive` → `active`. DB chỉ CHECK giá trị; chuyển trạng thái hợp lệ do tầng service kiểm tra.
- **Đang chiếu / Sắp chiếu:** Đang chiếu = `status='active' AND release_date <= (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`; Sắp chiếu = `active` và `release_date` lớn hơn hôm nay.
- **Xóa phim:** chưa có suất → xóa cứng; đã có suất → bị chặn, dùng "Ngừng hoạt động".
- **Tìm kiếm không dấu:** cần 2 extension `unaccent` và `pg_trgm` (trusted extension, chủ database tạo được, không cần superuser) và hàm `immutable_unaccent(text)` (bọc `unaccent` với từ điển cố định để dùng được trong cột sinh và index). Từ khóa cũng được bỏ dấu, chữ thường trước khi so.
- **Bảo mật:** truy vấn qua Knex với tham số ràng buộc; `sort` chỉ nhận cột trong allowlist (`release_date`, `title`, `created_at`); `pageSize ≤ 100`; zod kiểm tra mọi đầu vào. Tên phim lưu nguyên văn (kể cả `<script>`), React escape khi hiển thị.
- **Định dạng 2D/3D/IMAX và khung giờ** thuộc suất chiếu. Khung giờ tính từ giờ bắt đầu suất theo giờ Việt Nam: sáng < 12:00, chiều 12:00–17:00, tối 17:00–22:00, khuya ≥ 22:00.

---

## 6. Phụ thuộc và câu hỏi cần review

1. **Với Phan Văn Việt (`showtimes`) — chờ Việt xác nhận qua review:**
   - Thống nhất `showtimes.movie_id uuid NOT NULL REFERENCES movies(id) ON DELETE RESTRICT`.
   - Migration của An là `202612070001_movies_schema.cjs`; migration tạo `showtimes` cần có mốc thời gian lớn hơn để chạy sau. Nếu đã đặt mốc nhỏ hơn thì tạo cột trước, thêm FK ở migration sau (giống cách Nhật làm với `cinema_id`).
   - Định dạng 2D/3D/IMAX lưu ở `showtimes` (cùng một phim có nhiều định dạng), không lưu ở `movies`.
   - Giờ bắt đầu suất dùng `starts_at timestamptz`; khung giờ lọc theo Mục 5.3.
   - Đề xuất index `showtimes (movie_id, starts_at)` cho trang chi tiết phim và `(cinema_id, starts_at)` cho lọc theo rạp.
   - Khi tạo suất chỉ chấp nhận phim `status = 'active'`; mô-đun phim sẽ cung cấp hàm kiểm tra cho mô-đun suất chiếu gọi (cùng service Core).
   - API lịch chiếu theo phim: đề xuất Việt cung cấp (`GET /api/v1/showtimes?movieId=...`), mô-đun phim gọi lại để hiển thị và lọc.
2. **Với Thái (`bookings`):** đặt chỗ/vé tham chiếu suất chiếu, không tham chiếu trực tiếp `movies`; tên phim trên vé lấy qua `showtimes → movies`.
3. **Với Chính (báo cáo):** thống kê theo phim JOIN `showtimes → movies`; phim `inactive` vẫn còn trong DB nên báo cáo lịch sử không bị mất.
4. **Với leader:** review ERD, danh sách bảng và dải id cố định của seed (`00000000-0000-4000-8000-0000000002xx` cho thể loại, `...0003xx` cho phim) để các seed khác tránh trùng.

---

## 7. Migration và seed

- Migration: [`services/core/migrations/202612070001_movies_schema.cjs`](../../services/core/migrations/202612070001_movies_schema.cjs) — extension `unaccent`, `pg_trgm`, hàm `immutable_unaccent`, 3 bảng, CHECK và index ở Mục 4–5. `down` xóa bảng theo thứ tự ngược và xóa hàm, giữ lại extension vì các mô-đun khác có thể dùng.
- Seed: [`services/core/seeds/003_movies_demo.cjs`](../../services/core/seeds/003_movies_demo.cjs) — 7 thể loại, 12 phim (9 phim nổi bật, 1 nháp, 1 ngừng hoạt động), 15 liên kết. Seed chỉ thêm dữ liệu còn thiếu, không ghi đè hay xóa dữ liệu đã có (vì container chạy seed mỗi lần khởi động): thể loại và phim dùng id cố định với `onConflict().ignore()`; liên kết thể loại chỉ được tạo cho phim vừa thêm mới (lấy từ `RETURNING id`) và trỏ tới id thật của thể loại trong DB, tra theo `slug` (nếu admin đã tạo `tam-ly` với id khác thì phim mẫu gắn vào thể loại đó). Ngày khởi chiếu tính theo ngày chạy seed lần đầu để DB mới luôn có cả phim đang chiếu và sắp chiếu; các lần chạy sau không đổi ngày. 10 phim đang hoạt động có poster tại `apps/web/public/images/posters/<slug>.webp` (320×480, tranh minh họa tự tạo); với DB đã có sẵn, seed chỉ điền `poster_url` cho phim mẫu còn trống poster và chưa đổi tên. Phim nháp và phim ngừng hoạt động để trống poster, giao diện dùng hình thay thế. Muốn về lại dữ liệu demo gốc: xóa DB (hoặc volume Docker) rồi migrate + seed lại.
- Seed lịch chiếu dùng chung: [`services/core/seeds/009_shared_showtimes_demo.cjs`](../../services/core/seeds/009_shared_showtimes_demo.cjs) — chỉ tạo suất chiếu và giá vé, không tạo rạp, phòng hay ghế. Dùng phòng `501` (rạp `DEMO-CINEMA`, seed 004) và `502–505` (rạp `SKY-DN`, `SKY-HN` của seed mạng lưới rạp); phòng chưa có hoặc không đúng mã rạp thì bỏ qua. Suất lúc 08:00, 14:00, 17:15, 22:15 từ hôm nay đến 7 ngày tới, đủ 2D/3D/IMAX, chừa khung 10:00 và 19:30 cho seed rạp. Chạy lại chỉ thêm suất còn thiếu, không ghi đè suất hoặc giá đã sửa.
- Chạy: `npm run db:migrate -w @skycinema/core`, sau đó `npm run db:seed -w @skycinema/core`.
- Đã kiểm tra trên PostgreSQL 17: migrate → rollback → migrate lại; seed chạy lại nhiều lần vẫn giữ phim/thể loại/liên kết admin đã sửa, phim bị xóa thì được thêm lại, trùng `slug` thể loại thì phim mẫu vẫn gắn đúng thể loại đã có; các CHECK/UNIQUE/FK chặn dữ liệu sai; tìm "dem qua" ra "Đêm Qua Phố" và `EXPLAIN` dùng `idx_movies_search_text_trgm`; giả lập `showtimes` với FK RESTRICT thì xóa phim có suất bị chặn.
- Tuần sau: API phim/thể loại, schema zod trong `packages/contracts`, hàm kiểm tra phim cho mô-đun suất chiếu.

---

## 8. Checklist bàn giao tuần 1 — 02–08/12/2026

- [x] Có ERD mô-đun và danh sách bảng.
- [x] Có cột, kiểu, khóa, quan hệ, ràng buộc và index.
- [ ] Các phụ thuộc đã trao đổi với thành viên liên quan. _(Đã nêu ở Mục 6, chờ Việt xác nhận qua review.)_
- [ ] Leader đã review, ghi rõ điểm còn mở.
- [x] Có migration/seed phần được giao triển khai tuần này; phần tuần sau được ghi rõ.
