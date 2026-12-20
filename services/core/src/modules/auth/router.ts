import express, { type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  adminCreateUserRequestSchema,
  adminUpdateUserRequestSchema,
  adminUpdateUserStatusRequestSchema,
  adminUsersQuerySchema,
  changePasswordRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  updateProfileRequestSchema,
  uuidParamSchema,
  verifyEmailRequestSchema,
} from '@skycinema/contracts';
import { env } from '../../config';
import { createAdminUsersService } from './admin-users.service';
import type { AuthEmailDispatcher } from './email-dispatcher';
import { requireAllowedOrigin, requireAuth, requireRole } from './middleware';
import type { AuthRepository } from './repository';
import { AuthHttpError, createAuthService } from './service';

export const REFRESH_COOKIE_NAME = 'sky_refresh_token';

function parseSchema<T extends z.ZodTypeAny>(
  schema: T,
  payload: unknown,
): z.infer<T> {
  const result = schema.safeParse(payload);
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
    limit: env.AUTH_RATE_LIMIT_MAX ?? limit,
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
  res: Response,
  refreshToken: string,
  ttlSeconds: number,
): void {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/auth',
    maxAge: ttlSeconds * 1000,
  });
}

function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/api/v1/auth',
  });
}

function getSessionMeta(req: Request) {
  const rawAgent = req.get('user-agent');
  return {
    userAgent: rawAgent ? rawAgent.slice(0, 255) : null,
    ipAddress: req.ip ? req.ip.slice(0, 45) : null,
  };
}

function getCookieToken(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[REFRESH_COOKIE_NAME];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

const authErrorHandler: express.ErrorRequestHandler = (err, req, res, next) => {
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

export function createAuthRouter(
  repo: AuthRepository,
  emailDispatcher: AuthEmailDispatcher,
): express.Router {
  const router = express.Router();
  const service = createAuthService(repo, emailDispatcher);
  const registerLimiter = createAuthRateLimiter(5);
  const verificationLimiter = createAuthRateLimiter(5);
  const forgotPasswordLimiter = createAuthRateLimiter(5);
  const loginLimiter = createAuthRateLimiter(10);

  router.post('/register', registerLimiter, async (req, res) => {
    const input = parseSchema(registerRequestSchema, req.body);
    const user = await service.register(input);
    res.status(201).json({ data: user });
  });

  router.post('/verify-email', async (req, res) => {
    const input = parseSchema(verifyEmailRequestSchema, req.body);
    const result = await service.verifyEmail(input.token);
    res.status(200).json({ data: result });
  });

  router.post('/resend-verification', verificationLimiter, async (req, res) => {
    const input = parseSchema(resendVerificationRequestSchema, req.body);
    const result = await service.resendVerification(input.email);
    res.status(200).json({ data: result });
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const input = parseSchema(loginRequestSchema, req.body);
    const session = await service.login(input, getSessionMeta(req));
    setRefreshCookie(res, session.refreshToken, session.refreshTtlSeconds);
    res.status(200).json({
      data: {
        accessToken: session.accessToken,
        expiresInSeconds: session.expiresInSeconds,
        user: session.user,
      },
    });
  });

  router.post('/refresh', requireAllowedOrigin, async (req, res) => {
    try {
      const session = await service.refresh(
        getCookieToken(req),
        getSessionMeta(req),
      );
      setRefreshCookie(res, session.refreshToken, session.refreshTtlSeconds);
      res.status(200).json({
        data: {
          accessToken: session.accessToken,
          expiresInSeconds: session.expiresInSeconds,
          user: session.user,
        },
      });
    } catch (error) {
      clearRefreshCookie(res);
      throw error;
    }
  });

  router.post('/logout', requireAllowedOrigin, async (req, res) => {
    await service.logout(getCookieToken(req));
    clearRefreshCookie(res);
    res.status(200).json({ data: { message: 'Đăng xuất thành công' } });
  });

  router.post('/forgot-password', forgotPasswordLimiter, async (req, res) => {
    const input = parseSchema(forgotPasswordRequestSchema, req.body);
    const result = await service.forgotPassword(input.email);
    res.status(200).json({ data: result });
  });

  router.post('/reset-password', async (req, res) => {
    const input = parseSchema(resetPasswordRequestSchema, req.body);
    const result = await service.resetPassword(input.token, input.newPassword);
    clearRefreshCookie(res);
    res.status(200).json({ data: result });
  });

  router.get('/me', requireAuth, async (req, res) => {
    const user = await service.getCurrentUser(req.auth!.userId);
    res.status(200).json({ data: user });
  });

  router.use(authErrorHandler);
  return router;
}

export function createUsersRouter(
  repo: AuthRepository,
  emailDispatcher: AuthEmailDispatcher,
): express.Router {
  const router = express.Router();
  const service = createAuthService(repo, emailDispatcher);

  router.use(requireAuth);

  router.get('/me', async (req, res) => {
    const user = await service.getCurrentUser(req.auth!.userId);
    res.status(200).json({ data: user });
  });

  router.patch('/me', async (req, res) => {
    const input = parseSchema(updateProfileRequestSchema, req.body);
    const user = await service.updateProfile(req.auth!.userId, input);
    res.status(200).json({ data: user });
  });

  router.post('/me/change-password', async (req, res) => {
    const input = parseSchema(changePasswordRequestSchema, req.body);
    const result = await service.changePassword(req.auth!.userId, input);
    clearRefreshCookie(res);
    res.status(200).json({ data: result });
  });

  router.use(authErrorHandler);
  return router;
}

export function createAdminUsersRouter(repo: AuthRepository): express.Router {
  const router = express.Router();
  const service = createAdminUsersService(repo);

  router.use(requireAuth, requireRole('admin', 'manager'));

  router.get('/', async (req, res) => {
    const query = parseSchema(adminUsersQuerySchema, req.query);
    const result = await service.listUsers(req.auth!, query);
    res.status(200).json(result);
  });

  router.post('/', async (req, res) => {
    const input = parseSchema(adminCreateUserRequestSchema, req.body);
    const user = await service.createUser(req.auth!, input);
    res.status(201).json({ data: user });
  });

  router.patch('/:id', async (req, res) => {
    const params = parseSchema(uuidParamSchema, req.params);
    const input = parseSchema(adminUpdateUserRequestSchema, req.body);
    const user = await service.updateUser(req.auth!, params.id, input);
    res.status(200).json({ data: user });
  });

  router.patch('/:id/status', async (req, res) => {
    const params = parseSchema(uuidParamSchema, req.params);
    const input = parseSchema(adminUpdateUserStatusRequestSchema, req.body);
    const user = await service.updateUserStatus(req.auth!, params.id, input);
    res.status(200).json({ data: user });
  });

  router.use(authErrorHandler);
  return router;
}
