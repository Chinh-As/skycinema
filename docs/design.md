# SkyCinema — Quy tắc giao diện chung

Tài liệu này là chuẩn thiết kế để 5 thành viên triển khai và leader review frontend. Áp dụng cho trang khách hàng, admin, manager và staff. Mỗi người làm màn hình thuộc mô-đun mình nhưng dùng chung theme, layout và component.

Đây là quy ước giao diện của nhóm, không phải nguyên văn đề. Các yêu cầu tiếng Việt, responsive, WCAG AA, bàn phím, label/alt và phản hồi trạng thái vẫn phải đáp ứng theo đề. Tài liệu không có nghĩa các màn hình nghiệp vụ đã hoàn thành.

## Brief màn hình để dựng UI

Xem [Màn hình, nút điều hướng và hiệu ứng](screens-and-navigation.md) để biết nội dung từng trang, nút dẫn đến đâu, route nào đã có khung và route nào cần thêm. Đây là brief dựng giao diện mẫu, không thay thế phần nghiệp vụ của thành viên.

## 1. Định hướng

- Phong cách sáng, sạch, hiện đại; nền trắng/xanh da trời nhạt.
- Ưu tiên phim, suất chiếu và thao tác đặt vé; tránh trang trí gây khó đọc.
- Không tự đổi theme, font, layout hoặc tạo component nền trùng chức năng trong từng mô-đun.
- Giao diện tiếng Việt có dấu; tên biến, file, route và trường dữ liệu dùng tiếng Anh.
- Giai đoạn đầu chỉ hỗ trợ theme sáng; dark mode không thuộc phạm vi đã chốt.

## 2. Bảng màu

| Vai trò                     | Màu       | Cách dùng                                                                        |
| --------------------------- | --------- | -------------------------------------------------------------------------------- |
| Nhận diện xanh da trời nhạt | `#7DD3FC` | Điểm nhấn, vùng minh họa, trang trí; không dùng chữ trắng nhỏ trên nền này       |
| Nền trang                   | `#F0F9FF` | Token `background`                                                               |
| Card/biểu mẫu               | `#FFFFFF` | Token `card`                                                                     |
| Chữ chính                   | `#0F172A` | Token `foreground`                                                               |
| Chữ phụ                     | `#475569` | Mô tả, thông tin phụ; không dùng cho nội dung quan trọng nếu quá nhỏ             |
| Hành động chính             | `#0369A1` | Token `primary`: nút đặt vé, lưu, thanh toán, liên kết nổi bật                   |
| Chữ trên nút chính          | `#FFFFFF` | Token `primary-foreground`                                                       |
| Hover nút chính             | `#075985` | Tương ứng `sky-800` trong Button hiện tại                                        |
| Vùng được chọn              | `#BAE6FD` | Token `accent`; dùng chữ tối `#0C4A6E` hoặc `foreground`                         |
| Viền phân vùng              | `#CBD5E1` | Token `border`, dùng cho card/bảng; không mặc định đủ tương phản cho mọi control |
| Thành công                  | `#15803D` | Biểu tượng/thông báo thành công kèm chữ                                          |
| Cảnh báo                    | `#A16207` | Thời gian sắp hết, thao tác cần chú ý kèm chữ                                    |
| Lỗi/nguy hiểm               | `#B91C1C` | Lỗi form, hủy/xóa; không dùng màu đỏ làm hành động chính thông thường            |

Màu nhận diện nhạt khác với màu nút chính: nút cần đậm hơn để chữ dễ đọc. Kiểm tra tương phản thực tế; không coi việc có mã màu trong bảng là đã đạt WCAG AA. Chữ thường cần ít nhất 4.5:1, chữ lớn 3:1; ranh giới control quan trọng và trạng thái cần phân biệt theo yêu cầu accessibility phù hợp.

### Khai báo trong code

- Theme hiện ở [styles.css](../apps/web/src/styles.css), ánh xạ qua Tailwind CSS variables.
- Đã có các token `primary`, `primary-foreground`, `background`, `foreground`, `card`, `border`, `accent`.
- Các màu nhận diện/chữ phụ/trạng thái trong bảng chưa có đủ token riêng. Khi cần, bổ sung tập trung trong theme qua PR; không giả định lớp như `text-success` đã tồn tại.
- Dùng `bg-primary`, `text-primary-foreground`, `bg-background`, `bg-card`, `text-foreground`, `border-border`, `bg-accent` thay vì lặp mã hex trong từng trang.
- Không đặt tên class chung như `.grid`, `header` cho style chỉ thuộc một tính năng mới vì có thể ảnh hưởng trang khác. Ưu tiên utility class hoặc class có phạm vi rõ.

## 3. Font và phân cấp chữ

