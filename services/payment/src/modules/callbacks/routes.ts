import { Router } from 'express';
import { z } from 'zod';
import { paymentSimulationRequestSchema } from '@skycinema/contracts';
import { matchesServiceSecret } from '../transactions/security';
import { PaymentError } from '../transactions/service';
import type { CompletionService } from './service';
export function createCallbackRouter(options: {
  secret: string;
  simulationEnabled: boolean;
  service: CompletionService;
}) {
  const router = Router();
  router.use((req, res, next) => {
    if (
      options.secret.length < 32 ||
      !matchesServiceSecret(req.get('X-Service-Secret'), options.secret)
    ) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Service token không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    next();
  });
  router.post('/transactions/:id/simulate', async (req, res) => {
    if (!options.simulationEnabled) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Mô phỏng đang tắt' },
        requestId: String(req.id),
      });
      return;
    }
    const id = z.string().uuid().safeParse(req.params.id),
      input = paymentSimulationRequestSchema.safeParse(req.body);
    if (!id.success || !input.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'ID hoặc kết quả giả lập không hợp lệ',
        },
        requestId: String(req.id),
      });
      return;
    }
    try {
      const result = await options.service.record(
        id.data,
        input.data.status,
        String(req.id),
      );
      res.status(result.data.alreadyRecorded ? 200 : 201).json(result);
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
  router.get('/callback-events/:id', async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'ID event không hợp lệ' },
        requestId: String(req.id),
      });
      return;
    }
    const result = await options.service.getEvent(id.data);
    if (!result) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Không tìm thấy event' },
        requestId: String(req.id),
      });
      return;
    }
    res.json(result);
  });
  return router;
}
