import {
  adminScheduleQuerySchema,
  cancellationPreviewSchema,
  cancelShowtimeRequestSchema,
  cancelShowtimeResponseSchema,
  adminScheduleListSchema,
  scheduleQuerySchema,
  priceSheetSchema,
  defaultPricesResponseSchema,
  scheduleIdSchema,
  showtimeInputSchema,
  showtimePatchSchema,
  comboInputSchema,
  comboPatchSchema,
  cinemaFilterSchema,
  comboResponseSchema,
  comboListSchema,
  scheduleResponseSchema,
  scheduleListSchema,
  filmOptionsSchema,
} from '@skycinema/contracts';
import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import type { z } from 'zod';
import {
  cinemaParamsSchema,
  cinemaResponseSchema,
  cinemaRoomParamsSchema,
  cinemaRoomResponseSchema,
  cinemaRoomsListResponseSchema,
  cinemaRoomSeatsResponseSchema,
  saveRoomSeatsSchema,
  cinemaShowtimeLayoutParamsSchema,
  cinemaShowtimeLayoutResponseSchema,
  cinemasListQuerySchema,
  cinemasListResponseSchema,
  createCinemaRoomSchema,
  createCinemaSchema,
  errorSchema,
  updateCinemaRoomSchema,
  updateCinemaSchema,
} from '@skycinema/contracts';

type ResourcePath = Parameters<OpenAPIRegistry['registerPath']>[0];

function json(description: string, schema: z.ZodType) {
  return { description, content: { 'application/json': { schema } } };
}

