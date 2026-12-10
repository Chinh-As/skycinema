import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  loginRequestSchema,
  registerRequestSchema,
} from '@skycinema/contracts';
import { env } from '../../config';
import { requireAuth } from './middleware';
import type { AuthRepository } from './repository';
import { AuthHttpError, createAuthService } from './service';

function parseBody<T extends z.ZodTypeAny>(
  schema: T,
  body: unknown,
): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new AuthHttpError(
      400,
      'VALIDATION_ERROR',
      'Dữ liệu đầu vào không hợp lệ',
      result.error.flatten().fieldErrors,
    );
  }
  return result.data;
}

function createAuthRateLimiter(limit: number) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.NODE_ENV === 'test',
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Quá nhiều yêu cầu xác thực. Vui lòng thử lại sau.',
        },
        requestId: String(req.id),
      });
    },
  });
}

export function createAuthRouter(repo: AuthRepository): express.Router {
  const router = express.Router();
  const service = createAuthService(repo);
  const registerLimiter = createAuthRateLimiter(5);
  const loginLimiter = createAuthRateLimiter(10);

  router.post('/register', registerLimiter, async (req, res) => {
    const input = parseBody(registerRequestSchema, req.body);
    const user = await service.register(input);
    res.status(201).json({ data: user });
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const input = parseBody(loginRequestSchema, req.body);
    const session = await service.login(input);
    res.status(200).json({ data: session });
  });

  router.get('/me', requireAuth, async (req, res) => {
    const user = await service.getCurrentUser(req.auth!.userId);
    res.status(200).json({ data: user });
  });

  const authErrorHandler: express.ErrorRequestHandler = (
    err,
    req,
    res,
    next,
  ) => {
    if (err instanceof AuthHttpError) {
      res.status(err.status).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
        requestId: String(req.id),
      });
      return;
    }
    next(err);
  };

  router.use(authErrorHandler);
  return router;
}
