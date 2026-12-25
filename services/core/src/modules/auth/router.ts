import express, { type Request, type Response } from 'express';
import { rateLimit, type Store } from 'express-rate-limit';
import { z } from 'zod';
import {
  adminCreateUserRequestSchema,
  adminUpdateUserRequestSchema,
  adminUpdateUserStatusRequestSchema,
  adminUsersQuerySchema,
  changePasswordRequestSchema,
  forgotPasswordRequestSchema,
  loginRequestSchema,
  oauthProviderParamSchema,
  registerRequestSchema,
  resendVerificationRequestSchema,
  resetPasswordRequestSchema,
  sanitizeReturnTo,
  updateProfileRequestSchema,
  uuidParamSchema,
  verifyEmailRequestSchema,
} from '@skycinema/contracts';
import { env } from '../../config';
import { createAdminUsersService } from './admin-users.service';
import type { AuthEmailDispatcher } from './email-dispatcher';
import {
  createGoogleOAuthProvider,
  createOAuthStateValue,
  createPkcePair,
  signOAuthStateCookie,
  verifyOAuthStateCookie,
  type GoogleOAuthProvider,
} from './google-oauth';
import {
  createRequireCurrentAccess,
  requireAllowedOrigin,
  requireAuth,
  requireRole,
} from './middleware';
import { clearBookingSessionCookies } from '../bookings/guest-session';
import type { AuthRepository } from './repository';
import { AuthHttpError, createAuthService } from './service';

export const REFRESH_COOKIE_NAME = 'sky_refresh_token';
export const OAUTH_STATE_COOKIE_NAME = 'sky_oauth_state';
const OAUTH_STATE_TTL_SECONDS = 600;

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

function createAuthRateLimiter(limit: number, store?: Store) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.AUTH_RATE_LIMIT_MAX ?? limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    passOnStoreError: true,
    skip: () => env.NODE_ENV === 'test',
    ...(store ? { store } : {}),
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

function getCookieValue(req: Request, name: string): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const raw = cookies?.[name];
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

function getCookieToken(req: Request): string | undefined {
  return getCookieValue(req, REFRESH_COOKIE_NAME);
}

function setOAuthStateCookie(res: Response, signedValue: string): void {
  res.cookie(OAUTH_STATE_COOKIE_NAME, signedValue, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    // Must be Lax so Google's cross-site top-level GET callback includes the state cookie.
    sameSite: 'lax',
    path: '/api/v1/auth/google',
    maxAge: OAUTH_STATE_TTL_SECONDS * 1000,
  });
}

function clearOAuthStateCookie(res: Response): void {
  res.clearCookie(OAUTH_STATE_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/v1/auth/google',
  });
}

