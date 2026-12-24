import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import type { z } from 'zod';
import {
  assistantIntentResponseSchema,
  assistantQuestionSchema,
  errorSchema,
} from '@skycinema/contracts';

function json(description: string, schema: z.ZodType) {
  return { description, content: { 'application/json': { schema } } };
}

export function registerAssistantOpenApi(registry: OpenAPIRegistry) {
  registry.registerPath({
    method: 'post',
    path: '/api/v1/assistant/intents',
    summary:
      'Trợ lý: dùng AI đổi câu hỏi thành điều kiện tra cứu phim, rạp, suất chiếu',
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: assistantQuestionSchema } },
      },
    },
    responses: {
      200: json('Điều kiện tra cứu', assistantIntentResponseSchema),
      400: json('Câu hỏi không hợp lệ', errorSchema),
      429: json('Quá 10 câu hỏi mỗi phút', errorSchema),
      503: json('Dịch vụ AI chưa cấu hình hoặc đang lỗi', errorSchema),
    },
  });
}
