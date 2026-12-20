import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { UserRole } from '@skycinema/contracts';
import { verifyAccessToken } from './jwt';
import './types';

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
 * Verifies the JWT and, when a live auth resolver is attached (always in
 * dev/prod and auth-repo tests), performs an immediate 0-second lookup of
 * `users.status`, `users.role`, and `user_cinema_assignments.cinema_id`.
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

  if (!req.liveAuthResolver) {
    req.auth = claims;
    return true;
  }

  const live = await req.liveAuthResolver(claims.userId);
  if (!live) {
    sendAuthError(
      req,
      res,
      401,
      'UNAUTHORIZED',
      'Phiên đăng nhập không hợp lệ hoặc đã hết hạn',
    );
    return false;
  }

  if (live.status === 'locked') {
    sendAuthError(
      req,
      res,
      403,
      'ACCOUNT_LOCKED',
      'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
    );
    return false;
  }

  if (live.status === 'pending_verification') {
    sendAuthError(
      req,
      res,
      403,
      'EMAIL_NOT_VERIFIED',
      'Vui lòng xác thực email trước khi sử dụng tài khoản.',
    );
    return false;
  }

  req.auth = {
    userId: live.userId,
    role: live.role,
    cinemaIds: live.cinemaIds,
  };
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
