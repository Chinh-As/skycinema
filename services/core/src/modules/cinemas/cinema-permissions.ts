import type { RequestHandler } from 'express';
import type { Knex } from 'knex';
import { createKnexAuthRepository } from '../auth';

// A JWT can outlive an account lock, a role change or a cinema reassignment.
export function requireCurrentCinemaAccess(db: Knex): RequestHandler {
  const users = createKnexAuthRepository(db);
  return async (req, res, next) => {
    const claims = req.auth;
    const user = claims && (await users.findById(claims.userId));
    if (
      !claims ||
      !user ||
      user.status !== 'active' ||
      user.role !== claims.role
    ) {
      res
        .status(403)
        .json({
          error: {
            code: 'FORBIDDEN',
            message: 'Quyền truy cập đã thay đổi. Vui lòng đăng nhập lại.',
          },
          requestId: String(req.id),
        });
      return;
    }
    claims.cinemaIds = claims.cinemaIds.filter((id) =>
      user.cinemaIds.includes(id),
    );
    next();
  };
}
