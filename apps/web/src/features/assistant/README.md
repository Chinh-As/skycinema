# assistant (Frontend)

Widget **Trợ lý tra cứu khách hàng** dạng nổi trong `CustomerLayout` (`assistant-launcher.tsx`, `assistant-panel.tsx`, `assistant-balloon.tsx`, `assistant-message.tsx`, `use-assistant-chat.ts`).

## Luồng trả lời

1. `assistant-api.ts` tải phim, rạp và ngày chiếu từ API công khai.
2. `assistant-intent.ts` phân tích câu hỏi bằng từ khóa. Câu chào, nhờ đặt/hủy vé hoặc hỏi thông tin cá nhân được trả lời ngay, không gửi cho AI.
3. Câu còn lại gửi `POST /api/v1/assistant/intents` (kèm tối đa 3 câu hỏi trước). Core trả về điều kiện tra cứu, không trả lời văn bản.
4. Điều kiện lịch chiếu AI để trống (rạp, ngày, buổi, định dạng) được lấy từ kết quả phân tích từ khóa.
5. Giao diện dùng điều kiện đó truy vấn `/movies`, `/showtimes` và tự soạn câu trả lời, nên phim, giờ, giá luôn lấy từ hệ thống.

| Trường hợp                     | Cách xử lý                                                                          |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| AI lỗi, hết lượt, chưa có khóa | Dùng kết quả phân tích từ khóa, ghi rõ "AI đang gián đoạn" và có thể chưa đúng phim |
| Không có suất phù hợp          | Báo hết suất và gợi ý suất gần nhất cùng phim, rạp, định dạng                       |
| API phim hoặc suất chiếu lỗi   | Báo lỗi và nút "Thử lại"                                                            |

Chỉ phục vụ dữ liệu công khai; không đặt, hủy, thanh toán hoặc đọc dữ liệu riêng. Phần gọi AI: [services/core/src/modules/assistant](../../../../../services/core/src/modules/assistant/README.md).

Kiểm thử: `npx vitest run tests/web/assistant.test.ts`.
