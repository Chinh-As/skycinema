import { Router } from 'express';
import {
  authEmailHeadersSchema,
  authEmailRequestSchema,
} from '@skycinema/contracts';
import { matchesApiKey } from '../demo-email/security';
import { AuthEmailError, type AuthEmailService } from './service';

export function createAuthEmailRouter(options: {
  serviceToken: string;
  service: AuthEmailService | null;
}) {
  const router = Router();

  router.use((req, res, next) => {
    if (!options.serviceToken || !options.service) {
      res.status(503).json({
        error: {
          code: 'EMAIL_SERVICE_UNAVAILABLE',
          message: 'Dịch vụ gửi email xác thực chưa được cấu hình',
        },
        requestId: String(req.id),
      });
      return;
    }

    if (!matchesApiKey(req.get('X-Service-Token'), options.serviceToken)) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Thiếu hoặc sai token dịch vụ nội bộ',
        },
        requestId: String(req.id),
      });
      return;
    }

    next();
  });

  router.post('/', async (req, res) => {
    const body = authEmailRequestSchema.safeParse(req.body);
    const headers = authEmailHeadersSchema.safeParse(req.headers);
    if (!body.success || !headers.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu yêu cầu gửi email xác thực không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }

    try {
      const result = await options.service!.send(
        body.data,
        headers.data['idempotency-key'],
      );
      if (result.failed) {
        res.status(502).json({
          ...result.response,
          error: {
            code: 'EMAIL_SEND_FAILED',
            message: result.deliveryUncertain
              ? 'Chưa xác nhận được kết quả gửi email xác thực'
              : 'Gửi email xác thực thất bại',
            details: {
              deliveryUncertain: Boolean(result.deliveryUncertain),
            },
          },
          requestId: String(req.id),
        });
        return;
      }

      res.status(result.fresh ? 201 : 200).json(result.response);
    } catch (error) {
      if (error instanceof AuthEmailError) {
        res.status(error.status).json({
          error: { code: error.code, message: error.message },
          requestId: String(req.id),
        });
        return;
      }
      throw error;
    }
  });

  return router;
}
