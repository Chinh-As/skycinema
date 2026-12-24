import bcrypt from 'bcrypt';
import type {
  AdminCreateUserRequest,
  AdminUpdateUserRequest,
  AdminUpdateUserStatusRequest,
  AdminUsersListResponse,
  AdminUsersQuery,
  AuthUser,
  UserRole,
} from '@skycinema/contracts';
import {
  DuplicateEmailError,
  InvalidCinemaAssignmentError,
  toAuthUser,
  type AuthRepository,
} from './repository';
import { AuthHttpError } from './service';
import type { AuthenticatedUser, UserRecord } from './types';

const BCRYPT_SALT_ROUNDS = 10;

function requiresCinemaAssignment(role: UserRole): boolean {
  return role === 'staff' || role === 'manager';
}

function assertManagerCinemaScope(
  actor: AuthenticatedUser,
  cinemaIds: string[],
): void {
  const allowed = new Set(actor.cinemaIds);
  const unauthorized = cinemaIds.some((id) => !allowed.has(id));
  if (unauthorized) {
    throw new AuthHttpError(
      403,
      'FORBIDDEN',
      'Bạn chỉ được phép quản lý nhân viên thuộc cụm rạp mình phụ trách',
    );
  }
}

function assertTargetVisibleToActor(
  actor: AuthenticatedUser,
  target: UserRecord,
): void {
  if (actor.role === 'admin') {
    return;
  }

  if (target.role !== 'staff') {
    throw new AuthHttpError(
      403,
      'FORBIDDEN',
      'Quản lý rạp chỉ được phép quản lý tài khoản nhân viên rạp (staff)',
    );
  }

  const actorCinemas = new Set(actor.cinemaIds);
  const sharesCinema = target.cinemaIds.some((id) => actorCinemas.has(id));
  if (!sharesCinema) {
    throw new AuthHttpError(
      403,
      'FORBIDDEN',
      'Nhân viên này không thuộc cụm rạp bạn quản lý',
    );
  }
}

