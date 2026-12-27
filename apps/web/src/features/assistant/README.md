# assistant (Frontend)

Widget **Trợ lý tra cứu khách hàng** dạng nổi trong `CustomerLayout`.

| Phần               | File                                                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nút nổi            | `assistant-launcher.tsx`, `assistant-balloon.tsx`, `use-balloon-position.ts`, `balloon-perch.ts`                                                                |
| Lời mời            | `assistant-invite.tsx`, `use-assistant-invite.ts`                                                                                                               |
| Theo từng trang    | `assistant-pages.ts` (lời mời, câu chào, câu bấm sẵn)                                                                                                           |
| Hướng dẫn đặt vé   | `assistant-help.ts` (câu trả lời cố định, không gọi AI hay API)                                                                                                 |
| Khung chat         | `assistant-panel.tsx`, `assistant-welcome.tsx`, `assistant-message.tsx`, `assistant-movie-card.tsx`                                                             |
| Ghế và tính tiền   | `assistant-booking.ts`, `assistant-booking-api.ts`, `assistant-seats.ts`, `assistant-budget.ts`, `assistant-seat-preview.tsx`, `assistant-quote.tsx`            |
| So sánh phim       | `assistant-comparison.ts`, `assistant-comparison-table.tsx`                                                                                                     |
| Tiếng Anh          | `assistant-voice.ts`                                                                                                                                            |
| Hội thoại, dữ liệu | `use-assistant-chat.ts`, `assistant-api.ts` (hỏi AI, ghép lời), `assistant-lookup.ts` (tra cứu, soạn câu trả lời), `assistant-answer.ts`, `assistant-intent.ts` |

## Vị trí của Mây

Mây đậu sát lề phải, cách đáy khoảng 1/3 màn hình. Khi khách dừng cuộn, `use-balloon-position.ts` đo các nút, link, ô nhập trong `#content` và footer; nếu bị đè thì `choosePerch` chọn chỗ trống khác (giữa hoặc gần đáy), không còn chỗ thì nép vào mép phải. Khối không bấm được nhưng không nên bị che thì gắn `data-may-avoid`.

## Lời mời theo trang

- Hiện sau 6 giây, tự ẩn sau 9 giây, mỗi loại trang một lần mỗi phiên (`sessionStorage`). Khách bấm đóng thì không mời nữa trong phiên.
- Không mời khi khách đang điền form, khi bong bóng sẽ che nút hoặc ô nhập, và ở điện thoại trên các trang đặt vé, tra cứu vé.
- Thêm trang mới: thêm một dòng vào `PAGES`. Mỗi câu bấm sẵn phải được bộ từ khóa hoặc `assistant-help.ts` hiểu, test trong `assistant.test.ts` kiểm tra điều này.
- Nội dung `assistant-help.ts` theo "Chính sách nhóm đã thống nhất" trong README gốc. Đổi chính sách thì sửa cả hai chỗ.

## Ghế và tính tiền

`bookingPlan` trong `assistant-intent.ts` nhận ra bốn loại câu; `assistant-booking.ts` tra API công khai và soạn câu trả lời. Phép tính nằm ở hàm thuần, AI không tính tiền và không chọn ghế.

| Loại     | Ví dụ                                   | Dữ liệu                                                          |
| -------- | --------------------------------------- | ---------------------------------------------------------------- |
| `seats`  | "Suất 19:30 còn 2 ghế cạnh nhau không?" | `GET /showtimes/:showtimeId/seats`                               |
| `quote`  | "4 người xem Dune hết bao nhiêu?"       | `prices` của `GET /showtimes`, sơ đồ ghế, `GET /bookings/combos` |
| `budget` | "Có 300 nghìn cho 2 người"              | như trên                                                         |
| `combos` | "Combo cho 2 người"                     | `GET /bookings/combos`                                           |

- `pickSeats` chỉ lấy ghế `available`, có số cột liên tiếp (lối đi làm đứt số cột), ưu tiên gần giữa phòng. Không đủ một dãy thì chia hai nhóm cùng hàng hoặc kề hàng; ghế đôi tính 2 chỗ.
- Suất đang hỏi không đủ ghế thì xét thêm tối đa 3 suất cùng ngày.
- API ghế và combo được gọi không kèm token, cookie. Mây không giữ ghế; thẻ ghế luôn nhắc người khác có thể chọn trước.
- `quote`, `budget` tính theo loại ghế khách hỏi. Bảng giá của suất có thể có giá VIP dù phòng không có ghế VIP, nên Mây xem thêm sơ đồ ghế (mỗi phòng một lần, tối đa 8 phòng). Không có loại ghế đó thì nói rõ, giá loại khác chỉ là phương án thay thế. Không tải được sơ đồ thì dùng bảng giá.
- Suất có bốn giá (người lớn, HSSV-U22, đơn và đôi): mặc định tính giá người lớn, khách nhắc sinh viên, học sinh thì tính giá HSSV-U22. `minPriceVnd` của suất này là giá HSSV-U22 nên không dùng để tính tiền cho người lớn. Suất ba giá cũ (thường, VIP, đôi) vẫn dùng được.
- Giá hiện là dự kiến, giá chính thức do trang chọn ghế và đơn đặt vé tính.
- Câu về combo, và câu về ghế, tính tiền ở trang chọn ghế, không gọi AI.

