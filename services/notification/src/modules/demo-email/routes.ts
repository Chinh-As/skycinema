import { Router } from 'express';
import { z } from 'zod';
import {
  demoEmailRequestSchema,
  demoEmailHeadersSchema,
} from '@skycinema/contracts';
import { matchesApiKey } from './security';
import { DemoEmailError, type DemoEmailService } from './service';
export function createDemoEmailRouter(options: {
  enabled: boolean;
  apiKey: string;
  service: DemoEmailService;
}) {
  const router = Router();
  router.use((req, res, next) => {
    if (!options.enabled) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Chức năng demo đang tắt' },
        requestId: String(req.id),
      });
      return;
    }
    if (!matchesApiKey(req.get('X-API-Key'), options.apiKey)) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Thiếu hoặc sai API key demo',
        },
        requestId: String(req.id),
      });
      return;
    }
    next();
  });
  router.post('/', async (req, res) => {
    const body = demoEmailRequestSchema.safeParse(req.body),
      headers = demoEmailHeadersSchema.safeParse(req.headers);
    if (!body.success || !headers.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Email, họ tên hoặc Idempotency-Key không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    try {
      const result = await options.service.send(
        body.data,
        headers.data['idempotency-key'],
      );
      if (result.failed) {
        res.status(502).json({
          ...result.response,
          error: {
            code: 'EMAIL_SEND_FAILED',
            message: 'Gửi email mẫu thất bại; xem trạng thái bằng mã yêu cầu',
          },
          requestId: String(req.id),
        });
        return;
      }
      res.status(result.fresh ? 201 : 200).json(result.response);
    } catch (error) {
      if (error instanceof DemoEmailError) {
        res.status(error.status).json({
          error: { code: error.code, message: error.message },
          requestId: String(req.id),
        });
        return;
      }
      throw error;
    }
  });
  router.get('/:id', async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Mã yêu cầu không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    const result = await options.service.get(id.data);
    if (!result) {
      res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Không tìm thấy yêu cầu email mẫu',
        },
        requestId: String(req.id),
      });
      return;
    }
    res.json(result);
  });
  return router;
}
