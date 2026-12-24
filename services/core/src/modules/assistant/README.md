# assistant

Dùng AI đổi câu hỏi của khách thành điều kiện tra cứu phim, rạp, suất chiếu. Schema chung: [packages/contracts/src/assistant.ts](../../../../../packages/contracts/src/assistant.ts).

| File                   | Vai trò                                                                          |
| ---------------------- | -------------------------------------------------------------------------------- |
| `assistant.router.ts`  | Route, kiểm tra đầu vào, giới hạn 10 câu/phút mỗi IP, đổi lỗi AI thành 503       |
| `assistant.service.ts` | Đọc danh mục công khai, soạn chỉ dẫn, che thông tin cá nhân, kiểm tra kết quả AI |
| `assistant.model.ts`   | Interface `AssistantModel`; đổi nhà cung cấp chỉ cần viết adapter mới            |
| `gemini-model.ts`      | Adapter Gemini Interactions API, tối đa 8 giây, thử lại 1 lần khi Gemini báo 503 |

## API

`POST /api/v1/assistant/intents` với `{ "question": "...", "history": ["..."] }` (câu hỏi ≤ 200 ký tự, tối đa 3 câu trước).

| Mã                          | Khi nào                                                                         |
| --------------------------- | ------------------------------------------------------------------------------- |
| 200                         | `data`: `kind`, `movieId`, `cinemaId`, `date`, `timeSlot`, `format`, `movieIds` |
| 400 `VALIDATION_ERROR`      | Câu hỏi trống, quá dài hoặc có trường lạ                                        |
| 429 `RATE_LIMITED`          | Quá 10 câu mỗi phút                                                             |
| 503 `ASSISTANT_UNAVAILABLE` | Chưa có khóa, AI lỗi, hết lượt, quá thời gian hoặc trả sai schema               |

## Cấu hình

| Biến             | Ý nghĩa                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY` | Khóa tạo ở Google AI Studio, chỉ đặt ở server. Để trống thì API trả 503 và giao diện dùng từ khóa |
| `GEMINI_MODEL`   | Mặc định `gemini-3.5-flash-lite`                                                                  |

## An toàn

- AI chỉ nhận danh mục công khai và câu hỏi đã che email, số điện thoại, mã vé; không có quyền truy vấn hay ghi CSDL.
- AI chỉ chọn mã trong danh mục (`M1`, `C1`); mã lạ bị bỏ. Kết quả được kiểm tra bằng zod trước khi trả về.
- Gửi kèm `store: false`; log chỉ ghi lý do lỗi, không ghi câu hỏi. Với gói miễn phí, Google có thể dùng nội dung gửi đi để cải thiện sản phẩm.

Kiểm thử: `npx vitest run tests/assistant.test.ts` (không gọi Google).
