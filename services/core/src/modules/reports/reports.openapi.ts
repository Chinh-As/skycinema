import { z } from 'zod';
import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import {
  errorSchema,
  reportsExportQuerySchema,
  reportsSummaryQuerySchema,
  reportsSummaryResponseSchema,
} from '@skycinema/contracts';

const errorContent = { 'application/json': { schema: errorSchema } };

export function registerReportsOpenApi(registry: OpenAPIRegistry): void {
  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/reports/summary',
    tags: ['Reports'],
    summary: 'Tổng hợp KPI doanh thu, lấp đầy và combo theo phạm vi rạp',
    security: [{ bearerAuth: [] }],
    description:
      'Doanh thu và số vé bán tính theo ngày xác nhận thanh toán. Tỷ lệ lấp đầy tính theo ngày bắt đầu suất chiếu, dựa trên số chỗ còn hiệu lực của đơn đã xác nhận và sức chứa lúc mở bán. Các ngày tính theo giờ Việt Nam.',
    request: { query: reportsSummaryQuerySchema },
    responses: {
      200: {
        description: 'Báo cáo tổng hợp (VND nguyên)',
        content: {
          'application/json': { schema: reportsSummaryResponseSchema },
        },
      },
      400: { description: 'Tham số không hợp lệ', content: errorContent },
      403: { description: 'Không có quyền truy cập', content: errorContent },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/admin/reports/export.csv',
    tags: ['Reports'],
    summary: 'Xuất báo cáo doanh thu CSV UTF-8 BOM',
    security: [{ bearerAuth: [] }],
    request: { query: reportsExportQuerySchema },
    responses: {
      200: {
        description: 'Tệp CSV UTF-8 BOM',
        content: { 'text/csv': { schema: z.string() } },
      },
      403: { description: 'Không có quyền truy cập', content: errorContent },
    },
  });
}
