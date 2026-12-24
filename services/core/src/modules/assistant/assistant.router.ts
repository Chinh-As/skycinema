import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import type { Knex } from 'knex';
import { assistantQuestionSchema } from '@skycinema/contracts';
import { AssistantModelError, type AssistantModel } from './assistant.model';
import { interpretQuestion, loadCatalog } from './assistant.service';

const QUESTIONS_PER_MINUTE = 10;

export function createAssistantRouter(db: Knex, model: AssistantModel | null) {
  const router = Router();
  const limiter = rateLimit({
    windowMs: 60_000,
    limit: QUESTIONS_PER_MINUTE,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Bạn hỏi hơi nhanh, thử lại sau một phút',
        },
        requestId: String(req.id),
      });
    },
  });

  router.post('/intents', limiter, async (req, res) => {
    const question = assistantQuestionSchema.safeParse(req.body);
    if (!question.success) {
      res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Câu hỏi không hợp lệ',
          details: {
            issues: question.error.issues.map((issue) => ({
              path: issue.path.join('.'),
              message: issue.message,
            })),
          },
        },
        requestId: String(req.id),
      });
      return;
    }
    try {
      if (!model) throw new AssistantModelError('not_configured');
      const catalog = await loadCatalog(db);
      res.json({
        data: await interpretQuestion(model, catalog, question.data),
      });
    } catch (error) {
      if (!(error instanceof AssistantModelError)) throw error;
      req.log.warn({ reason: error.reason }, 'Assistant model unavailable');
      res.status(503).json({
        error: {
          code: 'ASSISTANT_UNAVAILABLE',
          message: 'Dịch vụ AI đang gián đoạn',
        },
        requestId: String(req.id),
      });
    }
  });

  return router;
}