export function createAdminUsersService(repo: AuthRepository) {
  return {
    async listUsers(
      actor: AuthenticatedUser,
      query: AdminUsersQuery,
    ): Promise<AdminUsersListResponse> {
      if (actor.role === 'manager') {
        if (query.cinemaId && !actor.cinemaIds.includes(query.cinemaId)) {
          throw new AuthHttpError(
            403,
            'FORBIDDEN',
            'Bạn không có quyền xem danh sách nhân sự của cụm rạp này',
          );
        }
        if (query.role && query.role !== 'staff') {
          return {
            data: [],
            meta: { page: query.page, limit: query.limit, total: 0 },
          };
        }
      }

      const { users, total } = await repo.listUsers({
        search: query.search,
        role: query.role,
        status: query.status,
        cinemaId: query.cinemaId,
        allowedRoles: actor.role === 'manager' ? ['staff'] : undefined,
        allowedCinemaIds:
          actor.role === 'manager' ? actor.cinemaIds : undefined,
        page: query.page,
        limit: query.limit,
      });

      return {
        data: users.map(toAuthUser),
        meta: {
          page: query.page,
          limit: query.limit,
          total,
        },
      };
    },

    async createUser(
      actor: AuthenticatedUser,
      input: AdminCreateUserRequest,
    ): Promise<AuthUser> {
      if (actor.role === 'manager') {
        if (input.role !== 'staff') {
          throw new AuthHttpError(
            403,
            'FORBIDDEN',
            'Quản lý rạp chỉ được tạo tài khoản nhân viên rạp (staff)',
          );
        }
        assertManagerCinemaScope(actor, input.cinemaIds);
      }

      const uniqueCinemaIds = requiresCinemaAssignment(input.role)
        ? [...new Set(input.cinemaIds)]
        : [];

      if (
        requiresCinemaAssignment(input.role) &&
        uniqueCinemaIds.length === 0
      ) {
        throw new AuthHttpError(
          400,
          'VALIDATION_ERROR',
          'Nhân viên và quản lý rạp phải được gán ít nhất 1 cụm rạp',
        );
      }

      const normalizedEmail = input.email.trim().toLowerCase();
      const existing = await repo.findByEmail(normalizedEmail);
      if (existing) {
        throw new AuthHttpError(
          409,
          'EMAIL_ALREADY_EXISTS',
          'Email đã được đăng ký',
        );
      }

      const passwordHash = await bcrypt.hash(
        input.password,
        BCRYPT_SALT_ROUNDS,
      );

      try {
        const created = await repo.createAdminUser({
          email: normalizedEmail,
          passwordHash,
          fullName: input.fullName.trim(),
          phone: input.phone ? input.phone.trim() : null,
          role: input.role,
          status: 'active',
          emailVerifiedAt: new Date(),
          cinemaIds: uniqueCinemaIds,
          assignedBy: actor.userId,
        });
        return toAuthUser(created);
      } catch (error) {
        if (error instanceof DuplicateEmailError) {
          throw new AuthHttpError(
            409,
            'EMAIL_ALREADY_EXISTS',
            'Email đã được đăng ký',
          );
        }
        if (error instanceof InvalidCinemaAssignmentError) {
          throw new AuthHttpError(
            400,
            'INVALID_CINEMA_ASSIGNMENT',
            'Một hoặc nhiều cụm rạp không tồn tại',
          );
        }
        throw error;
      }
    },

    async updateUser(
      actor: AuthenticatedUser,
      targetUserId: string,
      input: AdminUpdateUserRequest,
    ): Promise<AuthUser> {
      const target = await repo.findById(targetUserId);
      if (!target) {
        throw new AuthHttpError(
          404,
          'USER_NOT_FOUND',
          'Không tìm thấy người dùng',
        );
      }

      assertTargetVisibleToActor(actor, target);

      if (
        targetUserId === actor.userId &&
        input.role !== undefined &&
        input.role !== target.role
      ) {
        throw new AuthHttpError(
          400,
          'SELF_ACTION_FORBIDDEN',
          'Không thể tự thay đổi vai trò của chính mình',
        );
      }

      if (actor.role === 'manager') {
        if (input.role !== undefined && input.role !== 'staff') {
          throw new AuthHttpError(
            403,
            'FORBIDDEN',
            'Quản lý rạp không được phép thay đổi hoặc nâng cấp vai trò',
          );
        }
        if (input.cinemaIds !== undefined) {
          assertManagerCinemaScope(actor, input.cinemaIds);
        }
      }

      const nextRole = input.role ?? target.role;
      let nextCinemaIds = input.cinemaIds;

      if (!requiresCinemaAssignment(nextRole)) {
        nextCinemaIds = [];
      } else {
        const candidateCinemas = nextCinemaIds ?? target.cinemaIds;
        if (candidateCinemas.length === 0) {
          throw new AuthHttpError(
            400,
            'VALIDATION_ERROR',
            'Nhân viên và quản lý rạp phải được gán ít nhất 1 cụm rạp',
          );
        }
      }

      let updated: UserRecord | null;
      try {
        updated = await repo.updateAdminUser(targetUserId, {
          fullName: input.fullName?.trim(),
          phone:
            input.phone === undefined
              ? undefined
              : input.phone === null
                ? null
                : input.phone.trim(),
          role: input.role,
          cinemaIds: nextCinemaIds,
          assignedBy: actor.userId,
        });
      } catch (error) {
        if (error instanceof InvalidCinemaAssignmentError) {
          throw new AuthHttpError(
            400,
            'INVALID_CINEMA_ASSIGNMENT',
            'Một hoặc nhiều cụm rạp không tồn tại',
          );
        }
        throw error;
      }

      if (!updated) {
        throw new AuthHttpError(
          404,
          'USER_NOT_FOUND',
          'Không tìm thấy người dùng',
        );
      }

      return toAuthUser(updated);
    },

    async updateUserStatus(
      actor: AuthenticatedUser,
      targetUserId: string,
      input: AdminUpdateUserStatusRequest,
    ): Promise<AuthUser> {
      if (targetUserId === actor.userId) {
        throw new AuthHttpError(
          400,
          'SELF_ACTION_FORBIDDEN',
          'Không thể tự khóa hoặc mở khóa tài khoản của chính mình',
        );
      }

      const target = await repo.findById(targetUserId);
      if (!target) {
        throw new AuthHttpError(
          404,
          'USER_NOT_FOUND',
          'Không tìm thấy người dùng',
        );
      }

      assertTargetVisibleToActor(actor, target);

      const updated = await repo.updateUserStatusAndRevokeIfLocked(
        targetUserId,
        {
          status: input.status,
          lockedReason:
            input.status === 'locked'
              ? input.lockedReason?.trim() || null
              : null,
        },
      );

      if (!updated) {
        throw new AuthHttpError(
          404,
          'USER_NOT_FOUND',
          'Không tìm thấy người dùng',
        );
      }

      return toAuthUser(updated);
    },
  };
}
