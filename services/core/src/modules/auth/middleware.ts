import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { UserRole } from '@skycinema/contracts';
import { env } from '../../config';
import { verifyAccessToken } from './jwt';
import type { AuthenticatedUser, UserRecord } from './types';

export function hasStaffCinemaScope(
  auth: AuthenticatedUser | null | undefined,
  serverCinemaId: string,
): boolean {
  return Boolean(
    auth &&
    (auth.role === 'admin' ||
      ((auth.role === 'staff' || auth.role === 'manager') &&
        auth.cinemaIds.includes(serverCinemaId))),
  );
}

function sendAuthError(
  req: Request,
  res: Response,
  status: number,
  code: string,
  message: string,
): void {
  res.status(status).json({
    error: { code, message },
    requestId: String(req.id),
  });
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) {
    return null;
  }
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match?.[1] ? match[1].trim() : null;
}

/**
 * Verifies the access token and attaches its claims to the request.
 */
async function resolveLiveAuth(
  req: Request,
  res: Response,
  token: string,
): Promise<boolean> {
  let claims;
  try {
    claims = await verifyAccessToken(token);
  } catch {
    sendAuthError(
      req,
      res,
      401,
      'UNAUTHORIZED',
      'Phiên đăng nhập không hợp lệ hoặc đã hết hạn',
    );
    return false;
  }

  req.auth = claims;
  return true;
}

/**
 * Requires a valid JWT access token in the Authorization Bearer header.
 */
export const requireAuth: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    sendAuthError(req, res, 401, 'UNAUTHORIZED', 'Vui lòng đăng nhập');
    return;
  }

  try {
    if (await resolveLiveAuth(req, res, token)) {
      next();
    }
  } catch (err) {
    next(err);
  }
};

/**
 * Allows Guest requests (no Authorization header) while verifying token if provided.
 */
export const optionalAuth: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  if (!req.headers.authorization) {
    req.auth = undefined;
    next();
    return;
  }

  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    sendAuthError(
      req,
      res,
      401,
      'UNAUTHORIZED',
      'Header Authorization không hợp lệ',
    );
    return;
  }

  try {
    if (await resolveLiveAuth(req, res, token)) {
      next();
    }
  } catch (err) {
    next(err);
  }
};

/**
 * Restricts route access to users holding one of the allowed roles.
 */
export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      sendAuthError(req, res, 401, 'UNAUTHORIZED', 'Vui lòng đăng nhập');
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      sendAuthError(
        req,
        res,
        403,
        'FORBIDDEN',
        'Bạn không có quyền thực hiện thao tác này',
      );
      return;
    }

    next();
  };
}

/**
 * Enforces live account status, role and cinema scope against the repository.
 */
export function createRequireCurrentAccess(users: {
  findById(id: string): Promise<UserRecord | null>;
}): RequestHandler {
  return async (req, res, next) => {
    try {
      const claims = req.auth;
      const user = claims ? await users.findById(claims.userId) : null;
      if (
        !claims ||
        !user ||
        user.status !== 'active' ||
        user.role !== claims.role
      ) {
        sendAuthError(
          req,
          res,
          403,
          'FORBIDDEN',
          'Quyền truy cập đã thay đổi. Vui lòng đăng nhập lại.',
        );
        return;
      }
      req.auth = {
        ...claims,
        cinemaIds: claims.cinemaIds.filter((id) => user.cinemaIds.includes(id)),
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Enforces live account status, role and cinema scope when an access token
 * was authenticated, while letting anonymous guest requests pass through.
 */
export function createOptionalCurrentAccess(users: {
  findById(id: string): Promise<UserRecord | null>;
}): RequestHandler {
  const requireCurrentAccess = createRequireCurrentAccess(users);
  return (req, res, next) => {
    if (!req.auth) {
      next();
      return;
    }
    return requireCurrentAccess(req, res, next);
  };
}

/**
 * Enforces cinema-level access for staff/manager while allowing admin across all cinemas.
 */
export function requireCinemaScope(
  getCinemaId: (req: Request) => string | undefined,
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      sendAuthError(req, res, 401, 'UNAUTHORIZED', 'Vui lòng đăng nhập');
      return;
    }

    if (req.auth.role === 'admin') {
      next();
      return;
    }

    const cinemaId = getCinemaId(req);
    if (!cinemaId || !req.auth.cinemaIds.includes(cinemaId)) {
      sendAuthError(
        req,
        res,
        403,
        'FORBIDDEN',
        'Bạn không có quyền thao tác trên cụm rạp này',
      );
      return;
    }

    next();
  };
}

function extractOrigin(headerValue: string): string | null {
  try {
    const origin = new URL(headerValue.trim()).origin;
    return origin === 'null' ? null : origin;
  } catch {
    return null;
  }
}

function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const candidates = [...env.CORS_ORIGIN.split(','), env.APP_BASE_URL];
  for (const candidate of candidates) {
    const trimmed = candidate.trim();
    if (!trimmed) {
      continue;
    }
    const origin = extractOrigin(trimmed);
    if (origin) {
      allowed.add(origin);
    }
  }
  return allowed;
}

/**
 * Defense-in-depth CSRF protection for cookie-authenticated endpoints (/refresh, /logout).
 * Rejects browser requests whose Origin (or Referer fallback) is not in the configured allowlist.
 */
export const requireAllowedOrigin: RequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const allowedOrigins = getAllowedOrigins();
  const originHeader = req.get('origin');
  if (originHeader !== undefined) {
    const parsedOrigin = extractOrigin(originHeader);
    if (!parsedOrigin || !allowedOrigins.has(parsedOrigin)) {
      sendAuthError(
        req,
        res,
        403,
        'FORBIDDEN_ORIGIN',
        'Origin không được phép',
      );
      return;
    }
    next();
    return;
  }

  const refererHeader = req.get('referer');
  if (refererHeader !== undefined) {
    const parsedRefererOrigin = extractOrigin(refererHeader);
    if (!parsedRefererOrigin || !allowedOrigins.has(parsedRefererOrigin)) {
      sendAuthError(
        req,
        res,
        403,
        'FORBIDDEN_ORIGIN',
        'Origin không được phép',
      );
      return;
    }
  }

  next();
};
