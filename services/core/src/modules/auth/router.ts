import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  changePasswordRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  updateProfileRequestSchema,
  verifyEmailRequestSchema,
} from '@skycinema/contracts';
import { env } from '../../config';
import { requireAuth } from './middleware';
import type { AuthRepository } from './repository';
import {
  AuthHttpError,
  createAuthService,
  type AuthServiceOptions,
} from './service';

export const REFRESH_COOKIE_NAME = 'sky_refresh';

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

function setRefreshCookie(
  res: express.Response,
  token: string,
  expiresAt: Date,
): void {
  res.cookie(REFRESH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/api/v1/auth',
    expires: expiresAt,
  });
}

function clearRefreshCookie(res: express.Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/api/v1/auth',
  });
}

function extractRequestMeta(req: express.Request) {
  return {
    userAgent: req.get('user-agent') ?? null,
    ipAddress: req.ip ?? null,
  };
}

export function createAuthRouter(
  repo: AuthRepository,
  options?: AuthServiceOptions,
): express.Router {
  const router = express.Router();
  const service = createAuthService(repo, options);
  const registerLimiter = createAuthRateLimiter(env.AUTH_RATE_LIMIT_MAX ?? 5);
  const loginLimiter = createAuthRateLimiter(env.AUTH_RATE_LIMIT_MAX ?? 10);
  const recoveryLimiter = createAuthRateLimiter(env.AUTH_RATE_LIMIT_MAX ?? 5);

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.post('/register', registerLimiter, async (req, res) => {
    const input = parseBody(registerRequestSchema, req.body);
    const user = await service.register(input);
    res.status(201).json({ data: user });
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const input = parseBody(loginRequestSchema, req.body);
    const { refreshToken, refreshExpiresAt, ...session } = await service.login(
      input,
      extractRequestMeta(req),
    );
    setRefreshCookie(res, refreshToken, refreshExpiresAt);
    res.status(200).json({ data: session });
  });

  router.post('/refresh', async (req, res) => {
    const cookieValue = req.cookies?.[REFRESH_COOKIE_NAME] as
      string | undefined;
    try {
      const { refreshToken, refreshExpiresAt, ...session } =
        await service.refresh(cookieValue, extractRequestMeta(req));
      setRefreshCookie(res, refreshToken, refreshExpiresAt);
      res.status(200).json({ data: session });
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  });

  router.post('/logout', async (req, res) => {
    const cookieValue = req.cookies?.[REFRESH_COOKIE_NAME] as
      string | undefined;
    await service.logout(cookieValue);
    clearRefreshCookie(res);
    res.status(200).json({ data: { loggedOut: true } });
  });

  router.post('/logout-all', requireAuth, async (req, res) => {
    const revokedSessions = await service.logoutAll(req.auth!.userId);
    clearRefreshCookie(res);
    res.status(200).json({ data: { revokedSessions } });
  });

  router.post('/verify-email', async (req, res) => {
    const input = parseBody(verifyEmailRequestSchema, req.body);
    await service.verifyEmail(input.token);
    res.status(200).json({ data: { verified: true } });
  });

  router.post('/resend-verification', recoveryLimiter, async (req, res) => {
    const input = parseBody(resendVerificationRequestSchema, req.body);
    await service.resendVerification(input.email);
    res.status(200).json({ data: { accepted: true } });
  });

  router.post('/forgot-password', recoveryLimiter, async (req, res) => {
    const input = parseBody(forgotPasswordRequestSchema, req.body);
    await service.forgotPassword(input.email);
    res.status(200).json({ data: { accepted: true } });
  });

  router.post('/reset-password', async (req, res) => {
    const input = parseBody(resetPasswordRequestSchema, req.body);
    await service.resetPassword(input.token, input.newPassword);
    clearRefreshCookie(res);
    res.status(200).json({ data: { reset: true } });
  });

  router.get('/me', requireAuth, async (req, res) => {
    const user = await service.getCurrentUser(req.auth!.userId);
    res.status(200).json({ data: user });
  });

  router.patch('/profile', requireAuth, async (req, res) => {
    const input = parseBody(updateProfileRequestSchema, req.body);
    const user = await service.updateProfile(req.auth!.userId, input);
    res.status(200).json({ data: { user } });
  });

  router.post('/change-password', requireAuth, async (req, res) => {
    const input = parseBody(changePasswordRequestSchema, req.body);
    const cookieValue = req.cookies?.[REFRESH_COOKIE_NAME] as
      string | undefined;
    await service.changePassword(req.auth!.userId, input, cookieValue);
    res.status(200).json({ data: { changed: true } });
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