## So sánh phim

"So sánh Dune với Avengers" hiện bảng thể loại, thời lượng, độ tuổi, giá từ và suất gần nhất của hai phim. Số liệu lấy từ `/movies`, `/showtimes`; câu dẫn chỉ nêu phim nào ngắn hơn, rẻ hơn, không chấm phim nào hay hơn. Khách nêu đủ hai phim thì không gọi AI; mới có một phim thì Mây hỏi phim còn lại.

## Tiếng Anh

- Khách hỏi tiếng Anh thì câu trả lời và thẻ kèm theo chuyển sang tiếng Anh, có `lang="en"`. Nút, tiêu đề khung chat và phần còn lại của web vẫn là tiếng Việt.
- `conversationLanguage` đoán ngôn ngữ theo câu đang hỏi, bỏ tên phim và rạp ra trước. Câu quá ngắn thì theo câu trước.
- Chữ của hệ thống đi qua `say(vi, en)` của `Voice`. Thêm câu mới thì viết đủ hai bản.
- Tên phim dùng tên gốc, tên tiếng Việt nằm ngay dưới. Mô tả phim chỉ có tiếng Việt nên không đưa vào câu trả lời tiếng Anh.

## Luồng trả lời

0. Câu hỏi cách làm (mã đặt chỗ, email vé, giữ ghế, hủy vé...) được `assistant-help.ts` trả lời ngay.
1. `assistant-api.ts` tải phim, rạp và ngày chiếu từ API công khai.
2. `assistant-intent.ts` phân tích câu hỏi bằng từ khóa. Câu chào, nhờ đặt/hủy vé, hỏi thông tin cá nhân hoặc có dấu hiệu tự hại được trả lời ngay, không gửi cho AI.
3. Câu còn lại gửi `POST /api/v1/assistant/intents` (kèm tối đa 3 lượt trước gồm cả lời của Mây, và mã phim đang xem; ở trang chọn ghế là phim của suất đó). Core trả về điều kiện tra cứu và một lời dẫn đã lọc.
4. Điều kiện lịch chiếu AI để trống (rạp, ngày, buổi, định dạng) được lấy từ kết quả phân tích từ khóa. Tuổi người xem lấy số nhỏ hơn giữa AI và từ khóa. Thể loại, thời lượng, "rẻ nhất", giờ cụ thể ("sau 20h") và "tương tự" luôn do `assistant-intent.ts` đọc, dùng cho cả hai chế độ.
5. Thẻ phim có nút giờ chiếu mở thẳng `/showtimes/:showtimeId/seats`. Giao diện dùng điều kiện đó truy vấn `/movies`, `/showtimes` và tự soạn phần dữ liệu (`segments`), nên phim, giờ, giá luôn lấy từ hệ thống. Lời của AI chỉ nằm ở câu dẫn (`lead`) và bị bỏ nếu nhắc phim không có trong kết quả.

| Trường hợp                     | Cách xử lý                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| AI lỗi, hết lượt, chưa có khóa | Dùng kết quả phân tích từ khóa, ghi rõ "AI đang gián đoạn" và có thể chưa đúng phim   |
| Hỏi theo tuổi, thể loại        | Lọc theo nhãn tuổi kể cả phim AI chọn, kết hợp ngày, buổi, rạp; ưu tiên phim còn suất |
| Hỏi trẻ xem được không         | Câu đầu là kết luận do hệ thống viết theo nhãn tuổi, sau đó mới gợi ý phim hợp tuổi   |
| "Phim này" ở trang chi tiết    | Gửi mã phim đang xem để AI hiểu; bộ từ khóa cũng đọc mã này                           |
| Hỏi nối tiếp ("còn ngày mai")  | Giữ phim, tuổi, thể loại, số người của câu trước (web nhớ 10 lượt)                    |
| Không có suất phù hợp          | Báo hết suất và gợi ý suất gần nhất cùng phim, rạp, định dạng                         |
| API phim hoặc suất chiếu lỗi   | Báo lỗi và nút "Thử lại"                                                              |

Chỉ phục vụ dữ liệu công khai; không đặt, hủy, thanh toán hoặc đọc dữ liệu riêng. Phần gọi AI: [services/core/src/modules/assistant](../../../../../services/core/src/modules/assistant/README.md).

Kiểm thử: `npx vitest run tests/web/assistant.test.ts tests/web/assistant-booking.test.ts tests/web/assistant-voice.test.ts`.