- Font **Be Vietnam Pro**, dự phòng `system-ui, sans-serif`; đã cài font local, không tự import thêm font từ CDN.
- Dùng các độ đậm đã tải: 400 cho nội dung, 600 cho nhãn/nút/tiêu đề nhỏ, 800 cho thương hiệu/điểm nhấn.
- Nội dung chính 16px, line-height khoảng 1.5–1.7; label/thông tin phụ tối thiểu 14px. Chữ 12px chỉ dùng metadata hoặc tagline không quan trọng.
- Tiêu đề trang thông thường 24–32px; tiêu đề section 18–24px. Hero trang chủ có thể lớn hơn, co theo màn hình; không áp dụng cỡ hero cho mọi trang.
- Một tiêu đề chính `h1` mỗi trang; `h2`, `h3` theo thứ bậc. Không chọn thẻ heading chỉ để lấy kích thước chữ.

## 4. Khoảng cách và hình khối

- Dùng thang spacing 4/8/12/16/24/32/48/64px. Với màn hình mới, ưu tiên bội số này để giữ nhịp nhất quán.
- Khoảng cách giữa label và input 8px, giữa các trường 16–24px, giữa các section 24–32px.
- Nội dung khách hàng có chiều rộng tối đa 1160px, căn giữa. Padding màn hình nhỏ 20px, màn hình lớn 24px.
- Button/Input bo góc 8px; Dialog 12px; card 16px. Ưu tiên viền nhẹ, không lạm dụng đổ bóng.
- Một số giá trị của trang khung hiện khác nhẹ, ví dụ gap 18px/card padding 26px; chuẩn hóa khi chỉnh component/layout chung, không tự sửa toàn bộ chỉ để làm tính năng riêng.

## 5. Layout và responsive

### Khách hàng

- Dùng [CustomerLayout](../apps/web/src/layouts/customer-layout.tsx): header → nội dung → footer.
- Màn hình tính năng không tự tạo một header/footer thứ hai.
- Khi triển khai đặt vé, thể hiện các bước: suất/ghế → combo/thông tin → thanh toán → kết quả/vé; giữ ngữ cảnh suất và số tiền dễ thấy.
- Poster có tỉ lệ/kích thước dự trữ, lazy loading khi phù hợp; tránh xô lệch bố cục.

### Quản trị, manager và staff

- Dùng [AdminLayout](../apps/web/src/layouts/admin-layout.tsx), sidebar desktop hiện rộng 250px.
- Bố cục chung: tiêu đề và hành động chính → bộ lọc → bảng/nội dung → phân trang.
- Chỉ hiển thị thao tác phù hợp vai trò sau khi tích hợp auth. Ẩn nút không thay thế phân quyền backend; layout hiện tại chưa có bảo vệ đăng nhập.
- Bảng rộng cuộn trong vùng chứa, không làm toàn trang tràn ngang.

### Mốc kiểm tra

- Thiết kế mobile-first; kiểm tra trang khách hàng tại **360, 768 và 1280px**.
- 360px: nội dung một cột, nút không tràn, không bị cắt label; header xuống dòng/menu gọn.
- 768px: bố cục tablet, bộ lọc/nút được sắp lại hợp lý; trang quản trị dùng được.
- 1280px: tận dụng nhiều cột nhưng giữ chiều rộng đọc phù hợp.
- SeatMap có thể cuộn vùng riêng hoặc có điều khiển phù hợp; không thu nhỏ ghế đến mức khó chọn.
- Các mốc trên là kích thước nghiệm thu, không bắt buộc mọi component có cùng số cột.

## 6. Component dùng chung

Thư mục: [components/ui](../apps/web/src/components/ui/). Hiện có Button, Input, Dialog và Table; các component dưới đây chưa có đủ triển khai.

| Component                  | Quy tắc                                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Button                     | Dùng bản chung; `default` cho hành động chính, `outline` cho phụ. Một vùng thao tác ưu tiên một nút chính. Dùng Link/asChild khi điều hướng |
| Input                      | Có label liên kết qua `htmlFor`/`id`; input lỗi có mô tả; không dùng placeholder thay label                                                 |
| Dialog                     | Có tiêu đề, focus và thao tác đóng; dùng xác nhận trước hủy/xóa không hoàn tác; không dùng dialog cho mọi thông báo                         |
| Table                      | Header rõ, dữ liệu phân trang; luôn có loading/empty/error state. DataTable lọc/sort/phân trang chưa được triển khai bởi Table cơ bản       |
| Select/Pagination          | Khi phát sinh nhu cầu, thêm vào thư mục chung và review trước khi dùng nhiều mô-đun                                                         |
| Badge/Alert/Toast/Skeleton | Chưa có bộ chung hoàn chỉnh; bổ sung dùng chung thay vì mỗi người tự tạo một bản                                                            |

Ví dụ dùng Button hiện có:

```tsx
import { Button } from '@/components/ui/button';

<div className="flex flex-wrap gap-3">
  <Button type="submit" disabled={isSubmitting}>
    {isSubmitting ? 'Đang lưu…' : 'Lưu thay đổi'}
  </Button>
  <Button type="button" variant="outline" onClick={onCancel}>
    Quay lại
  </Button>
</div>;
```