export function registerCinemasOpenApi(registry: OpenAPIRegistry) {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/showtimes/{id}/cancel-preview',
    tags: ['Cinemas'],
    summary:
      'Xem số đơn, số vé đã soát và tổng tiền dự kiến hoàn trước khi hủy suất',
    security: [{ bearerAuth: [] }],
    request: { params: scheduleIdSchema },
    responses: {
      200: json('Ước tính tại thời điểm xem', cancellationPreviewSchema),
      400: json('Mã suất không hợp lệ', errorSchema),
      401: json('Chưa đăng nhập', errorSchema),
      403: json('Không đủ quyền', errorSchema),
      404: json('Không tìm thấy suất trong phạm vi rạp', errorSchema),
    },
  });
  registry.registerPath({
    method: 'post',
    path: '/api/v1/admin/showtimes/{id}/cancel',
    tags: ['Cinemas'],
    summary: 'Hủy suất do sự cố rạp, vô hiệu vé và xếp hàng hoàn tiền toàn bộ',
    security: [{ bearerAuth: [] }],
    request: {
      params: scheduleIdSchema,
      body: {
        content: {
          'application/json': { schema: cancelShowtimeRequestSchema },
        },
      },
    },
    responses: {
      200: json(
        'Đã hủy hoặc phát lại yêu cầu hủy',
        cancelShowtimeResponseSchema,
      ),
      400: json('Lý do không hợp lệ', errorSchema),
      401: json('Chưa đăng nhập', errorSchema),
      403: json('Không có quyền tại rạp', errorSchema),
      404: json('Không có suất', errorSchema),
      409: json('Suất đã kết thúc', errorSchema),
    },
  });
  const security = registry.registerComponent(
    'securitySchemes',
    'cinemasBearer',
    {
      type: 'http',
      scheme: 'bearer',
      description: 'JWT của quản trị viên hoặc quản lý rạp',
    },
  );
  const listings = [
    [
      '/showtimes',
      'Lịch chiếu công khai theo giờ Việt Nam',
      scheduleQuerySchema,
      scheduleListSchema,
    ],
    [
      '/admin/showtimes',
      'Lịch chiếu trong phạm vi quản lý',
      adminScheduleQuerySchema,
      adminScheduleListSchema,
    ],
    [
      '/admin/showtimes/films',
      'Phim đang hoạt động và phim nháp đã nhập từ TMDB để xếp lịch',
      cinemasListQuerySchema,
      filmOptionsSchema,
    ],
    ['/combos', 'Combo đang bán của rạp', cinemaFilterSchema, comboListSchema],
    [
      '/admin/combos',
      'Tất cả combo của rạp (admin)',
      cinemaFilterSchema,
      comboListSchema,
    ],
  ] as const;
  const protectedResponses = {
    401: json('Cần đăng nhập', errorSchema),
    403: json('Không đủ quyền', errorSchema),
  };
  for (const [path, summary, query, response] of listings) {
    const managed = path.startsWith('/admin');
    registry.registerPath({
      method: 'get',
      path: '/api/v1' + path,
      tags: ['Cinemas'],
      summary,
      description:
        path === '/showtimes'
          ? 'Lọc theo movieId, cinemaId, format và ngày bắt đầu tại Việt Nam. fromTime tính cả mốc đầu, toTime loại mốc cuối. Dùng id cho /showtimes/{showtimeId}/seats và cinemaId cho /combos. Khóa nút đặt vé nếu onlineBookingClosed là true.'
          : path === '/combos'
            ? 'Bắt buộc truyền cinemaId của suất chiếu. Chỉ trả combo đang bán của rạp hoạt động. Khi đặt chỗ, gửi comboId và quantity để Core tính tiền.'
            : undefined,
      request: { query },
      ...(managed ? { security: [{ cinemasBearer: [] }] } : {}),
      responses: {
        200: json(summary, response),
        400: json('Bộ lọc không hợp lệ', errorSchema),
        ...(managed ? protectedResponses : {}),
      },
    });
  }
  const changes = [
    [
      'post',
      '/showtimes',
      'Tạo suất nháp',
      showtimeInputSchema,
      scheduleResponseSchema,
    ],
    [
      'patch',
      '/showtimes/{id}',
      'Sửa suất nháp hoặc chuyển trạng thái',
      showtimePatchSchema,
      scheduleResponseSchema,
    ],
    [
      'put',
      '/showtimes/{id}/prices',
      'Đặt giá cho suất nháp (admin)',
      priceSheetSchema,
      scheduleResponseSchema,
    ],
    [
      'post',
      '/combos',
      'Thêm combo (admin)',
      comboInputSchema,
      comboResponseSchema,
    ],
    [
      'patch',
      '/combos/{id}',
      'Sửa hoặc ngừng bán combo (admin)',
      comboPatchSchema,
      comboResponseSchema,
    ],
  ] as const;
  for (const [method, path, summary, input, response] of changes) {
    registry.registerPath({
      method,
      path: '/api/v1/admin' + path,
      tags: ['Cinemas'],
      summary,
      description:
        path === '/showtimes'
          ? 'Admin hoặc quản lý rạp được gán gửi startsAtIso kèm múi giờ. Ngày chiếu tại Việt Nam phải từ ngày khởi chiếu. Core tính endsAtIso từ thời lượng phim và sao chép giá mặc định của rạp nếu có. Cho phép suất kế tiếp bắt đầu đúng giờ kết thúc suất trước.'
          : path === '/showtimes/{id}'
            ? 'Sửa lịch trong cùng rạp khi còn ở trạng thái draft. Gửi riêng status để chuyển trạng thái. Mở bán cần ghế khả dụng, đủ giá, ngày chiếu hợp lệ và còn hơn 15 phút trước giờ chiếu. Chỉ bắt đầu từ startsAtIso đến trước endsAtIso khi phòng chưa chiếu suất khác. Từ endsAtIso có thể kết thúc hoặc xác nhận đã chiếu nếu bỏ lỡ thao tác bắt đầu.'
            : undefined,
      security: [{ cinemasBearer: [] }],
      request: {
        ...(method === 'post' ? {} : { params: scheduleIdSchema }),
        body: { required: true, ...json(summary, input) },
      },
      responses: {
        [method === 'post' ? 201 : 200]: json(summary, response),
        ...protectedResponses,
        400: json('Dữ liệu sai', errorSchema),
        404: json('Không tìm thấy', errorSchema),
        409: json(
          path.startsWith('/combos')
            ? 'DUPLICATE_CODE — Mã combo đã tồn tại tại rạp'
            : method === 'put'
              ? 'FROZEN — Chỉ có thể đặt giá khi suất còn là bản nháp'
              : method === 'post'
                ? 'SCHEDULE_CONFLICT — Khoảng chiếu trùng với một suất khác trong cùng phòng'
                : 'SCHEDULE_CONFLICT khi trùng lịch phòng, FROZEN khi lịch đã chốt, MISSING_PRICES khi thiếu ghế hoặc giá, SALES_CLOSED khi quá hạn mở bán, TOO_EARLY khi chưa đến giờ chiếu hoặc INVALID_TRANSITION khi chuyển trạng thái sai',
          errorSchema,
        ),
      },
    });
  }
  const root = '/api/v1/cinemas';
  const cinema = `${root}/{cinemaId}`;
  const rooms = `${cinema}/rooms`;
  const room = `${rooms}/{roomId}`;
  const inCinema = { params: cinemaParamsSchema };
  const inRoom = { params: cinemaRoomParamsSchema };
  const notFound = json('Không tìm thấy rạp hoặc phòng', errorSchema);
  const duplicate = json('Mã đã được sử dụng', errorSchema);

  const paths: ResourcePath[] = [
    {
      method: 'get',
      path: cinema + '/default-prices',
      summary: 'Giá mặc định của rạp, null nếu chưa đặt',
      request: inCinema,
      responses: {
        200: json('Giá mặc định', defaultPricesResponseSchema),
        404: notFound,
      },
    },
    {
      method: 'put',
      path: cinema + '/default-prices',
      summary: 'Đặt giá mặc định cho suất tạo mới tại rạp (admin)',
      request: {
        ...inCinema,
        body: {
          required: true,
          ...json(
            'Giá Người lớn, Người lớn đôi, HSSV-U22 và HSSV-U22 đôi',
            priceSheetSchema,
          ),
        },
      },
      responses: {
        200: json('Giá đã lưu', defaultPricesResponseSchema),
        404: notFound,
      },
    },
    {
      method: 'put',
      path: `${room}/seats`,
      summary: 'Lưu sơ đồ ghế theo phiên bản (admin)',
      description:
        'Gửi toàn bộ sơ đồ kèm version. Với phòng đã có suất hoặc vé, confirmPublishedChanges = true cho phép sửa các ghế chưa giữ, chưa bán và cập nhật sức chứa các suất sắp chiếu. Nếu không xác nhận, phòng locked không được thay đổi. Nếu maintenanceOnly = true, chỉ thay đổi isAvailable và giữ nguyên vị trí, loại ghế. Đặt isAvailable = false để bảo trì ghế hoặc true để khôi phục. Khi bỏ qua trường này, vị trí cũ giữ trạng thái hiện tại, ghế mới mặc định được bán.',
      request: {
        ...inRoom,
        body: {
          required: true,
          ...json('Các vị trí ghế và phiên bản hiện tại', saveRoomSeatsSchema),
        },
      },
      responses: {
        200: json('Sơ đồ đã lưu', cinemaRoomSeatsResponseSchema),
        404: notFound,
        409: json('Sơ đồ đã thay đổi hoặc đang khóa', errorSchema),
      },
    },
    {
      method: 'get',
      path: root,
      summary: 'Danh sách cụm rạp',
      request: { query: cinemasListQuerySchema },
      responses: { 200: json('Danh sách cụm rạp', cinemasListResponseSchema) },
    },
    {
      method: 'post',
      path: root,
      summary: 'Tạo cụm rạp',
      request: {
        body: { required: true, ...json('Cụm rạp mới', createCinemaSchema) },
      },
      responses: {
        201: json('Cụm rạp đã tạo', cinemaResponseSchema),
        409: duplicate,
      },
    },
    {
      method: 'get',
      path: cinema,
      summary: 'Chi tiết cụm rạp',
      request: inCinema,
      responses: {
        200: json('Chi tiết cụm rạp', cinemaResponseSchema),
        404: notFound,
      },
    },
    {
      method: 'patch',
      path: cinema,
      summary: 'Cập nhật cụm rạp',
      request: {
        ...inCinema,
        body: {
          required: true,
          ...json('Các trường cập nhật', updateCinemaSchema),
        },
      },
      responses: {
        200: json('Cụm rạp đã cập nhật', cinemaResponseSchema),
        404: notFound,
        409: duplicate,
      },
    },
    {
      method: 'get',
      path: rooms,
      summary: 'Danh sách phòng thuộc cụm rạp',
      request: { ...inCinema, query: cinemasListQuerySchema },
      responses: {
        200: json('Danh sách phòng', cinemaRoomsListResponseSchema),
        404: notFound,
      },
    },
    {
      method: 'post',
      path: rooms,
      summary: 'Tạo phòng trong cụm rạp',
      request: {
        ...inCinema,
        body: { required: true, ...json('Phòng mới', createCinemaRoomSchema) },
      },
      responses: {
        201: json('Phòng đã tạo', cinemaRoomResponseSchema),
        404: notFound,
        409: duplicate,
      },
    },
    {
      method: 'get',
      path: room,
      summary: 'Chi tiết phòng',
      request: inRoom,
      responses: {
        200: json('Chi tiết phòng', cinemaRoomResponseSchema),
        404: notFound,
      },
    },
    {
      method: 'patch',
      path: room,
      summary: 'Cập nhật phòng',
      request: {
        ...inRoom,
        body: {
          required: true,
          ...json('Các trường cập nhật', updateCinemaRoomSchema),
        },
      },
      responses: {
        200: json('Phòng đã cập nhật', cinemaRoomResponseSchema),
        404: notFound,
        409: duplicate,
      },
    },
    {
      method: 'get',
      path: `${room}/seats`,
      summary: 'Sơ đồ ghế vật lý của phòng',
      description:
        'capacity tính tất cả chỗ trong phòng. sellableCapacity loại chỗ bảo trì. Một ghế đôi tính hai chỗ.',
      request: inRoom,
      responses: {
        200: json('Sơ đồ ghế', cinemaRoomSeatsResponseSchema),
        404: notFound,
      },
    },
  ];

  for (const path of paths) {
    registry.registerPath({
      ...path,
      tags: ['Cinemas'],
      security: [{ [security.name]: [] }],
      responses: {
        400: json('Dữ liệu không hợp lệ', errorSchema),
        401: json('Cần xác thực', errorSchema),
        403: json('Không đủ quyền', errorSchema),
        ...path.responses,
      },
    });
  }

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{showtimeId}/seat-layout',
    tags: ['Cinemas'],
    summary: 'Sơ đồ ghế và giá của suất đang mở bán',
    description:
      'Giá VND của ghế đôi tính cho cả cặp. Ghế có isAvailable = false vẫn hiện trên sơ đồ với trạng thái unavailable trong GET /api/v1/showtimes/{showtimeId}/seats. Dùng API này để kiểm tra thêm trạng thái giữ và đặt ghế.',
    request: { params: cinemaShowtimeLayoutParamsSchema },
    responses: {
      200: json('Sơ đồ ghế theo suất', cinemaShowtimeLayoutResponseSchema),
      400: json('Mã suất chiếu không hợp lệ', errorSchema),
      404: json('Suất không có sơ đồ đủ điều kiện mở bán', errorSchema),
    },
  });
}
