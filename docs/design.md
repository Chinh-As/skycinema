# SkyCinema — Quy tắc giao diện chung

Tài liệu này mô tả **bộ giao diện chung đã có trong code** (`apps/web/src/`) và cách mỗi thành viên dựng màn hình của mình trên đó để 5 phần ghép lại đồng nhất. Áp dụng cho trang khách hàng, quản trị, manager và staff.

- Nội dung từng màn hình, nút dẫn đi đâu: xem [Màn hình, nút điều hướng và hiệu ứng](screens-and-navigation.md). File đó nói **trang có gì**, file này nói **dựng bằng gì và theo quy tắc nào**.
- Mọi quy tắc dưới đây đã có trong code, trừ chỗ ghi "chưa có". Nếu tài liệu và code lệch nhau, báo trong nhóm để sửa một trong hai.
- Xem trực tiếp mọi component: chạy `npm run dev -w @skycinema/web`, mở `http://localhost:5173/_ui` (trang này chỉ có khi chạy dev).

## Mục lục

1. [Định hướng](#1-định-hướng) · 2. [Làm một trang mới trong 6 bước](#2-làm-một-trang-mới-trong-6-bước) · 3. [Màu](#3-màu) · 4. [Chữ](#4-chữ) · 5. [Khoảng cách, bo góc, bóng](#5-khoảng-cách-bo-góc-bóng) · 6. [Layout](#6-layout) · 7. [Component dùng chung](#7-component-dùng-chung) · 8. [Bầu trời và hiệu ứng](#8-bầu-trời-và-hiệu-ứng) · 9. [Trạng thái và phản hồi](#9-trạng-thái-và-phản-hồi) · 10. [Form](#10-form) · 11. [Định dạng tiền, ngày, giờ](#11-định-dạng-tiền-ngày-giờ) · 12. [Sơ đồ ghế và vé](#12-sơ-đồ-ghế-và-vé) · 13. [Accessibility](#13-accessibility) · 14. [Responsive](#14-responsive) · 15. [Thay đổi phần chung và review](#15-thay-đổi-phần-chung-và-review)

## 1. Định hướng

- **Chủ đề Sky:** giao diện có 2 chế độ **Ban ngày** (trời sáng, mây, khinh khí cầu) và **Ban đêm** (trời đêm xanh navy), mặc định Ban ngày. Người dùng đổi bằng một công tắc `ThemeSwitch` trên header (mobile: trong menu); lựa chọn lưu ở `localStorage` (`skycinema.sky-mode`). Chế độ áp dụng cho **toàn bộ web**, kể cả trang quản trị.
- **Phim và đặt vé là nhân vật chính.** Hiệu ứng đậm chỉ có ở trang chủ (hero, vòng poster). Các trang nghiệp vụ (chọn ghế, thanh toán, quản trị) gọn, rõ, ít chuyển động.
- Giao diện tiếng Việt có dấu. Tên biến, file, route, trường JSON tiếng Anh.
- Trang mới phải đọc được ở cả hai chế độ: dùng token màu là đủ, không viết CSS riêng cho Ban đêm.
- Không tự tạo theme, font, layout hoặc component nền trùng chức năng trong mô-đun của mình. Thiếu thì đề xuất thêm vào phần chung (mục 15).

## 2. Làm một trang mới trong 6 bước

Mọi route của nhóm đã có sẵn dưới dạng **trang trống** ("Phần của Thái (TV4), đang phát triển"), khai báo trong [route-owners.ts](../apps/web/src/app/route-owners.ts). Thay trang trống bằng trang thật như sau:

1. **Tạo file trang** trong mô-đun của mình: `apps/web/src/features/<mô-đun>/pages/<tên>-page.tsx`, `export default`.
2. **Bỏ dòng trang trống** của route đó trong `CUSTOMER_PLACEHOLDERS` hoặc `ADMIN_PLACEHOLDERS` (`app/route-owners.ts`).
3. **Thêm route object** vào [router.tsx](../apps/web/src/router.tsx), trong `children` của layout khách (`/`) hoặc quản trị (`/admin`), dùng `lazy` để trang thành một chunk riêng:

   ```tsx
   {
     path: 'lookup',
     handle: { title: 'Tra cứu vé' } satisfies RouteHandle,
     lazy: async () => ({
       Component: (await import('./features/bookings/pages/lookup-page')).default,
     }),
   },
   ```

4. **Dựng trang** bằng khung chung: tiêu đề trang khách dùng `SkyBand` (ba trang phim dùng `PlaneHeading`), trang quản trị dùng `AdminPageHeader`; nội dung trong `page-container`; control lấy từ `components/ui/`. Đặt `<title>` ngay trong component (React 19 tự đưa lên `<head>`).
5. **Lấy dữ liệu** qua lớp `api/` + hook TanStack Query trong mô-đun (mẫu: `features/movies/api/` và `features/movies/hooks/`). SPA chỉ gọi REST của dịch vụ, không chạm CSDL.
6. **Đủ trạng thái** loading / empty / error / success (mục 9), kiểm tra ở 360, 768, 1280 px (mục 14), rồi mở PR theo checklist (mục 15).

Trang khách mẫu (đã chạy typecheck với code hiện tại):

```tsx
import { useState, type FormEvent } from 'react';
import { SkyBand } from '../../../components/sky/sky-band';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Field } from '../../../components/ui/field';
import { Input } from '../../../components/ui/input';

export default function LookupPage() {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(code.trim() ? null : 'Nhập mã vé, ví dụ SKY-8F2K91');
  }

  return (
    <>
      <title>Tra cứu vé · SkyCinema</title>
      <SkyBand title="Tra cứu vé" />
      <div className="page-container grid gap-8 py-8 md:py-10">
        <form
          noValidate
          onSubmit={handleSubmit}
          className="grid max-w-md gap-4 rounded-panel border border-border bg-card p-6 shadow-panel"
        >
          <Field
            label="Mã vé"
            hint="Mã có trong email xác nhận"
            error={error}
            required
          >
            {(control) => (
              <Input
                {...control}
                name="code"
                autoComplete="off"
                spellCheck={false}
                placeholder="SKY-8F2K91…"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" className="justify-self-start">
            Tra cứu
          </Button>
        </form>
        <EmptyState
          headingLevel={2}
          title="Chưa có kết quả"
          description="Nhập mã vé để xem phim, rạp, suất và ghế."
        />
      </div>
    </>
  );
}
```

Trang quản trị mẫu:

```tsx
import { Plus } from 'lucide-react';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Table } from '../../../components/ui/table';

export default function AdminCinemasPage() {
  return (
    <div className="grid gap-6">
      <title>Rạp · SkyCinema</title>
      <AdminPageHeader
        title="Rạp"
        actions={
          <Button>
            <Plus aria-hidden="true" />
            Thêm rạp
          </Button>
        }
      />
      <Table>
        <thead>
          <tr>
            <th scope="col">Tên rạp</th>
            <th scope="col">Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>SkyCinema Quận 1</td>
            <td>
              <Badge tone="active">Đang hoạt động</Badge>
            </td>
          </tr>
        </tbody>
      </Table>
    </div>
  );
}
```

`AdminPageHeader` mặc định hiện nhãn "Dữ liệu mẫu"; khi trang dùng API thật, truyền `sampleData={false}`.

## 3. Màu

Màu khai báo một chỗ trong [styles.css](../apps/web/src/styles.css): biến CSS theo `data-sky` trên `<html>`, ánh xạ sang Tailwind qua `@theme inline`. **Component chỉ dùng tên token** (`bg-primary`, `text-muted-foreground`...), không lặp mã hex. Nhờ vậy đổi chế độ thì cả trang đổi màu mà không sửa component.

### Token theo chế độ

| Token (class Tailwind)                                 | Ban ngày                        | Ban đêm                         | Dùng cho                                                    |
| ------------------------------------------------------ | ------------------------------- | ------------------------------- | ----------------------------------------------------------- |
| `primary` / `primary-foreground`                       | `#102F50` / trắng               | `#F4C76B` / `#12243A`           | Nút hành động chính (Đặt vé, Lưu, Thanh toán)               |
| `primary-hover`                                        | `#0B2440`                       | `#FFD98C`                       | Hover nút chính (đã có trong `Button`)                      |
| `background`                                           | `#F5F9FB`                       | `#0B1A2E`                       | Nền phẳng khi không có bầu trời                             |
| `foreground`                                           | `#102F50`                       | `#E8F1F9`                       | Chữ chính                                                   |
| `card`                                                 | `#FFFFFF`                       | `#13283F`                       | Thẻ, form, bảng, popover                                    |
| `muted` / `muted-foreground`                           | `#F0F4F6` / `#33495A`           | `#1A3350` / `#B3C5D7`           | Nền phụ, đầu bảng / chữ phụ                                 |
| `accent` / `accent-foreground`                         | `#E4F1F8` / `#124E75`           | `#1F4265` / `#B2DBF7`           | Vùng được chọn, hover / chữ nhấn, link                      |
| `highlight`, `ring`                                    | `#155781`                       | `#7FC3F0`, `#8FCDF5`            | Điểm nhấn, vạch mục đang chọn, viền focus                   |
| `border`                                               | `#CAD9E1`                       | `#2C4966`                       | Viền phân vùng (trang trí, **không** dùng làm viền control) |
| `field`                                                | `#7A90A0`                       | `#7491AD`                       | Viền ô nhập, nút `outline`, công tắc tắt                    |
| `destructive`, `destructive-hover`, `destructive-soft` | `#B91C1C`, `#991B1B`, `#FDECEC` | `#FF9D95`, `#FFB9B3`, `#46222B` | Lỗi, xoá, huỷ                                               |
| `destructive-foreground`                               | trắng                           | `#3B0B08`                       | Chữ trên nền `destructive`                                  |
| `success`, `success-soft`                              | `#15803D`, `#E7F5EC`            | `#7DDBA2`, `#17402F`            | Thành công (luôn kèm chữ/biểu tượng)                        |
| `status-active` / `-soft`                              | `#185B48` / `#E1F2E9`           | `#8ADCBD` / `#17403A`           | Trạng thái hoạt động                                        |
| `status-draft` / `-soft`                               | `#76551C` / `#FBEFD2`           | `#F3CD80` / `#453717`           | Nháp, **cảnh báo** (sắp hết giờ giữ ghế)                    |
| `status-inactive` / `-soft`                            | `#505D67` / `#EDF0F2`           | `#B9C7D3` / `#2B3D4F`           | Ngừng hoạt động                                             |
| `locked` / `locked-foreground`                         | `#DCE5EB` / `#556876`           | `#243B53` / `#9DB2C6`           | Không chọn được (ghế đã bán, mục khoá)                      |

Biểu đồ dùng `var(--chart-1)`, `var(--chart-2)`; lưới và chữ trục dùng `var(--border)`, `var(--muted-foreground)`.

### Màu cố định (không đổi theo chế độ)

`navy` `#102F50`, `cream` `#FFF9EA`, `gold` `#F4C76B` và nền `footer`: chữ/nút trên ảnh hoặc nền luôn tối (hero, thanh phim nổi bật, sidebar quản trị). Không dùng `bg-white`, `bg-cream` cho thẻ hay ô nội dung vì chữ sẽ mất ở Ban đêm; dùng `bg-card`. Ngoại lệ: mã QR luôn nền trắng để quét được.

### Tương phản đã tính (WCAG 2.2)

| Cặp                                                | Ban ngày                    | Ban đêm                     |
| -------------------------------------------------- | --------------------------- | --------------------------- |
| `foreground` trên `background` / `card`            | 12,8 / 13,6                 | 15,3 / 13,1                 |
| `muted-foreground` trên `card` / `muted`           | 9,4 / 8,5                   | 8,5 / 7,3                   |
| `accent-foreground` trên `accent`                  | 7,7                         | 7,1                         |
| `highlight` trên `card`                            | 7,7                         | 7,8                         |
| `primary-foreground` trên `primary`                | 13,6                        | 9,9                         |
| `destructive` / `success` trên `card`              | 6,5 / 5,0                   | 7,5 / 8,9                   |
| `destructive-foreground` trên `destructive`        | 6,5                         | 8,5                         |
| Badge: active / draft / inactive / locked / danger | 6,9 / 6,0 / 5,9 / 4,5 / 5,7 | 7,1 / 7,6 / 6,5 / 5,3 / 6,9 |
| `field` trên `card` (viền control)                 | 3,3                         | 4,6                         |

Chữ thường cần ≥ 4,5:1, chữ lớn và viền control ≥ 3:1. Chữ đặt thẳng lên nền trời (không có thẻ trắng) đã được đo ở vùng nền tối nhất, ≥ 4,59:1. Thêm cặp màu mới thì tự đo, không suy ra từ bảng.

### Khi cần màu riêng cho một chế độ

Dùng variant `day:`, `night:` (ví dụ `night:from-[#08121f]`). Chỉ dùng cho minh hoạ; màu chữ và nút luôn đi qua token.

## 4. Chữ

| Vai trò             | Font, class                                             | Cỡ                               |
| ------------------- | ------------------------------------------------------- | -------------------------------- |
| Nội dung, nhãn, nút | **Be Vietnam Pro** 400 / 600 (`font-sans`, mặc định)    | 14–16px; metadata tối thiểu 12px |
| `h1` trang khách    | **Quicksand** (`font-display`), qua `SkyBand`           | 39px, ≥ 1280px: 51px             |
| `h1` trang quản trị | `font-display`, qua `AdminPageHeader`                   | 34px, ≥ 768px: 44px              |
| `h2` section        | `font-display text-[26px] md:text-[30px] leading-tight` | 26–30px                          |
| `h3`, tiêu đề thẻ   | `font-sans font-semibold`                               | 16–20px                          |

- Be Vietnam Pro chỉ tải độ đậm 400 và 600: dùng `font-normal` và `font-semibold`. `font-medium` sẽ hiện như 400, `font-bold` như 600 (trang tắt làm đậm giả bằng `font-synthesis: none`).
- Quicksand (độ đậm 700 cố định trong `font-display`) chỉ dành cho tiêu đề, không dùng cho đoạn văn, nút, bảng.
- Font cài local qua `@fontsource`, không nạp font từ CDN.
- Một `h1` mỗi trang; `h2`, `h3` theo thứ bậc, không nhảy cấp. Không chọn thẻ heading chỉ để lấy cỡ chữ.
- Số trong bảng, giá tiền so sánh: thêm `tabular-nums`.

## 5. Khoảng cách, bo góc, bóng

- **Khung nội dung:** utility `page-container`: rộng tối đa 1280px, padding ngang 16px (mobile) / 32px (≥ 768px) / 64px (≥ 1280px). Mọi trang khách dùng utility này thay vì tự đặt `max-w`.
- **Nhịp dọc:** thang 4/8/12/16/24/32/48px. Label–ô nhập 6–8px (đã có trong `Field`), giữa các trường 16–24px, giữa các section 32–48px (`mt-8 md:mt-12`).
- **Bo góc** (token): `rounded-poster` 6px · `rounded-banner` 7px · `rounded-control` 8px (nút, ô nhập) · `rounded-panel` 12px (thẻ, dialog, bảng).
- **Bóng:** `shadow-panel` cho thẻ trắng nổi trên nền trời · `shadow-float` cho popover, nút nổi. Không tự chế bóng mới cho từng trang.
- **Thẻ nội dung chuẩn:** `rounded-panel border border-border bg-card p-6 shadow-panel`.

## 6. Layout

### Khách hàng — [CustomerLayout](../apps/web/src/layouts/customer-layout.tsx)

- Thứ tự: link "Đến nội dung chính" → header → `<main id="content">` → footer → nút trợ lý Mây. Trang của bạn chỉ render phần trong `<main>`, **không tự tạo header/footer thứ hai**.
- Nền: `SkyBackdrop` cố định phía sau mọi trang (gradient + mây + vật thể theo chế độ). Nội dung đặt trên thẻ trắng hoặc dùng màu chữ token là đủ tương phản.
- Header sticky; ở trang chủ header đè lên hero ở mọi cỡ (`handle.headerOverlay`). Trang khác không cần cấu hình gì.
- `handle` của route ([route-handle.ts](../apps/web/src/app/route-handle.ts)): `title`, `headerOverlay`, `placeholder`. Thêm khoá mới thì sửa type này qua PR.
- Menu chính (`layouts/parts/nav-items.ts`): Phim · Lịch chiếu · Tra cứu vé; menu tài khoản: Hồ sơ · Vé của tôi. Thêm mục menu thì sửa file này, không chép menu vào trang.

### Quản trị, manager, staff — [AdminLayout](../apps/web/src/layouts/admin-layout.tsx)

- Sidebar chia nhóm (`layouts/parts/admin-nav.tsx`): Nội dung · Rạp & suất · Vận hành · ... Trên mobile sidebar vào drawer.
- Dưới breakpoint `lg`, header quản trị dùng nền xanh đậm và logo SkyCinema của trang khách. Logo mở trang chủ khách. Nút bên phải mở menu quản trị, nơi có phần đổi giao diện và thông tin tài khoản.
- Nền là `SkyBackdrop quiet` (không mây, không vật thể) để bảng dễ đọc.
- Bố cục trang: `AdminPageHeader` (tiêu đề + nút chính) → bộ lọc → bảng → phân trang. Bảng rộng cuộn trong khung (`Table` đã có `overflow-x-auto`), trang không tràn ngang.
- Ẩn nút theo vai trò không thay thế phân quyền backend. Layout chưa có bảo vệ đăng nhập; phần này chờ mô-đun tài khoản (Nhật).

## 7. Component dùng chung

Tất cả ở [components/ui](../apps/web/src/components/ui/). Xem trực tiếp ở `/_ui`.

| Component                               | API chính                                                                                                                                                | Quy tắc                                                                                                                                                                                            |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                | `variant`: `default` · `secondary` · `outline` · `ghost` · `link` · `danger` · `light`; `size`: `sm` · `md` (44px) · `lg` · `icon`; `asChild`; `loading` | Mỗi vùng thao tác một nút `default`. Điều hướng thì `asChild` + `<Link>`. Nút chỉ có icon dùng `size="icon"` + `aria-label`. Nút không tự ép `type`: trong form ghi rõ `type="submit"`/`"button"`. |
| `Badge`                                 | `tone`: `neutral` · `highlight` · `active` · `draft` · `inactive` · `locked` · `danger`                                                                  | Trạng thái luôn có chữ, không chỉ màu.                                                                                                                                                             |
| `AgeRatingBadge`                        | `rating`: `P` · `K` · `T13` · `T16` · `T18`                                                                                                              | Có sẵn mô tả cho trình đọc màn hình.                                                                                                                                                               |
| `Field`                                 | `label`, `hint`, `error`, `required`, children là hàm nhận `{ id, aria-describedby, aria-invalid }`                                                      | Bọc mọi ô nhập. Tự nối label, gợi ý, lỗi.                                                                                                                                                          |
| `Input`, `Textarea`, `Select`           | như phần tử gốc                                                                                                                                          | `Select` là `<select>` gốc có mũi tên; không tự dựng dropdown.                                                                                                                                     |
| `Tabs`                                  | `items`, `value`, `onValueChange`, `label`, `idBase`, `variant`: `underline` · `display` · `segmented`; `tabPanelProps(idBase, value)`                   | Phím ←/→ đã có. Tab nào cần chia sẻ link thì lưu trên URL.                                                                                                                                         |
| `Pagination`                            | `page`, `pageCount`, `hrefFor` **hoặc** `onPageChange`                                                                                                   | Ưu tiên `hrefFor` để trang nằm trên URL.                                                                                                                                                           |
| `Dialog`                                | `open`, `onClose`, `title`, `description`, `footer`, `dismissible`                                                                                       | Dựa trên `<dialog>` gốc: giữ focus, Esc đóng. Dùng cho xác nhận xoá/huỷ, không dùng cho mọi thông báo.                                                                                             |
| `Drawer`                                | `open`, `onClose`, `title`, `side`, `footer`                                                                                                             | Form dài (thêm/sửa) và menu mobile.                                                                                                                                                                |
| `Popover`                               | `renderTrigger`, `children(close)`, `align`                                                                                                              | Menu nhỏ gắn với nút.                                                                                                                                                                              |
| Toast                                   | `useToast().toast({ title, description, variant })`, `variant`: `success` · `error` · `info`                                                             | Báo kết quả hành động. Lỗi không tự tắt.                                                                                                                                                           |
| `Skeleton`, `SkeletonGroup`             | `SkeletonGroup label="Đang tải phim…"`                                                                                                                   | Giữ đúng kích thước nội dung thật để không xô lệch.                                                                                                                                                |
| `EmptyState`                            | `variant`: `empty` · `error` · `not-found`; `title`, `description`, `action`, `headingLevel`                                                             | Rỗng, lỗi tải, không tìm thấy.                                                                                                                                                                     |
| `Table`                                 | như `<table>`, có `wrapperClassName`                                                                                                                     | `th scope="col"`; luôn kèm loading/empty/error.                                                                                                                                                    |
| `SkyBand` (`components/sky/`)           | `title`, `children`                                                                                                                                      | Dải tiêu đề + `h1` cho trang khách. Ba trang phim không dùng.                                                                                                                                      |
| `AdminPageHeader` (`components/admin/`) | `title`, `actions`, `sampleData`                                                                                                                         | Tiêu đề + `h1` cho trang quản trị.                                                                                                                                                                 |
| `Logo` (`components/brand/`)            |                                                                                                                                                          | Không vẽ lại logo trong trang.                                                                                                                                                                     |

**Component của mô-đun phim** (`features/movies/components/`): `Poster` (ảnh poster có khung dự phòng khi thiếu/lỗi ảnh), `MovieCard` (trang chủ), `MovieListingCard` (trang Phim và "Phim cùng thể loại"), `PlaneHeading` (tiêu đề có máy bay giấy), `ShowtimeButton` (giờ chiếu dạng vé), `DateStrip`, `FilterChip`, `FilterSelect`, `CinemaRow`. Mô-đun khác cần dùng (ví dụ poster ở trang vé) thì import được; nếu dùng ở nhiều nơi, đề xuất chuyển sang `components/`.

**Chưa có, thêm khi cần qua PR:** Checkbox/Radio group dùng chung, DatePicker, DataTable có sort, Stepper các bước đặt vé, SeatMap.

## 8. Bầu trời và hiệu ứng

### Đã có

| Thành phần                                        | Ở đâu                                          | Ghi chú                                                                                                                                                                                                                                                                                                                                    |
| ------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Hero bầu trời (`HeroSky`)                         | Chỉ trang chủ                                  | Cao gần hết màn hình đầu, chừa đáy cho tiêu đề "Phim nổi bật" và nửa trên vòng poster (`.home-fold`, `--orbit-card`, `--hero-overlap`). Chân ảnh tan vào nền; ảnh theo chế độ, mây, chim, hạt. Ảnh neo ở đáy theo bề ngang (`.hero-sky`, `--hero-image`), màn hình dọc dùng ảnh dọc, để con diều luôn hiện đủ và chữ nằm ở vùng trời trống |
| Vòng poster 3D "Phim nổi bật"                     | Chỉ trang chủ                                  | Màn hình rộng thấy trọn 7 poster, giữ tỉ lệ 2:3; poster giữa lớn hơn 1/4, viền `gold`; hai bên to dần và nghiêng vào giữa (bảng `POSES` trong `orbit-math.ts`). Mũi tên hai bên; tự chuyển 5 giây/lần theo thanh tiến trình, có nút tạm dừng, phím ←/→, kéo/vuốt                                                                           |
| `SkyBackdrop`                                     | Mọi trang                                      | Mây parallax khi cuộn, vật thể theo chế độ (khinh khí cầu, diều / sao, khinh khí cầu sáng đèn), nguồn sáng                                                                                                                                                                                                                                 |
| `SkyBand`                                         | Đầu trang khách                                | Một đám mây trôi chậm sau tiêu đề                                                                                                                                                                                                                                                                                                          |
| Ánh nắng khi rê (`Sunlit`)                        | Vòng poster                                    | Vệt sáng theo chuột                                                                                                                                                                                                                                                                                                                        |
| Form Đặt vé nhanh (`.sky-glass`, `BookingPicker`) | Trang chủ                                      | Thanh kính mờ hòa vào nền trời riêng (`.booking-sky`), khinh khí cầu đậu mép trên; danh sách tự dựng, dùng được bằng bàn phím                                                                                                                                                                                                              |
| Khung phim nổi bật (`FeaturedPanel`)              | Trang chủ                                      | Ảnh ngang `backdropUrl` ở bên phải (điện thoại: ở trên), giữ đủ chiều cao ảnh 16:9 để không mất đầu nhân vật, tan dần vào nền `featured` phía chữ. Thiếu ảnh ngang thì dùng poster làm mờ, thiếu cả hai thì dùng hình vẽ sẵn. Nút Đặt vé màu `gold` ở cả hai chế độ. Cột chữ không vượt quá nửa khung để giữ tương phản                    |
| Chân trang (`SiteFooter`)                         | Mọi trang khách                                | Nền `footer` tối ở cả hai chế độ, chữ trắng, link xanh nhạt, vệt bay và link GitHub màu `gold`. Dải núi và hàng thông (`.footer-ridge`, `footer-ridge-<chế độ>.svg`) nối phần nội dung với chân trang; lớp núi trước cùng màu `footer`                                                                                                     |
| Mặt trăng (`.hero-moon`)                          | Hero, Ban đêm                                  | Lớp riêng, không vẽ vào ảnh nền, để luôn nằm trọn dưới header                                                                                                                                                                                                                                                                              |
| Mây nâng poster                                   | Trang chủ                                      | Hover/focus: poster nhô lên, mây hiện phía sau                                                                                                                                                                                                                                                                                             |
| Máy bay giấy (`PlaneHeading`)                     | Phim, Chi tiết phim, Lịch chiếu                | Bay một lần khi mở trang rồi đứng yên cạnh tiêu đề, để lại vệt nét đứt                                                                                                                                                                                                                                                                     |
| Thẻ phim (`MovieListingCard`, `.listing-poster`)  | Phim, Phim cùng thể loại                       | Rê chuột: poster nhấc 4px, ảnh phóng 1.03, hiện nút Trailer. Màn hình cảm ứng luôn hiện nút                                                                                                                                                                                                                                                |
| Kính mờ (`.glass-panel`)                          | Lịch chiếu                                     | Mỗi rạp hoặc phim một tấm kính, nền trời thấy qua                                                                                                                                                                                                                                                                                          |
| Vé giờ chiếu (`.showtime-ticket`)                 | Lịch chiếu                                     | Hai khuyết tròn và đường xé; rê chuột thì cả vé đổi sang màu `primary`                                                                                                                                                                                                                                                                     |
| Ảnh nền phim (`.detail-backdrop`, `.detail-veil`) | Chi tiết phim                                  | Một ảnh cho cả hai chế độ, Ban đêm giảm sáng. Máy tính: bên phải, tan dần về phía chữ. Điện thoại, máy tính bảng: ở trên, chỉ poster đè lên ảnh để chữ luôn dễ đọc                                                                                                                                                                         |
| Dải mây (`.cloud-strip`)                          | Chi tiết phim                                  | Ngăn phần thông tin với lịch chiếu                                                                                                                                                                                                                                                                                                         |
| Đổi Ban ngày / Ban đêm                            | Toàn web                                       | Màu trang mờ dần 250 ms (View Transitions). Công tắc `ThemeSwitch` đi qua hoàng hôn trong 700 ms, mọi lớp tính từ một biến `--switch-t` (0 là ngày, 1 là đêm); đổi ngay khi giảm chuyển động                                                                                                                                               |
| Vệt bay (`.flight-link`)                          | Menu chính, tab, link chân trang, "Xem tất cả" | Rê chuột hoặc focus: vệt kẻ chạy từ trái sang; mục đang chọn giữ vệt đặc. Menu chính có thêm máy bay giấy (`FlightPlane`). Chỉnh bằng `--flight-color`, `--flight-size`, `--flight-bottom`                                                                                                                                                 |
| Kính sáng (`.glass-hover`)                        | Đăng nhập, Đăng ký, nút tài khoản              | Nền kính mờ và viền sáng hiện lên, tự đổi theo header trong suốt hoặc header đặc                                                                                                                                                                                                                                                           |
| Nắng quét (`.sun-sweep`)                          | `Button` `default` và `light`, nút ở hero      | Một vệt nắng quét qua, nút nhấc 2px. Trong vùng có `data-calm` (trang quản trị) nút chỉ đổi màu                                                                                                                                                                                                                                            |

### Bật và tắt chuyển động

Website luôn có hiệu ứng, không có công tắc riêng. Người dùng bật "giảm chuyển động" trong hệ điều hành thì hiệu ứng tự tắt:

- Hook: `useReducedMotion()` (`hooks/`).
- CSS: dùng `motion-safe:` cho animation.

### Quy tắc khi thêm hiệu ứng

- Link và nút mới dùng lại 3 kiểu rê chuột trong bảng trên, không tự viết kiểu khác. Hai kiểu `.glass-hover` và `.sun-sweep` không dùng chung trên một phần tử.
- Chỉ animate `transform` và `opacity` (ngoại lệ nhỏ: `background-position` của vệt nắng). Không animate `width`, `height`, `top`, `left`, `filter` liên tục.
- Thời lượng tương tác 150–300ms; xuất hiện tối đa 700ms. Hover: nâng tối đa 4px, phóng tối đa 1,03. Ngoại lệ đã thống nhất: công tắc giao diện 700ms, vệt nắng trên nút 480ms.
- Nội dung tự chuyển (vòng poster) phải có nút dừng riêng. Hiệu ứng trang trí phải chậm, nhẹ và tắt khi thiết bị giảm chuyển động.
- Không nghiêng 3D theo chuột, không nháy, không parallax trong trang nghiệp vụ (chọn ghế, thanh toán, quản trị).
- Ảnh trang trí: `alt=""` + `aria-hidden="true"` + `pointer-events-none`.
- Đổi màu theo chế độ bằng token hoặc variant `day:/night:`, không đọc chế độ bằng JavaScript nếu CSS làm được.

## 9. Trạng thái và phản hồi

| Trạng thái     | Dùng                                                               | Quy tắc                                                                   |
| -------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| Loading        | `Skeleton` / `SkeletonGroup`; `Button loading` khi gửi             | Không để vùng trắng; chỉ khoá thao tác đang chờ, tránh gửi lặp            |
| Empty          | `EmptyState variant="empty"`                                       | Nói rõ chưa có gì, gợi ý bỏ lọc hoặc tạo mới                              |
| Error          | `EmptyState variant="error"` + nút "Thử lại"; lỗi form cạnh trường | Tiếng Việt dễ hiểu, có cách sửa; không hiện stack trace, SQL, khoá bí mật |
| Success        | `useToast` `variant: 'success'`                                    | Không chỉ đổi màu                                                         |
| Không tìm thấy | `EmptyState variant="not-found"`                                   | Có link quay lại                                                          |
| Chờ thanh toán | Trang riêng                                                        | Không tự báo thành công; kết quả lấy từ backend, không tin query string   |
| Giữ ghế        | Bộ đếm                                                             | Theo hạn server cấp; hết hạn báo rõ và tải lại trạng thái ghế             |

- Thông báo động dùng `role="status"` / `aria-live="polite"`, lỗi khẩn dùng `role="alert"`. Không để trình đọc màn hình đọc bộ đếm mỗi giây.
- **Thử trạng thái khi dev:** `useDemoState()` (`hooks/use-demo-state.ts`) đọc `?_state=loading|empty|error` trên URL, chỉ chạy ở bản dev. Ví dụ `/movies?_state=empty`.

## 10. Form

- `react-hook-form` + **schema zod dùng chung FE/BE** trong `packages/contracts` (theo đề). Mẫu đang có: form phim ở `features/movies/admin/` với `movie-schema.ts`.
- Mỗi ô nhập bọc trong `Field`: có label (không dùng placeholder thay label), gợi ý, lỗi ngay dưới ô. Khi gửi lỗi, focus vào ô lỗi đầu tiên.
- `name` và `autoComplete` đúng nghĩa (`email`, `current-password`, `new-password`, `tel`); `type` đúng (`email`, `tel`, `number`). Mã vé, mã OTP: `spellCheck={false}`.
- Placeholder chỉ gợi ý mẫu và kết thúc bằng `…`. Nút gửi chỉ khoá khi request đang chạy.
- Server trả lỗi thì giữ nguyên dữ liệu người dùng đã nhập.

## 11. Định dạng tiền, ngày, giờ

Dùng hàm trong [lib/format.ts](../apps/web/src/lib/format.ts), không tự format:

| Hàm                                | Kết quả                                                  |
| ---------------------------------- | -------------------------------------------------------- |
| `formatPrice(95000)`               | `95.000 đ` (khoảng trắng không ngắt dòng)                |
| `formatDate(value)`                | `20/12/2026`                                             |
| `formatDayMonth(value)`            | `20/12`                                                  |
| `formatTime(value)`                | `19:30`                                                  |
| `formatWeekday(value)`             | `CN`, `Thứ 2` … `Thứ 7`                                  |
| `toDateKey(value)`                 | `2026-12-20` (ngày theo giờ Việt Nam, dùng làm khoá/URL) |
| `formatDateKeyLabel('2026-12-20')` | `CN 20/12`                                               |
| `formatDuration(118)`              | `118 phút`                                               |

Tất cả dùng `Intl` với `vi-VN` và múi giờ `Asia/Ho_Chi_Minh`. API trả thời gian dạng ISO UTC; chỉ đổi sang giờ Việt Nam khi hiển thị.

## 12. Sơ đồ ghế và vé

| Trạng thái ghế       | Hiển thị                                        | Token                                    |
| -------------------- | ----------------------------------------------- | ---------------------------------------- |
| Trống                | Nền thẻ, viền rõ, mã ghế                        | `bg-card border-field`                   |
| Đang chọn (của mình) | Nền `primary`, dấu chọn                         | `bg-primary text-primary-foreground`     |
| Người khác đang giữ  | Nền cảnh báo + biểu tượng khoá, không chọn được | `bg-status-draft-soft text-status-draft` |
| Đã bán               | Nền xám + dấu X, không chọn được                | `bg-locked text-locked-foreground`       |

- Có chú giải; thường/VIP/đôi phân biệt bằng nhãn hoặc hình khối, không chỉ bằng màu.
- Mỗi ghế chọn được là `<button>` có tên đầy đủ (mã ghế, loại, trạng thái) và `aria-pressed`. Vùng bấm khoảng 44×44px; sơ đồ lớn thì cho vùng cuộn riêng, không thu nhỏ ghế.
- Nếu cập nhật nền lỗi khi đã có dữ liệu, trang giữ sơ đồ và lựa chọn hiện tại, cảnh báo dữ liệu có thể đã cũ, kèm nút **Thử tải lại**. Chọn/bỏ chọn và giữ ghế/tiếp tục trên cả desktop và mobile tạm khóa đến khi tải mới thành công; vẫn cho giải phóng phiên giữ ghế hiện có. Lỗi tải lần đầu và lỗi suất không tồn tại vẫn hiển thị màn hình lỗi riêng.
- Vé: gợi ý dạng **thẻ lên máy bay** (hợp chủ đề Sky): phim, rạp, phòng, suất, ghế bằng chữ, mã vé và QR. QR không chứa dữ liệu nhạy cảm. Trạng thái trên client không phải bằng chứng đã mua hay đã check-in; server xác nhận.

## 13. Accessibility

Đã có trong khung chung: link "Đến nội dung chính", viền focus 2px theo token `ring` cho mọi phần tử, `scroll-padding-top` để phần tử được focus không bị header che, `<dialog>` gốc giữ focus, tôn trọng `prefers-reduced-motion`. Khi làm trang, giữ các điều sau:

- Thao tác chính làm được bằng bàn phím; không xoá outline nếu không có viền thay thế.
- Dùng phần tử đúng nghĩa: `<button>` cho hành động, `<Link>` cho điều hướng; không gắn `onClick` vào `<div>`.
- Ảnh nội dung có `alt` mô tả; ảnh trang trí `alt=""`. Icon trang trí `aria-hidden="true"`; nút chỉ có icon phải có `aria-label`.
- Ô nhập có label (qua `Field`); lỗi nối bằng `aria-describedby`.
- Ảnh có kích thước dự trữ (`width`/`height` hoặc `aspect-*`) để không xô lệch; ảnh dưới màn hình đầu `loading="lazy"`.
- Chữ ngắn, cụ thể: "Đặt vé", "Lưu thay đổi", "Huỷ đặt chỗ"; không để thuật ngữ kỹ thuật trên màn hình sản phẩm.

## 14. Responsive

- Mobile-first. Kiểm tra trang khách ở **360, 768, 1280px** (thêm 1440px nếu trang rộng); trang quản trị ở 768 và 1280px.
- Breakpoint Tailwind mặc định: `sm` 640 · `md` 768 · `lg` 1024 (header đổi từ menu 3 gạch sang menu ngang) · `xl` 1280.
- Không được tràn ngang ở mọi cỡ (`document.documentElement.scrollWidth === innerWidth`). Bảng và sơ đồ ghế cuộn trong khung riêng.
- Vùng bấm tối thiểu 44×44px trên mobile (`Button` `md`/`icon` đã đủ).

## 15. Thay đổi phần chung và review

- **Phần chung** gồm: `styles.css`, `components/ui/`, `components/sky/`, `components/brand/`, `components/admin/`, `layouts/`, `theme/`, `hooks/` dùng chung, `lib/format.ts`, `router.tsx`, `app/`. Muốn đổi token, font, props component, layout: mở PR riêng, nêu lý do, cập nhật tài liệu này trong cùng PR. Leader duyệt.
- **Route mới:** thêm vào `router.tsx` theo mục 2, mỗi PR chỉ đụng route của mình để tránh xung đột.
- Thư viện mới ngoài bảng công nghệ của đề: báo nhóm và nêu lý do trước khi cài. Bộ giao diện hiện chỉ thêm một gói: `@fontsource-variable/quicksand` (font tiêu đề).
- Không đặt class CSS toàn cục kiểu `.grid`, `.card` trong mô-đun; dùng utility Tailwind hoặc class có tiền tố rõ (`movie-card-...`).
- Code không viết comment giải thích dài; tên hàm, biến tự nói rõ ý.

### Trước khi mở PR giao diện

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build -w @skycinema/web
```

Mức hiện tại của bộ giao diện chung (để so sánh khi thêm trang): JS tải ban đầu (gzip) `/` 152,9 KB · `/movies` 147,8 KB · `/showtimes` 144,7 KB · `/admin/movies` 190,2 KB; giới hạn của đề là 250 KB. CLS ≤ 0,001.

### Checklist PR giao diện

- [ ] Trang nằm trong `features/<mô-đun>/pages/`, route dùng `lazy`, đã bỏ dòng trang trống tương ứng.
- [ ] Dùng layout, token màu, font, component chung; không tạo component nền trùng; không lặp mã hex.
- [ ] Có loading, empty, error, success; nút gửi khoá khi đang chờ.
- [ ] Form có label, lỗi cạnh trường, giữ dữ liệu khi server lỗi.
- [ ] Tiền, ngày, giờ dùng `lib/format.ts`.
- [ ] Bàn phím, focus, tương phản đã thử; hiệu ứng mới tự tắt khi thiết bị giảm chuyển động.
- [ ] Không tràn ngang ở 360/768/1280px; ảnh chụp 3 cỡ trong mô tả PR.
- [ ] Đã thử cả Ban ngày và Ban đêm.
- [ ] Lint, format, typecheck, test, build đạt.
