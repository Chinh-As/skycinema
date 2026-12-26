import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import {
  adminBookingRefundRequestSchema,
  bookingCancellationResponseSchema,
  bookingCombosResponseSchema,
  bookingDetailResponseSchema,
  checkInResponseSchema,
  confirmCheckInRequestSchema,
  createBookingRequestSchema,
  createSeatHoldRequestSchema,
  createSeatHoldResponseSchema,
  errorSchema,
  lookupBookingRequestSchema,
  lookupBookingResponseSchema,
  paymentCallbackAckSchema,
  paymentCallbackPayloadSchema,
  paymentRefundResponseSchema,
  refundCallbackAckSchema,
  refundCallbackPayloadSchema,
  paymentTransactionResponseSchema,
  releaseSeatHoldResponseSchema,
  seatHoldDetailResponseSchema,
  showtimeSeatsResponseSchema,
  showtimeAudienceResponseSchema,
  staffBookingListQuerySchema,
  staffBookingListResponseSchema,
  staffShowtimesResponseSchema,
  ticketValidationResponseSchema,
  userBookingListQuerySchema,
  userBookingListResponseSchema,
} from '@skycinema/contracts';

export function registerBookingsOpenApi(registry: OpenAPIRegistry) {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{showtimeId}/seats',
    summary: 'Đọc sơ đồ ghế và trạng thái chiếm giữ hiện hành của suất chiếu',
    security: [{ bearerAuth: [] }, { guestSessionCookie: [] }, {}],
    request: {
      params: z.object({ showtimeId: z.string().min(1) }),
    },
    responses: {
      200: {
        description:
          'Danh sách ghế kèm trạng thái hiện hành và phiên giữ (nếu có)',
        content: {
          'application/json': { schema: showtimeSeatsResponseSchema },
        },
      },
      404: {
        description: 'Không tìm thấy suất chiếu',
        content: { 'application/json': { schema: errorSchema } },
      },
      503: {
        description: 'Nguồn sơ đồ phân hệ Rạp tạm gián đoạn',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/showtimes/{showtimeId}/holds',
    summary:
      'Giữ 1–8 chỗ. studentSeatIds là tập con của seatIds dành cho HSSV-U22. Core chọn giá đơn hoặc đôi và quyết định hạn giữ ghế.',
    security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
    request: {
      params: z.object({ showtimeId: z.string().min(1) }),
      body: {
        content: {
          'application/json': { schema: createSeatHoldRequestSchema },
        },
      },
    },
    responses: {
      201: {
        description:
          'Giữ ghế thành công; expiresAtIso và serverNowIso là mốc thời gian do Core cấp. Hạn giữ tối đa 5 phút và bị rút ngắn tại mốc đóng bán online trước giờ chiếu 15 phút.',
        content: {
          'application/json': { schema: createSeatHoldResponseSchema },
        },
      },
      400: {
        description:
          'Dữ liệu chọn ghế không hợp lệ, quá 8 vé, thiếu một ghế đôi, hoặc SEAT_COUNT_MISMATCH khi tổng seat_count server-resolved không bằng expectedTicketCount.',
        content: { 'application/json': { schema: errorSchema } },
      },
      404: {
        description: 'Không tìm thấy suất chiếu',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description:
          'Xung đột giữ trùng ghế (SEAT_CONFLICT), ghế bảo trì/không khả dụng (SEAT_UNAVAILABLE) hoặc suất chiếu đã ngừng bán online (ONLINE_SALES_CLOSED)',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/holds/{holdId}',
    summary: 'Giải phóng phiên giữ ghế thuộc chủ sở hữu hiện tại',
    security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
    request: {
      params: z.object({ holdId: z.string().uuid() }),
    },
    responses: {
      200: {
        description:
          'Đã giải phóng (hoặc xác nhận lũy đẳng nếu đã released/expired)',
        content: {
          'application/json': { schema: releaseSeatHoldResponseSchema },
        },
      },
      403: {
        description: 'Không phải chủ sở hữu phiên giữ ghế',
        content: { 'application/json': { schema: errorSchema } },
      },
      404: {
        description: 'Không tìm thấy phiên giữ ghế',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Phiên giữ đã chuyển thành đơn đặt chỗ',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/holds/{holdId}',
    summary: 'Đọc chi tiết phiên giữ ghế còn hiệu lực của chủ sở hữu',
    security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
    request: {
      params: z.object({ holdId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: 'Thông tin suất chiếu và ghế đang giữ',
        content: {
          'application/json': { schema: seatHoldDetailResponseSchema },
        },
      },
      403: {
        description: 'Không phải chủ sở hữu phiên giữ ghế',
        content: { 'application/json': { schema: errorSchema } },
      },
      404: {
        description: 'Không tìm thấy phiên giữ ghế',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Phiên giữ đã hết hạn hoặc đã chuyển thành đơn đặt chỗ',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings/combos',
    summary:
      'Lấy danh mục combo bắp nước đang mở bán theo rạp kèm đơn giá VND từ server',
    security: [],
    request: {
      query: z.object({ cinemaId: z.string().uuid() }),
    },
    responses: {
      200: {
        description: 'Danh mục combo đang mở bán của rạp',
        content: {
          'application/json': { schema: bookingCombosResponseSchema },
        },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings',
    summary:
      'Liệt kê danh sách đặt chỗ của tài khoản hiện tại có phân trang và phân loại Sắp tới / Lịch sử',
    security: [{ bearerAuth: [] }],
    request: {
      query: userBookingListQuerySchema,
    },
    responses: {
      200: {
        description:
          'Danh sách đơn đặt chỗ thuộc chủ tài khoản kèm tổng đếm theo tab và phân trang',
        content: {
          'application/json': { schema: userBookingListResponseSchema },
        },
      },
      400: {
        description: 'Tham số lọc hoặc phân trang không hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
      401: {
        description: 'Chưa đăng nhập',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings',
    summary:
      'Tạo đơn đặt chỗ từ phiên giữ ghế cho Guest/Customer với tổng tiền tính tại server',
    security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
    request: {
      body: {
        content: {
          'application/json': { schema: createBookingRequestSchema },
        },
      },
    },
    responses: {
      201: {
        description: 'Tạo đơn đặt chỗ thành công ở trạng thái pending_payment',
        content: {
          'application/json': { schema: bookingDetailResponseSchema },
        },
      },
      400: {
        description: 'Dữ liệu đầu vào hoặc combo không hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
      401: {
        description: 'Thiếu phiên khách hàng hoặc token đăng nhập',
        content: { 'application/json': { schema: errorSchema } },
      },
      403: {
        description: 'Không có quyền sử dụng phiên giữ ghế',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Phiên giữ đã hết hạn, đã chuyển đơn hoặc hết giờ mở bán',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/lookup',
    summary:
      'Tra cứu đơn đặt chỗ bằng mã đặt chỗ và email (có rate limit & cấp cookie tra cứu)',
    security: [],
    request: {
      body: {
        content: {
          'application/json': { schema: lookupBookingRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description:
          'Tóm tắt đơn đặt chỗ (hỗ trợ cả 4 trạng thái: pending_payment, confirmed, cancelled, expired) đã che thông tin cá nhân',
        content: {
          'application/json': { schema: lookupBookingResponseSchema },
        },
      },
      404: {
        description: 'Không tìm thấy đơn khớp mã và email',
        content: { 'application/json': { schema: errorSchema } },
      },
      429: {
        description: 'Vượt ngưỡng tần suất tra cứu',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings/{bookingId}',
    summary:
      'Đọc chi tiết đơn đặt chỗ theo mã UUID hoặc bookingCode với phân quyền & mức che PII phù hợp',
    security: [
      { bearerAuth: [] },
      { guestSessionCookie: [] },
      { lookupSessionCookie: [] },
    ],
    request: {
      params: z.object({ bookingId: z.string().min(1) }),
    },
    responses: {
      200: {
        description: 'Chi tiết đơn đặt chỗ (full hoặc masked theo quyền)',
        content: {
          'application/json': { schema: bookingDetailResponseSchema },
        },
      },
      401: {
        description: 'Chưa xác thực phiên chủ đơn hoặc tra cứu',
        content: { 'application/json': { schema: errorSchema } },
      },
      403: {
        description: 'Không có quyền hoặc ngoài phạm vi cụm rạp',
        content: { 'application/json': { schema: errorSchema } },
      },
      404: {
        description: 'Không tìm thấy đơn đặt chỗ',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{bookingId}/payments',
    summary:
      'Core proxy khởi tạo giao dịch thanh toán sang Payment Service (kiểm tra chủ đơn)',
    security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
    request: {
      params: z.object({ bookingId: z.string().min(1) }),
    },
    responses: {
      200: {
        description: 'Trả lại giao dịch pending đang hiệu lực (lũy đẳng)',
        content: {
          'application/json': { schema: paymentTransactionResponseSchema },
        },
      },
      201: {
        description: 'Khởi tạo giao dịch thanh toán mới thành công',
        content: {
          'application/json': { schema: paymentTransactionResponseSchema },
        },
      },
      401: {
        description: 'Chưa xác thực chủ đơn',
        content: { 'application/json': { schema: errorSchema } },
      },
      403: {
        description: 'Không phải chủ sở hữu đơn đặt chỗ',
        content: { 'application/json': { schema: errorSchema } },
      },
      404: {
        description: 'Không tìm thấy đơn đặt chỗ',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Đơn đã hết hạn hoặc không ở trạng thái chờ thanh toán',
        content: { 'application/json': { schema: errorSchema } },
      },
      502: {
        description: 'Dịch vụ thanh toán lỗi hoặc quá thời gian chờ',
        content: { 'application/json': { schema: errorSchema } },
      },
      503: {
        description: 'Chưa cấu hình kết nối dịch vụ thanh toán',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/bookings/{bookingId}/payments/{paymentTransactionId}',
    summary: 'Core proxy đọc trạng thái giao dịch thanh toán thuộc đơn đặt chỗ',
    security: [
      { bearerAuth: [] },
      { guestSessionCookie: [] },
      { lookupSessionCookie: [] },
    ],
    request: {
      params: z.object({
        bookingId: z.string().min(1),
        paymentTransactionId: z.string().min(1),
      }),
    },
    responses: {
      200: {
        description: 'Trạng thái giao dịch hiện hành từ dịch vụ Payment',
        content: {
          'application/json': { schema: paymentTransactionResponseSchema },
        },
      },
      401: {
        description: 'Chưa xác thực',
        content: { 'application/json': { schema: errorSchema } },
      },
      403: {
        description: 'Không có quyền hoặc ngoài phạm vi cụm rạp',
        content: { 'application/json': { schema: errorSchema } },
      },
      404: {
        description: 'Không tìm thấy đơn hoặc giao dịch không thuộc đơn',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{bookingId}/cancel',
    summary:
      'Hủy đơn đã thanh toán đủ điều kiện và khởi tạo hoàn tiền toàn phần',
    security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
    request: { params: z.object({ bookingId: z.string().min(1) }) },
    responses: {
      200: {
        description:
          'Đơn đã hủy; trạng thái hoàn tiền được trả riêng và có thể còn pending',
        content: {
          'application/json': {
            schema: z.object({ data: bookingCancellationResponseSchema }),
          },
        },
      },
      403: {
        description: 'Không sở hữu đơn đặt chỗ',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description:
          'Đơn chưa thanh toán, đã check-in hoặc quá hạn hủy 60 phút',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/bookings/{bookingId}/refund-retry',
    summary: 'Thử lại hoàn tiền cho đơn đã hủy bằng cùng mã hoàn tiền lũy đẳng',
    security: [{ bearerAuth: [] }, { guestSessionCookie: [] }],
    request: { params: z.object({ bookingId: z.string().min(1) }) },
    responses: {
      200: {
        description: 'Trạng thái hoàn tiền hiện tại',
        content: {
          'application/json': {
            schema: z.object({ data: bookingCancellationResponseSchema }),
          },
        },
      },
      403: {
        description: 'Không sở hữu đơn đặt chỗ',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Đơn chưa bị hủy',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/internal/bookings/payment-callback',
    summary:
      'Nhận callback kết quả thanh toán (succeeded, failed, expired) từ Payment Service (xác minh HMAC-SHA256, chống trùng, phát hành vé)',
    security: [{ paymentHmac: [] }],
    request: {
      headers: z.object({
        'X-Payment-Timestamp': z.string(),
        'X-Payment-Signature': z.string(),
      }),
      body: {
        content: {
          'application/json': { schema: paymentCallbackPayloadSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'ACK kết quả xử lý callback (lũy đẳng)',
        content: {
          'application/json': { schema: paymentCallbackAckSchema },
        },
      },
      400: {
        description: 'Payload callback không hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
      401: {
        description: 'Chữ ký HMAC hoặc dấu thời gian không hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/internal/bookings/refund-callback',
    summary: 'Nhận kết quả hoàn tiền từ Payment bằng callback HMAC lũy đẳng',
    security: [{ paymentHmac: [] }],
    request: {
      headers: z.object({
        'X-Payment-Timestamp': z.string(),
        'X-Payment-Signature': z.string(),
      }),
      body: {
        content: {
          'application/json': { schema: refundCallbackPayloadSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'ACK kết quả callback; callback trùng không lặp hiệu ứng',
        content: { 'application/json': { schema: refundCallbackAckSchema } },
      },
      400: {
        description: 'Payload callback không hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
      401: {
        description: 'Chữ ký HMAC hoặc dấu thời gian không hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Callback không khớp booking hoặc giao dịch hoàn tiền',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/staff/bookings',
    summary: 'Liệt kê đặt chỗ trong phạm vi rạp được phân công',
    security: [{ bearerAuth: [] }],
    request: { query: staffBookingListQuerySchema },
    responses: {
      200: {
        description: 'Danh sách đặt chỗ với thông tin liên hệ đã che',
        content: {
          'application/json': { schema: staffBookingListResponseSchema },
        },
      },
      400: {
        description: 'Bộ lọc danh sách không hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
      403: {
        description: 'Không thuộc phạm vi rạp được phân công',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/staff/showtimes',
    summary:
      'Liệt kê suất chiếu trong phạm vi rạp được phân công của nhân viên',
    security: [{ bearerAuth: [] }],
    responses: {
      200: {
        description: 'Danh sách suất chiếu được phép soát',
        content: {
          'application/json': { schema: staffShowtimesResponseSchema },
        },
      },
      403: {
        description: 'Không có vai trò hoặc phạm vi rạp hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/staff/showtimes/{showtimeId}/audience',
    summary: 'Danh sách vé theo suất chiếu, loại trừ email và số điện thoại',
    security: [{ bearerAuth: [] }],
    request: { params: z.object({ showtimeId: z.string().min(1) }) },
    responses: {
      200: {
        description: 'Danh sách khán giả an toàn PII',
        content: {
          'application/json': { schema: showtimeAudienceResponseSchema },
        },
      },
      403: {
        description: 'Không thuộc phạm vi rạp của suất chiếu',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/staff/showtimes/{showtimeId}/tickets/validate',
    summary: 'Kiểm tra vé mà chưa tiêu thụ lượt vào cổng',
    security: [{ bearerAuth: [] }],
    request: {
      params: z.object({ showtimeId: z.string().min(1) }),
      body: {
        content: {
          'application/json': { schema: confirmCheckInRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Kết quả xem trước xác thực vé',
        content: {
          'application/json': { schema: ticketValidationResponseSchema },
        },
      },
      403: {
        description: 'Không thuộc phạm vi rạp của suất chiếu',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/staff/showtimes/{showtimeId}/check-ins',
    summary: 'Xác nhận check-in nguyên tử cho một vé đã kiểm tra',
    security: [{ bearerAuth: [] }],
    request: {
      params: z.object({ showtimeId: z.string().min(1) }),
      body: {
        content: {
          'application/json': { schema: confirmCheckInRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Check-in thành công',
        content: { 'application/json': { schema: checkInResponseSchema } },
      },
      403: {
        description: 'Không thuộc phạm vi rạp của suất chiếu',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description:
          'Vé đã dùng, đã hủy, chưa thanh toán hoặc không thuộc suất chiếu',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/bookings/{bookingId}/cancel',
    summary: 'Hủy đặt chỗ với quyền quản trị và áp dụng chính sách hoàn tiền',
    security: [{ bearerAuth: [] }],
    request: { params: z.object({ bookingId: z.string().min(1) }) },
    responses: {
      200: {
        description: 'Đơn đã hủy; refund status được trả riêng',
        content: {
          'application/json': {
            schema: z.object({ data: bookingCancellationResponseSchema }),
          },
        },
      },
      403: {
        description: 'Chỉ admin hoặc manager được phép',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Không đáp ứng chính sách hủy',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/bookings/{bookingId}/refund-retry',
    summary: 'Thử lại hoàn tiền cho đơn đã hủy với quyền quản trị',
    security: [{ bearerAuth: [] }],
    request: { params: z.object({ bookingId: z.string().min(1) }) },
    responses: {
      200: {
        description: 'Trạng thái hoàn tiền sau lần thử',
        content: {
          'application/json': {
            schema: z.object({ data: bookingCancellationResponseSchema }),
          },
        },
      },
      403: {
        description: 'Chỉ admin hoặc manager được phép',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Đơn chưa thể thử lại hoàn tiền',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/bookings/{bookingId}/refund',
    summary:
      'Khởi tạo hoặc đồng bộ hoàn tiền lũy đẳng cho đơn đặt chỗ với quyền quản trị',
    security: [{ bearerAuth: [] }],
    request: {
      params: z.object({ bookingId: z.string().min(1) }),
      body: {
        content: {
          'application/json': { schema: adminBookingRefundRequestSchema },
        },
      },
    },
    responses: {
      200: {
        description: 'Kết quả yêu cầu hoàn tiền từ Payment Service',
        content: {
          'application/json': { schema: paymentRefundResponseSchema },
        },
      },
      400: {
        description: 'Mã đơn hoặc dữ liệu hoàn tiền không hợp lệ',
        content: { 'application/json': { schema: errorSchema } },
      },
      401: {
        description: 'Chưa đăng nhập',
        content: { 'application/json': { schema: errorSchema } },
      },
      403: {
        description: 'Không có quyền hoặc ngoài phạm vi cụm rạp',
        content: { 'application/json': { schema: errorSchema } },
      },
      404: {
        description: 'Không tìm thấy đơn đặt chỗ',
        content: { 'application/json': { schema: errorSchema } },
      },
      409: {
        description: 'Đơn chưa có giao dịch thanh toán hoặc chưa thể hoàn tiền',
        content: { 'application/json': { schema: errorSchema } },
      },
    },
  });
}
