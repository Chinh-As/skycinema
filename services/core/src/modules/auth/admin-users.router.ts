import express from 'express';
import { z } from 'zod';
import {
  adminUpdateUserStatusRequestSchema,
  adminUserRoleRequestSchema,
  adminUsersQuerySchema,
} from '@skycinema/contracts';
import { requireAuth, requireRole } from './middleware';
import { toAuthUser, type AuthRepository } from './repository';

const userIdParamsSchema = z.object({
  userId: z.string().uuid('Mã người dùng không hợp lệ.'),
});

function isPgForeignKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23503'
  );
}

export function createAdminUsersRouter(repo: AuthRepository): express.Router {
  const router = express.Router();

  router.use(requireAuth, requireRole('admin'));

  router.get('/', async (req, res, next) => {
    try {
      const parsed = adminUsersQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Tham số lọc người dùng không hợp lệ.',
            details: parsed.error.flatten(),
          },
          requestId: String(req.id),
        });
        return;
      }

      const result = await repo.listUsers(parsed.data);
      res.json({
        data: result.users.map(toAuthUser),
        meta: {
          page: parsed.data.page,
          limit: parsed.data.pageSize,
          total: result.total,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:userId/role', async (req, res, next) => {
    try {
      const params = userIdParamsSchema.safeParse(req.params);
      if (!params.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Mã người dùng không hợp lệ.',
          },
          requestId: String(req.id),
        });
        return;
      }

      const body = adminUserRoleRequestSchema.safeParse(req.body);
      if (!body.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Thông tin vai trò hoặc cụm rạp không hợp lệ.',
            details: body.error.flatten(),
          },
          requestId: String(req.id),
        });
        return;
      }

      const updated = await repo.updateUserRoleAndCinemas(
        params.data.userId,
        body.data.role,
        body.data.cinemaIds,
        req.auth?.userId ?? null,
      );
      if (!updated) {
        res.status(404).json({
          error: {
            code: 'USER_NOT_FOUND',
            message: 'Không tìm thấy người dùng.',
          },
          requestId: String(req.id),
        });
        return;
      }
      res.json({ data: { user: toAuthUser(updated) } });
    } catch (err) {
      if (isPgForeignKeyError(err)) {
        res.status(400).json({
          error: {
            code: 'INVALID_CINEMA',
            message: 'Một hoặc nhiều mã rạp được gán không tồn tại.',
          },
          requestId: String(req.id),
        });
        return;
      }
      next(err);
    }
  });

  router.patch('/:userId/status', async (req, res, next) => {
    try {
      const params = userIdParamsSchema.safeParse(req.params);
      if (!params.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Mã người dùng không hợp lệ.',
          },
          requestId: String(req.id),
        });
        return;
      }

      const body = adminUpdateUserStatusRequestSchema.safeParse(req.body);
      if (!body.success) {
        res.status(400).json({
          error: {
            code: 'VALIDATION_ERROR',
            message: 'Trạng thái tài khoản không hợp lệ.',
            details: body.error.flatten(),
          },
          requestId: String(req.id),
        });
        return;
      }

      const updated = await repo.updateUserStatus(
        params.data.userId,
        body.data.status,
        body.data.reason ?? null,
      );
      if (!updated) {
        res.status(404).json({
          error: {
            code: 'USER_NOT_FOUND',
            message: 'Không tìm thấy người dùng.',
          },
          requestId: String(req.id),
        });
        return;
      }
      res.json({ data: { user: toAuthUser(updated) } });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
