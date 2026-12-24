import { Router } from 'express';
import { z } from 'zod';
import {
  paymentRefundHeadersSchema,
  paymentRefundRequestSchema,
  paymentTransactionRequestSchema,
} from '@skycinema/contracts';
import { matchesServiceSecret } from './security';
import { PaymentError, type PaymentService } from './service';
export function createPaymentRouter(options: {
  secret: string;
  service: PaymentService;
}) {
  const router = Router();
  router.use((req, res, next) => {
    if (options.secret.length < 32) {
      res.status(503).json({
        error: {
          code: 'PAYMENT_NOT_CONFIGURED',
          message: 'Payment chưa cấu hình xác thực nội bộ',
        },
        requestId: String(req.id),
      });
      return;
    }
    if (!matchesServiceSecret(req.get('X-Service-Secret'), options.secret)) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Thiếu hoặc sai service token',
        },
        requestId: String(req.id),
      });
      return;
    }
    next();
  });
  router.post('/', async (req, res) => {
    const parsed = paymentTransactionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu tạo giao dịch không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    try {
      const result = await options.service.create(parsed.data);
      res.status(result.fresh ? 201 : 200).json(result.response);
    } catch (error) {
      if (error instanceof PaymentError) {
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
          message: 'Mã giao dịch không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    const result = await options.service.get(id.data);
    if (!result) {
      res.status(404).json({
        error: {
          code: 'PAYMENT_NOT_FOUND',
          message: 'Không tìm thấy giao dịch',
        },
        requestId: String(req.id),
      });
      return;
    }
    res.json(result);
  });
  router.post('/:id/refund', async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Mã giao dịch không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    const headers = paymentRefundHeadersSchema.safeParse({
      'idempotency-key': req.get('Idempotency-Key') ?? '',
    });
    if (!headers.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Header Idempotency-Key không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    const parsed = paymentRefundRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu hoàn tiền không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    try {
      const result = await options.service.refund({
        paymentId: id.data,
        callerService: req.get('X-Caller-Service')?.trim() || 'core',
        idempotencyKey: headers.data['idempotency-key'],
        input: parsed.data,
        requestId: String(req.id),
      });
      res.status(result.fresh ? 201 : 200).json(result.response);
    } catch (error) {
      if (error instanceof PaymentError) {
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
