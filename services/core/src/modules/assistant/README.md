# assistant

Dùng AI đổi câu hỏi của khách thành điều kiện tra cứu phim, rạp, suất chiếu, kèm một lời dẫn ngắn của trợ lý Mây. Schema chung: [packages/contracts/src/assistant.ts](../../../../../packages/contracts/src/assistant.ts).

| File                   | Vai trò                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| `assistant.router.ts`  | Route, kiểm tra đầu vào, giới hạn 10 câu/phút mỗi IP, đổi lỗi AI thành 503       |
| `assistant.service.ts` | Đọc danh mục công khai, che thông tin cá nhân, gọi AI, kiểm tra kết quả          |
| `assistant.persona.ts` | Hướng dẫn cho AI: tính cách của Mây, cách viết lời dẫn, cách phân loại câu hỏi   |
| `assistant.reply.ts`   | Bộ lọc lời dẫn trước khi trả về                                                  |
| `assistant.model.ts`   | Interface `AssistantModel`; đổi nhà cung cấp chỉ cần viết adapter mới            |
| `gemini-model.ts`      | Adapter Gemini Interactions API, tối đa 8 giây, thử lại 1 lần khi Gemini báo 503 |

## API

`POST /api/v1/assistant/intents` với `{ "question": "...", "conversation": [{ "question": "...", "reply": "..." }], "currentMovieId": "..." }`. Chỉ `question` là bắt buộc (≤ 200 ký tự). `conversation` là tối đa 3 lượt trước, gồm cả lời của Mây. Câu có dấu tiếng Việt thì service gửi thêm `replyLanguage` để AI không trả lời bằng tiếng Anh.

| Mã                          | Khi nào                                                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 200                         | `data`: `kind`, `movieId`, `cinemaId`, `date`, `timeSlot`, `format`, `movieIds`, `age`, `language`, `reply`, `suggestions` |
| 400 `VALIDATION_ERROR`      | Câu hỏi trống, quá dài hoặc có trường lạ                                                                                   |
| 429 `RATE_LIMITED`          | Quá 10 câu mỗi phút                                                                                                        |
| 503 `ASSISTANT_UNAVAILABLE` | Chưa có khóa, AI lỗi, hết lượt, quá thời gian hoặc trả sai schema                                                          |

## Cấu hình

| Biến             | Ý nghĩa                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY` | Khóa tạo ở Google AI Studio, chỉ đặt ở server. Để trống thì API trả 503 và giao diện dùng từ khóa |
| `GEMINI_MODEL`   | Mặc định `gemini-3.5-flash-lite`                                                                  |

## An toàn

- AI chỉ nhận danh mục công khai và câu hỏi đã che email, số điện thoại, mã vé; không có quyền truy vấn hay ghi CSDL.
- AI chỉ chọn mã trong danh mục (`M1`, `C1`); mã lạ bị bỏ. Kết quả được kiểm tra bằng zod trước khi trả về.
- `reply` bị bỏ (`null`) nếu có giờ, ngày, tiền, nhãn tuổi, khuyến mãi, tình trạng ghế, lời hứa đặt vé, con số khách không nhắc tới, sai ngôn ngữ hoặc dài quá 240 ký tự. Điều kiện tra cứu vẫn giữ. Số liệu luôn do giao diện lấy từ API.
- Gửi kèm `store: false`; log chỉ ghi lý do lỗi, không ghi câu hỏi. Với gói miễn phí, Google có thể dùng nội dung gửi đi để cải thiện sản phẩm.

Kiểm thử: `npx vitest run tests/assistant.test.ts` (không gọi Google).
