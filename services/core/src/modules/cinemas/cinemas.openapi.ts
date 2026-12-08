import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import type { z } from 'zod';
import {
  cinemaParamsSchema,
  cinemaResponseSchema,
  cinemaRoomParamsSchema,
  cinemaRoomResponseSchema,
  cinemaRoomsListResponseSchema,
  cinemaRoomSeatsResponseSchema,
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
  const security = registry.registerComponent(
    'securitySchemes',
    'cinemasBearer',
    {
      type: 'http',
      scheme: 'bearer',
      description: 'Token phát triển của Core cho quản trị rạp',
    },
  );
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
        503: json('Quản trị rạp chưa được bật', errorSchema),
        ...path.responses,
      },
    });
  }

  registry.registerPath({
    method: 'get',
    path: '/api/v1/showtimes/{showtimeId}/seat-layout',
    tags: ['Cinemas'],
    summary: 'Sơ đồ ghế và giá của suất đang mở bán',
    request: { params: cinemaShowtimeLayoutParamsSchema },
    responses: {
      200: json('Sơ đồ ghế theo suất', cinemaShowtimeLayoutResponseSchema),
      400: json('Mã suất chiếu không hợp lệ', errorSchema),
      404: json('Suất không có sơ đồ đủ điều kiện mở bán', errorSchema),
    },
  });
}
