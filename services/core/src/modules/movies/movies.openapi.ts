import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import type { z } from 'zod';
import {
  adminGenreListResponseSchema,
  adminGenreResponseSchema,
  adminMovieListQuerySchema,
  adminMovieListResponseSchema,
  adminMovieResponseSchema,
  errorSchema,
  genreInputSchema,
  genreListResponseSchema,
  genreParamsSchema,
  movieInputSchema,
  movieItemsResponseSchema,
  movieListQuerySchema,
  movieListResponseSchema,
  movieParamsSchema,
  movieResponseSchema,
  movieSuggestQuerySchema,
  movieUpdateSchema,
  seatAvailabilityQuerySchema,
  seatAvailabilityResponseSchema,
  showtimeOptionsResponseSchema,
} from '@skycinema/contracts';

type PathConfig = Parameters<OpenAPIRegistry['registerPath']>[0];

function json(description: string, schema: z.ZodType) {
  return { description, content: { 'application/json': { schema } } };
}

const invalid = json('Dữ liệu hoặc tham số không hợp lệ', errorSchema);
const movieNotFound = json('Không tìm thấy phim', errorSchema);
const genreNotFound = json('Không tìm thấy thể loại', errorSchema);
const noContent = { description: 'Đã xóa' };

export function registerMoviesOpenApi(registry: OpenAPIRegistry) {
  const publicPaths: PathConfig[] = [
    {
      method: 'get',
      path: '/api/v1/movies',
      summary:
        'Danh sách phim đang/sắp chiếu: tìm không dấu, lọc, sắp xếp, phân trang',
      request: { query: movieListQuerySchema },
      responses: {
        200: json('Trang phim', movieListResponseSchema),
        400: invalid,
      },
    },
    {
      method: 'get',
      path: '/api/v1/movies/featured',
      summary: 'Phim nổi bật cho trang chủ',
      responses: { 200: json('Phim nổi bật', movieItemsResponseSchema) },
    },
    {
      method: 'get',
      path: '/api/v1/movies/suggestions',
      summary: 'Gợi ý autocomplete (tối đa 6 phim)',
      request: { query: movieSuggestQuerySchema },
      responses: { 200: json('Gợi ý', movieItemsResponseSchema), 400: invalid },
    },
    {
      method: 'get',
      path: '/api/v1/movies/showtime-options',
      summary: 'Ngày, rạp và phim đang có suất, dùng cho bộ lọc',
      responses: {
        200: json('Lựa chọn của bộ lọc', showtimeOptionsResponseSchema),
      },
    },
    {
      method: 'get',
      path: '/api/v1/movies/seat-availability',
      summary: 'Các suất sắp hết chỗ hoặc đã hết chỗ',
      request: { query: seatAvailabilityQuerySchema },
      responses: {
        200: json(
          'Chỉ gồm suất sắp hết hoặc đã hết chỗ',
          seatAvailabilityResponseSchema,
        ),
        400: invalid,
      },
    },
    {
      method: 'get',
      path: '/api/v1/movies/{movieId}',
      summary: 'Chi tiết phim đang hoạt động',
      request: { params: movieParamsSchema },
      responses: {
        200: json('Chi tiết phim', movieResponseSchema),
        400: invalid,
        404: movieNotFound,
      },
    },
    {
      method: 'get',
      path: '/api/v1/movies/{movieId}/related',
      summary: 'Phim cùng thể loại (tối đa 4), phim đang có suất đứng trước',
      request: { params: movieParamsSchema },
      responses: {
        200: json('Phim cùng thể loại', movieItemsResponseSchema),
        400: invalid,
        404: movieNotFound,
      },
    },
    {
      method: 'get',
      path: '/api/v1/genres',
      summary: 'Danh sách thể loại',
      responses: { 200: json('Thể loại', genreListResponseSchema) },
    },
  ];

  const adminMovie = '/api/v1/admin/movies/{movieId}';
  const adminGenre = '/api/v1/admin/genres/{genreId}';
  const adminPaths: PathConfig[] = [
    {
      method: 'get',
      path: '/api/v1/admin/movies',
      summary: 'Quản trị: danh sách phim (mọi trạng thái)',
      request: { query: adminMovieListQuerySchema },
      responses: {
        200: json('Trang phim', adminMovieListResponseSchema),
        400: invalid,
      },
    },
    {
      method: 'post',
      path: '/api/v1/admin/movies',
      summary: 'Quản trị: thêm phim',
      request: {
        body: { required: true, ...json('Phim mới', movieInputSchema) },
      },
      responses: {
        201: json('Phim đã tạo', adminMovieResponseSchema),
        400: invalid,
      },
    },
    {
      method: 'get',
      path: adminMovie,
      summary: 'Quản trị: chi tiết phim',
      request: { params: movieParamsSchema },
      responses: {
        200: json('Phim', adminMovieResponseSchema),
        404: movieNotFound,
      },
    },
    {
      method: 'patch',
      path: adminMovie,
      summary: 'Quản trị: sửa phim (gửi trường cần đổi)',
      request: {
        params: movieParamsSchema,
        body: { required: true, ...json('Trường cần sửa', movieUpdateSchema) },
      },
      responses: {
        200: json('Phim đã sửa', adminMovieResponseSchema),
        400: invalid,
        404: movieNotFound,
        409: json('Ngày khởi chiếu muộn hơn suất đã xếp', errorSchema),
      },
    },
    {
      method: 'delete',
      path: adminMovie,
      summary: 'Quản trị: xóa phim chưa có suất chiếu',
      request: { params: movieParamsSchema },
      responses: {
        204: noContent,
        404: movieNotFound,
        409: json('Phim đã có suất chiếu', errorSchema),
      },
    },
    {
      method: 'get',
      path: '/api/v1/admin/genres',
      summary: 'Quản trị: thể loại kèm số phim',
      responses: { 200: json('Thể loại', adminGenreListResponseSchema) },
    },
    {
      method: 'post',
      path: '/api/v1/admin/genres',
      summary: 'Quản trị: thêm thể loại',
      request: {
        body: { required: true, ...json('Tên thể loại', genreInputSchema) },
      },
      responses: {
        201: json('Thể loại đã tạo', adminGenreResponseSchema),
        400: invalid,
        409: json('Thể loại đã có', errorSchema),
      },
    },
    {
      method: 'patch',
      path: adminGenre,
      summary: 'Quản trị: đổi tên thể loại',
      request: {
        params: genreParamsSchema,
        body: { required: true, ...json('Tên mới', genreInputSchema) },
      },
      responses: {
        200: json('Thể loại đã sửa', adminGenreResponseSchema),
        404: genreNotFound,
        409: json('Thể loại đã có', errorSchema),
      },
    },
    {
      method: 'delete',
      path: adminGenre,
      summary: 'Quản trị: xóa thể loại chưa gắn phim',
      request: { params: genreParamsSchema },
      responses: {
        204: noContent,
        404: genreNotFound,
        409: json('Thể loại đang gắn cho phim', errorSchema),
      },
    },
  ];

  for (const path of publicPaths)
    registry.registerPath({ tags: ['Movies'], ...path });
  for (const path of adminPaths) {
    registry.registerPath({
      tags: ['Movies admin'],
      security: [{ bearerAuth: [] }],
      ...path,
      responses: {
        ...path.responses,
        401: json('Chưa đăng nhập', errorSchema),
        403: json('Không phải admin', errorSchema),
      },
    });
  }
}