`isSubmitting` và `onCancel` do màn hình cung cấp. Không thêm một variant chưa tồn tại rồi sử dụng ngay; thay đổi API của component chung phải được review.

## 7. Trạng thái và phản hồi

- **Loading:** có mô tả hoặc skeleton, không để vùng trắng không giải thích; chỉ disable thao tác cần chặn, tránh gửi lặp.
- **Empty:** nói rõ chưa có kết quả/dữ liệu, gợi ý bỏ lọc hoặc tạo mới nếu người dùng có quyền.
- **Error:** tiếng Việt dễ hiểu, lỗi form cạnh trường; lỗi tải có cách thử lại. Không hiện stack trace, lỗi SQL hoặc khóa bí mật.
- **Success:** xác nhận hành động bằng thông báo phù hợp, không chỉ đổi màu.
- **Pending payment:** trang đang xác minh không tự hiển thị thành công. Kết quả lấy từ backend, không tin query string do client gửi.
- **Giữ ghế:** bộ đếm phản ánh hạn do server cấp; hết hạn báo rõ và cập nhật lại trạng thái ghế.
- Thông báo động dùng `role="status"` hoặc `role="alert"` phù hợp, không liên tục đọc lại bộ đếm mỗi giây qua trình đọc màn hình.

## 8. SeatMap và vé

| Trạng thái ghế            | Hiển thị đề xuất                                    |
| ------------------------- | --------------------------------------------------- |
| Trống                     | Nền trắng, viền rõ và mã ghế                        |
| Đang chọn bởi chính khách | Nền xanh đậm `primary`, chữ trắng và dấu chọn       |
| Đang được người khác giữ  | Màu cảnh báo kèm ký hiệu khóa/nhãn, không chọn được |
| Đã bán                    | Nền xám, dấu X hoặc nhãn đã bán, không chọn được    |

- Có chú giải trạng thái; thường/VIP/đôi được phân biệt bằng nhãn/biểu tượng hoặc hình khối, không chỉ màu.
- Ghế chọn được là button có accessible name gồm mã ghế/loại/trạng thái; có focus và trạng thái chọn như `aria-pressed` phù hợp.
- Mục tiêu vùng tương tác chính khoảng 44×44px; với sơ đồ lớn dùng vùng cuộn thay vì thu nhỏ mọi ghế.
- Vé QR luôn kèm mã vé và thông tin phim/rạp/phòng/suất/ghế bằng chữ; có hướng dẫn check-in. Không mã hóa dữ liệu nhạy cảm trực tiếp vào QR.
- Không dùng màu thành công hoặc trạng thái ghế trên client làm bằng chứng đã mua/được check-in; server xác nhận.

## 9. Accessibility và định dạng nội dung

- Tương phản WCAG AA, thao tác chính bằng bàn phím, focus nhìn thấy; không xóa outline mà không thay thế.
- Ảnh nội dung có alt phù hợp; ảnh trang trí alt rỗng. Icon-only button có accessible name.
- Form có label, hướng dẫn, thông báo lỗi liên kết và không xóa dữ liệu người dùng khi server trả lỗi.
- Tôn trọng `prefers-reduced-motion` nếu thêm animation; không nháy hoặc chuyển động liên tục gây mất tập trung.
- Dùng Intl với locale `vi-VN`; tiền VND, ngày dạng `20/12/2026`, giờ dạng `19:30`, timezone `Asia/Ho_Chi_Minh`.
- Nội dung ngắn, cụ thể: “Đặt vé”, “Lưu thay đổi”, “Hủy đặt chỗ”; không để thuật ngữ kỹ thuật dành cho developer trong màn hình sản phẩm hoàn chỉnh.

## 10. Cách áp dụng và review

- Leader quản lý theme/layout và duyệt thay đổi component chung; mỗi người chịu trách nhiệm UI mô-đun mình.
- Thay đổi mã màu, font, token hoặc props component chung: gửi PR, mô tả lý do và cập nhật tài liệu này cùng code liên quan.
- Quy tắc mới chưa có trong code phải được bổ sung vào theme/component trước khi nhiều người dùng. Không coi tài liệu là bằng chứng đã triển khai.
- Với trang mới, gửi ảnh tại 360/768/1280px và cách kiểm tra tương tác; ưu tiên review một màn hình mẫu sớm thay vì chờ xong mô-đun.

### Checklist PR giao diện

- [ ] Đúng layout, font và màu chung; không tạo component nền trùng.
- [ ] Không tràn trang ở 360/768/1280px; bảng/SeatMap cuộn riêng nếu cần.
- [ ] Có loading, empty, error, success và disable/pending khi phù hợp.
- [ ] Form có label/lỗi; bàn phím/focus/độ tương phản được kiểm tra.
- [ ] Thông tin tiền, ngày và giờ đúng định dạng/múi giờ.
- [ ] API lỗi hoặc request chậm không làm giao diện báo thành công sai.
- [ ] Có ảnh/cách kiểm tra và test phù hợp cho thay đổi quan trọng.
