import { Router } from 'express';
import {
  enqueueNotificationEmailSchema,
  notificationEmailHeadersSchema,
} from '@skycinema/contracts';
import { matchesApiKey } from '../demo-email/security';
import {
  NotificationEmailError,
  type NotificationEmailService,
} from './service';

export function createNotificationEmailsRouter(options: {
  serviceSecret: string;
  service: NotificationEmailService | null;
}) {
  const router = Router();

  router.use((req, res, next) => {
    if (options.serviceSecret.length < 32 || !options.service) {
      res.status(503).json({
        error: {
          code: 'NOTIFICATION_NOT_CONFIGURED',
          message: 'Dịch vụ thông báo chưa cấu hình khóa xác thực nội bộ.',
        },
        requestId: String(req.id),
      });
      return;
    }
    if (!matchesApiKey(req.get('X-Service-Secret'), options.serviceSecret)) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Thiếu hoặc sai X-Service-Secret.',
        },
        requestId: String(req.id),
      });
      return;
    }
    next();
  });

  router.post('/', async (req, res, next) => {
    const headers = notificationEmailHeadersSchema.safeParse({
      'idempotency-key': req.get('Idempotency-Key') ?? '',
    });
    if (!headers.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Header Idempotency-Key không hợp lệ.',
        },
        requestId: String(req.id),
      });
      return;
    }

    const body = enqueueNotificationEmailSchema.safeParse(req.body);
    if (!body.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu gửi email không hợp lệ.',
          details: body.error.flatten(),
        },
        requestId: String(req.id),
      });
      return;
    }

    try {
      const result = await options.service!.enqueue({
        callerService: req.get('X-Caller-Service')?.trim() || 'core',
        idempotencyKey: headers.data['idempotency-key'],
        request: body.data,
      });
      res.status(result.idempotentReplay ? 200 : 202).json({ data: result });
    } catch (err) {
      if (err instanceof NotificationEmailError) {
        res.status(err.status).json({
          error: { code: err.code, message: err.message },
          requestId: String(req.id),
        });
        return;
      }
      next(err);
    }
  });

  return router;
}
