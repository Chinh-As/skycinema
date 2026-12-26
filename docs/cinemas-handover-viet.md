# Bàn giao phần quản lý rạp và suất chiếu

**Phan Văn Việt · SkyCinema · 26/12/2026**

## Hồ sơ bàn giao ngày 26/12/2026

- [Nghiệm thu sau triển khai và các ảnh minh chứng](cinemas-cloud-2026-12-26.md) · [Kịch bản quay và thuyết trình](cinemas-demo-viet.md) · [Bản sửa báo cáo và cập nhật ghế #45](https://github.com/Chinh-As/skycinema/pull/45).
- [ERD và mô tả bảy bảng Core](database/cinemas.md). `cinemas`, `rooms` và `seats` mô tả cơ sở vật chất. `showtimes` gắn phim với phòng. `cinema_default_prices` cung cấp giá khởi tạo, `price_rules` lưu giá của suất và `combos` lưu danh mục theo rạp. View `cinema_report_showtimes` cung cấp sức chứa khi mở bán cho báo cáo.
- [Số đo và phương pháp](cinemas-performance.md). PostgreSQL cục bộ thực thi truy vấn trang lịch trong 0,788 ms và truy vấn sơ đồ trong 0,057 ms ở lần đo ngày 19/12. Ngày 26/12, trung vị HTTP đến Render là 119,5 ms cho lịch và 287 ms cho trạng thái ghế. Trạng thái ghế chưa đạt mốc 100 ms khi đo từ máy phát triển.
- Chính cần kiểm tra cấu hình kết nối nội bộ Payment trước khi đối chiếu doanh thu trên cloud. Đơn thử dừng ở khâu tạo giao dịch. Giữ riêng số liệu của [lần kiểm thử thành công trên Docker](cinemas-acceptance.md) khi viết báo cáo.

## Phạm vi và lịch sử công việc

| Hạng mục                 | Kết quả có thể kiểm tra                                                                        | Thay đổi liên quan                                                                                         |
| ------------------------ | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Cụm rạp và phòng         | Tạo, sửa và xem danh sách rạp, phòng, truy cập sơ đồ theo phòng                                | [#4](https://github.com/Chinh-As/skycinema/pull/4), [#7](https://github.com/Chinh-As/skycinema/pull/7)     |
| Suất chiếu, giá và combo | Phân quyền theo rạp, tính giờ kết thúc, ngăn trùng phòng, cấp dữ liệu cho trang phim và đặt vé | [#12](https://github.com/Chinh-As/skycinema/pull/12), [#20](https://github.com/Chinh-As/skycinema/pull/20) |
| Sơ đồ và tích hợp đặt vé | Đánh số ghế, bố trí lối đi, ghế đôi, chọn combo trong luồng đặt vé                             | [#19](https://github.com/Chinh-As/skycinema/pull/19), [#21](https://github.com/Chinh-As/skycinema/pull/21) |
| Vận hành và báo cáo      | Bắt đầu, kết thúc suất, bảo trì ghế và chốt sức chứa khi mở bán                                | [#28](https://github.com/Chinh-As/skycinema/pull/28)                                                       |

Xem [ERD và truy vấn đối chiếu](database/cinemas.md), [API Core, phân quyền và UUID demo](../services/core/src/modules/cinemas/README.md) và [hướng dẫn giao diện](../apps/web/src/features/cinemas/README.md).

## Những thay đổi ngày 24/12

- Admin cấu hình giá thường, VIP và đôi cho từng rạp ở `/admin/pricing`. Core sao chép đủ ba mức giá trong transaction tạo suất. Manager của rạp có thể tự tạo và mở bán suất mới. Nếu rạp chưa có giá mặc định, Admin cần nhập giá riêng cho suất nháp. Đổi mặc định không cập nhật các suất đã tạo.
- Khi còn suất đang bán, đang chiếu, đơn chờ thanh toán hoặc đơn đã xác nhận của suất chưa hoàn tất, sơ đồ chỉ cho xem. Nếu chỉ còn đơn đã xác nhận của suất hoàn tất, Admin được chuyển trạng thái bảo trì. Core giữ nguyên UUID, vị trí và loại ghế để vé cũ vẫn tra cứu được.
- Seed `010` bổ sung lịch ngày mai theo giờ Việt Nam ở các khung giờ còn trống của phòng OPS-01. Chạy lại vào ngày khác cần tra UUID theo ngày. Lịch và giá đã chỉnh được giữ nguyên.

## Kịch bản demo

1. Trỏ Core vào PostgreSQL demo. Chạy `npm run db:migrate -w @skycinema/core`, rồi `npm run db:seed -w @skycinema/core`. Bản triển khai đang có dữ liệu thật chỉ cần migration. Xem [tài khoản demo](../services/core/src/modules/auth/README.md).
2. Admin đặt giá thường 82.000 đ tại rạp Nguyễn Trãi. Manager tạo suất mới vào khung giờ trống của một phòng có sơ đồ và kiểm tra giá trước khi **Mở bán**. Suất phải còn hơn 15 phút trước giờ chiếu.
3. An có thể kiểm tra lịch qua `GET /api/v1/showtimes`. Dùng UUID suất vừa tạo để mở `/showtimes/{id}/seats`. Thái đối chiếu sơ đồ vật lý, trạng thái giữ ghế và giá dùng để tạo đặt chỗ.
4. Với Core và Payment đã cấu hình callback và mô phỏng, khách chọn một ghế thường, bỏ qua combo và thanh toán thành công. Staff quét vé và kiểm tra lần quét thứ hai trả 409.
5. Manager bắt đầu và kết thúc suất đúng giờ. Admin kiểm tra điều kiện bảo trì. Chính đối chiếu doanh thu và số vé qua `GET /api/v1/admin/reports/summary` với cùng rạp và khoảng ngày.

### Đối chiếu tự động

[Bài kiểm thử vận hành](../tests/e2e/cinema-operations.spec.ts) dùng phòng 10 chỗ trong schema riêng. Playwright thao tác giao diện cấu hình giá, tạo và mở bán suất, bảo trì ghế. Các bước đặt chỗ, thanh toán giả lập, check-in, chuyển trạng thái và đọc báo cáo gọi API. Core và Payment chạy qua HTTP với PostgreSQL và callback có chữ ký. Chỉ tiến trình kiểm thử thay đổi đồng hồ để đến giờ bắt đầu và kết thúc.

Sau khi bán một vé A1 rồi chuyển ghế đó sang bảo trì, phòng còn 9 chỗ bán được cho lần tiếp theo. Báo cáo của suất cũ vẫn ghi nhận 1 vé, 82.000 đ và 10% lấp đầy trên 10 chỗ lúc mở bán.

## Kết quả kiểm thử cục bộ

Windows, Node.js 26.10.0, PostgreSQL 17.12 và Chromium. Dùng CSDL kiểm thử riêng, với `CINEMAS_TEST_DATABASE_URL` cho Core và `PAYMENT_TEST_DATABASE_URL` cho Payment. Bài vận hành sẽ bỏ qua nếu thiếu một trong hai biến. Web và Core cho các bài quản trị cần dữ liệu demo đã seed. Đặt `E2E_BASE_URL` theo địa chỉ web, mặc định là `http://localhost:8080`.

```sh
npm test -- tests/cinemas tests/shared-showtimes-seed.test.ts
npm run test:e2e -- tests/e2e/admin-cinemas.spec.ts tests/e2e/cinema-operations.spec.ts tests/e2e/cinema-accessibility.spec.ts
```

- Vitest đạt 88/88 cho rạp và seed dùng chung, gồm [15 ca unit test](../tests/cinemas/cinemas-rules.test.ts). Lần chạy toàn bộ cấu hình mặc định với coverage đạt 575/575. Riêng `services/core/src/modules/cinemas` đạt 399/405 dòng (98,52%), 233/247 nhánh (94,33%) và 100/100 hàm.
- Playwright đạt 7/7 cho ba tệp trên. [Kiểm tra giao diện](../tests/e2e/cinema-accessibility.spec.ts) bao gồm 6 màn hình × 3 độ rộng. Không có trang tràn ngang hoặc lỗi Axe mức serious/critical theo bộ quy tắc WCAG 2.1 A/AA đã chọn. Đã thử mở biểu mẫu giá bằng phím Enter. Vẫn cần kiểm tra thủ công với trình đọc màn hình.

## Đo thời gian phản hồi

Chạy `node --import tsx scripts/measure-cinemas.ts` với `DATABASE_URL` của Core demo. Mẫu có 171 suất trong kết quả tìm kiếm, phòng đo có 48 chỗ. Mỗi API được gọi 3 lần làm nóng và 25 lần tuần tự qua localhost. Các số đo chỉ phản ánh môi trường cục bộ, chưa đánh giá tải đồng thời.

| API               | Trung vị (ms) | p95 (ms) |
| ----------------- | ------------: | -------: |
| Danh sách 20 suất |         14,88 |    16,06 |
| Combo của rạp     |          2,08 |     3,45 |
| Sơ đồ vật lý      |          4,31 |     5,18 |
| Trạng thái ghế    |          5,37 |     6,41 |

Xem thêm [phương pháp đo và kế hoạch truy vấn](cinemas-performance.md).

## Ảnh minh chứng

Đặt `CINEMA_SCREENSHOTS=1` khi chạy bài kiểm tra giao diện để tạo lại ảnh trong thư mục kết quả Playwright.

[Suất chiếu ở 360 px](cinemas-evidence/showtimes-360.png) · [Sơ đồ ghế ở 768 px](cinemas-evidence/seats-768.png) · [Thiết lập giá ở 1280 px](cinemas-evidence/pricing-1280.png)
