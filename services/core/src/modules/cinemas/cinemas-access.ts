import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';

export function createCinemasDevAccess(token?: string): RequestHandler {
  const expected = token === undefined ? undefined : Buffer.from(token);

  return (req, res, next) => {
    if (!expected) {
      res.status(503).json({
        error: {
          code: 'CINEMAS_ACCESS_UNAVAILABLE',
          message: 'Quản trị rạp chưa được bật',
        },
        requestId: String(req.id),
      });
      return;
    }

    const match = req.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]+)$/i);
    const received = Buffer.from(match?.[1] ?? '');
    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      res.status(401).json({
        error: {
          code: 'UNAUTHENTICATED',
          message: 'Cần xác thực để quản trị rạp',
        },
        requestId: String(req.id),
      });
      return;
    }

    next();
  };
}
