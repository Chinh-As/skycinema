import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { movieParamsSchema } from '@skycinema/contracts';
import { z } from 'zod';

const html = (description: string) => ({
  description,
  content: { 'text/html': { schema: z.string() } },
});

export function registerShareOpenApi(registry: OpenAPIRegistry) {
  registry.registerPath({
    method: 'get',
    path: '/share/movies/{movieId}',
    tags: ['Share'],
    summary: 'Trang chia sẻ phim dựng bằng SSR, có thẻ Open Graph',
    request: { params: movieParamsSchema },
    responses: {
      200: html('Trang phim kèm lịch chiếu'),
      404: html('Phim không tồn tại, là bản nháp hoặc đã ngừng'),
      429: html('Mở trang quá nhiều lần'),
      503: html('Chưa đọc được cơ sở dữ liệu'),
    },
  });
}
