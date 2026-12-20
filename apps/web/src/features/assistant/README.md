# assistant (Frontend)

Widget **Trợ lý tra cứu khách hàng** dạng nổi trong `CustomerLayout` (`assistant-launcher.tsx`, `assistant-panel.tsx`, `assistant-balloon.tsx`, `assistant-message.tsx`, `use-assistant-chat.ts`).

## Hoạt động hiện tại

- Phân tích ý định phía client (`assistant-intent.ts`) và truy vấn API công khai (`moviesApi`, `showtimesApi` trong `assistant-api.ts`) để gợi ý phim, rạp, suất chiếu, định dạng và khung giờ.
- Chỉ phục vụ dữ liệu công khai; không thực hiện đặt/hủy/thanh toán hoặc truy cập dữ liệu riêng của khách hàng.
- **Chưa triển khai:** kết nối dịch vụ LLM phía server.