function buildFrontendRedirect(
  path: string,
  params?: Record<string, string>,
): string {
  const base = env.APP_BASE_URL.replace(/\/$/, '');
  const url = new URL(`${base}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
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

export interface AuthRouterOptions {
  createRateLimitStore?: (prefix: string) => Store;
}

export function createAuthRouter(
  repo: AuthRepository,
  emailDispatcher: AuthEmailDispatcher,
  googleOAuth: GoogleOAuthProvider = createGoogleOAuthProvider(),
  options?: AuthRouterOptions,
): express.Router {
  const router = express.Router();
  const service = createAuthService(repo, emailDispatcher);
  const registerLimiter = createAuthRateLimiter(
    5,
    options?.createRateLimitStore?.('rl:auth:register:'),
  );
  const verificationLimiter = createAuthRateLimiter(
    5,
    options?.createRateLimitStore?.('rl:auth:verify:'),
  );
  const forgotPasswordLimiter = createAuthRateLimiter(
    5,
    options?.createRateLimitStore?.('rl:auth:forgot:'),
  );
  const loginLimiter = createAuthRateLimiter(
    10,
    options?.createRateLimitStore?.('rl:auth:login:'),
  );

  router.get('/providers', (_req, res) => {
    res.status(200).json({ data: { google: googleOAuth.isConfigured() } });
  });

  router.get('/google', (req, res) => {
    if (!googleOAuth.isConfigured()) {
      res.status(503).json({
        error: {
          code: 'OAUTH_NOT_CONFIGURED',
          message: 'Đăng nhập Google chưa được cấu hình trên máy chủ',
        },
        requestId: String(req.id),
      });
      return;
    }

    const rawReturnTo =
      typeof req.query.returnTo === 'string' ? req.query.returnTo : '/';
    const state = createOAuthStateValue();
    const { codeVerifier, codeChallenge } = createPkcePair();
    setOAuthStateCookie(
      res,
      signOAuthStateCookie({
        state,
        codeVerifier,
        returnTo: sanitizeReturnTo(rawReturnTo),
        mode: 'login',
        exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SECONDS,
      }),
    );

    res.redirect(
      302,
      googleOAuth.buildAuthorizationUrl({ state, codeChallenge }),
    );
  });

  router.post('/google/link-url', requireAuth, (req, res) => {
    if (!googleOAuth.isConfigured()) {
      throw new AuthHttpError(
        503,
        'OAUTH_NOT_CONFIGURED',
        'Đăng nhập Google chưa được cấu hình trên máy chủ',
      );
    }

    const state = createOAuthStateValue();
    const { codeVerifier, codeChallenge } = createPkcePair();
    setOAuthStateCookie(
      res,
      signOAuthStateCookie({
        state,
        codeVerifier,
        returnTo: '/profile',
        mode: 'link',
        userId: req.auth!.userId,
        exp: Math.floor(Date.now() / 1000) + OAUTH_STATE_TTL_SECONDS,
      }),
    );

    res.status(200).json({
      data: {
        url: googleOAuth.buildAuthorizationUrl({ state, codeChallenge }),
      },
    });
  });

  router.get('/google/callback', async (req, res) => {
    const cookieValue = getCookieValue(req, OAUTH_STATE_COOKIE_NAME);
    const queryState =
      typeof req.query.state === 'string' ? req.query.state : undefined;
    const oauthState = verifyOAuthStateCookie(cookieValue, queryState);
    clearOAuthStateCookie(res);

    if (!oauthState) {
      res.redirect(
        302,
        buildFrontendRedirect('/login', { oauthError: 'invalid_state' }),
      );
      return;
    }

    const errorPath = oauthState.mode === 'link' ? '/profile' : '/login';
    if (!googleOAuth.isConfigured()) {
      res.redirect(
        302,
        buildFrontendRedirect(errorPath, {
          oauthError: 'oauth_not_configured',
        }),
      );
      return;
    }

    if (typeof req.query.error === 'string') {
      res.redirect(
        302,
        buildFrontendRedirect(errorPath, { oauthError: 'cancelled' }),
      );
      return;
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    if (!code) {
      res.redirect(
        302,
        buildFrontendRedirect(errorPath, { oauthError: 'missing_code' }),
      );
      return;
    }

    try {
      const identity = await googleOAuth.exchangeCodeForIdentity({
        code,
        codeVerifier: oauthState.codeVerifier,
      });

      if (oauthState.mode === 'link') {
        await service.linkGoogleAccount(oauthState.userId!, identity);
        res.redirect(
          302,
          buildFrontendRedirect('/profile', { oauth: 'linked' }),
        );
        return;
      }

      const session = await service.handleGoogleLogin(
        identity,
        getSessionMeta(req),
      );
      setRefreshCookie(res, session.refreshToken, session.refreshTtlSeconds);
      res.redirect(
        302,
        buildFrontendRedirect(sanitizeReturnTo(oauthState.returnTo)),
      );
    } catch (error) {
      if (error instanceof AuthHttpError) {
        const mapped = error.code.toLowerCase();
        res.redirect(
          302,
          buildFrontendRedirect(errorPath, { oauthError: mapped }),
        );
        return;
      }
      res.redirect(
        302,
        buildFrontendRedirect(errorPath, { oauthError: 'google_failed' }),
      );
    }
  });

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
    clearBookingSessionCookies(res);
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
    clearBookingSessionCookies(res);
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
  googleOAuth: GoogleOAuthProvider = createGoogleOAuthProvider(),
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
    clearBookingSessionCookies(res);
    res.status(200).json({ data: result });
  });

  router.get('/me/oauth-accounts', async (req, res) => {
    const result = await service.getOAuthAccounts(req.auth!.userId);
    res.status(200).json({
      data: {
        ...result,
        googleEnabled: googleOAuth.isConfigured(),
      },
    });
  });

  router.delete('/me/oauth-accounts/:provider', async (req, res) => {
    const params = parseSchema(oauthProviderParamSchema, req.params);
    const result = await service.unlinkOAuthAccount(
      req.auth!.userId,
      params.provider,
    );
    res.status(200).json({ data: result });
  });

  router.use(authErrorHandler);
  return router;
}

export function createAdminUsersRouter(repo: AuthRepository): express.Router {
  const router = express.Router();
  const service = createAdminUsersService(repo);

  router.use(
    requireAuth,
    requireRole('admin', 'manager'),
    createRequireCurrentAccess(repo),
  );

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
