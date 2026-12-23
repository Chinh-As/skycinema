import type { Knex } from 'knex';
import type { AuthUser, UserRole, UserStatus } from '@skycinema/contracts';
import type {
  ActionTokenPurpose,
  ActionTokenRecord,
  OAuthAccountRecord,
  RefreshTokenRecord,
  UserRecord,
} from './types';

export type CreateUserInput = {
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
  phone?: string | null;
  emailVerifiedAt?: Date | null;
};

export type CreateRefreshTokenInput = {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent: string | null;
  ipAddress: string | null;
};

export type CreateActionTokenInput = {
  userId: string;
  purpose: ActionTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
};

export type AdminListUsersFilter = {
  search?: string;
  role?: UserRole;
  status?: UserStatus;
  cinemaId?: string;
  allowedRoles?: UserRole[];
  allowedCinemaIds?: string[];
  page: number;
  limit: number;
};

export type AdminCreateUserInput = CreateUserInput & {
  cinemaIds: string[];
  assignedBy: string | null;
};

export type AdminUpdateUserInput = {
  fullName?: string;
  phone?: string | null;
  role?: UserRole;
  cinemaIds?: string[];
  assignedBy: string | null;
};

export interface AuthRepository {
  findByEmail(normalizedEmail: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  createUser(input: CreateUserInput): Promise<UserRecord>;
  deleteUnverifiedUser(userId: string): Promise<void>;
  updateLastLoginAt(userId: string): Promise<void>;

  createRefreshToken(
    input: CreateRefreshTokenInput,
  ): Promise<RefreshTokenRecord>;
  findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  rotateRefreshToken(params: {
    oldTokenId: string;
    newToken: CreateRefreshTokenInput;
  }): Promise<
    { rotated: true; newRecord: RefreshTokenRecord } | { rotated: false }
  >;
  revokeRefreshTokenById(id: string, reason: string): Promise<void>;
  revokeRefreshTokenFamily(familyId: string, reason: string): Promise<void>;
  revokeAllUserRefreshTokens(userId: string, reason: string): Promise<void>;

  createActionToken(input: CreateActionTokenInput): Promise<ActionTokenRecord>;
  findActionTokenByHash(
    tokenHash: string,
    purpose: ActionTokenPurpose,
  ): Promise<ActionTokenRecord | null>;
  revokeActiveActionTokens(
    userId: string,
    purpose: ActionTokenPurpose,
  ): Promise<void>;
  consumeEmailVerificationToken(
    tokenId: string,
    userId: string,
  ): Promise<boolean>;
  consumePasswordResetToken(
    tokenId: string,
    userId: string,
    newPasswordHash: string,
  ): Promise<boolean>;

  updateUserProfile(
    userId: string,
    input: { fullName: string; phone?: string | null },
  ): Promise<UserRecord | null>;
  updateUserPasswordAndRevokeSessions(
    userId: string,
    newPasswordHash: string,
    revokeReason: string,
  ): Promise<void>;

  listUsers(
    filter: AdminListUsersFilter,
  ): Promise<{ users: UserRecord[]; total: number }>;
  createAdminUser(input: AdminCreateUserInput): Promise<UserRecord>;
  updateAdminUser(
    userId: string,
    input: AdminUpdateUserInput,
  ): Promise<UserRecord | null>;
  updateUserStatusAndRevokeIfLocked(
    userId: string,
    input: { status: 'active' | 'locked'; lockedReason: string | null },
  ): Promise<UserRecord | null>;

  findOAuthAccount(
    provider: 'google',
    providerUserId: string,
  ): Promise<OAuthAccountRecord | null>;
  findOAuthAccountsByUserId(userId: string): Promise<OAuthAccountRecord[]>;
  linkOAuthAccount(input: {
    userId: string;
    provider: 'google';
    providerUserId: string;
    providerEmail: string;
  }): Promise<OAuthAccountRecord>;
  unlinkOAuthAccount(userId: string, provider: 'google'): Promise<boolean>;
  createOAuthUserAndLink(input: {
    email: string;
    fullName: string;
    provider: 'google';
    providerUserId: string;
    providerEmail: string;
  }): Promise<UserRecord>;
}

export class DuplicateEmailError extends Error {
  constructor() {
    super('Email đã được đăng ký');
    this.name = 'DuplicateEmailError';
  }
}

export class InvalidCinemaAssignmentError extends Error {
  constructor() {
    super('Một hoặc nhiều cụm rạp không tồn tại');
    this.name = 'InvalidCinemaAssignmentError';
  }
}

export class OAuthAccountConflictError extends Error {
  constructor(message = 'Tài khoản Google đã được liên kết') {
    super(message);
    this.name = 'OAuthAccountConflictError';
  }
}

type DbUserRow = {
  id: string;
  email: string;
  password_hash: string | null;
  full_name: string;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  email_verified_at: Date | string | null;
  locked_at: Date | string | null;
  locked_reason: string | null;
  last_login_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type DbRefreshTokenRow = {
  id: string;
  user_id: string;
  family_id: string;
  token_hash: string;
  replaced_by_token_id: string | null;
  expires_at: Date | string;
  revoked_at: Date | string | null;
  revoked_reason: string | null;
  user_agent: string | null;
  ip_address: string | null;
  created_at: Date | string;
};

type DbActionTokenRow = {
  id: string;
  user_id: string;
  purpose: ActionTokenPurpose;
  token_hash: string;
  expires_at: Date | string;
  used_at: Date | string | null;
  revoked_at: Date | string | null;
  created_at: Date | string;
};

type DbAssignmentRow = {
  user_id: string;
  cinema_id: string;
  assigned_by?: string | null;
};

type DbOAuthAccountRow = {
  id: string;
  user_id: string;
  provider: 'google';
  provider_user_id: string;
  provider_email: string;
  linked_at: Date | string;
};

function mapOAuthAccountRow(row: DbOAuthAccountRow): OAuthAccountRecord {
  return {
    id: row.id,
    userId: row.user_id,
    provider: row.provider,
    providerUserId: row.provider_user_id,
    providerEmail: row.provider_email,
    linkedAt: toDate(row.linked_at),
  };
}

function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function toNullableDate(value: Date | string | null): Date | null {
  return value === null ? null : toDate(value);
}

function mapRowToRecord(row: DbUserRow, cinemaIds: string[]): UserRecord {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    status: row.status,
    cinemaIds,
    emailVerifiedAt: toNullableDate(row.email_verified_at),
    lockedAt: toNullableDate(row.locked_at),
    lockedReason: row.locked_reason,
    lastLoginAt: toNullableDate(row.last_login_at),
    createdAt: toDate(row.created_at),
    updatedAt: toDate(row.updated_at),
  };
}

function mapRefreshTokenRow(row: DbRefreshTokenRow): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    tokenHash: row.token_hash,
    replacedByTokenId: row.replaced_by_token_id,
    expiresAt: toDate(row.expires_at),
    revokedAt: toNullableDate(row.revoked_at),
    revokedReason: row.revoked_reason,
    userAgent: row.user_agent,
    ipAddress: row.ip_address,
    createdAt: toDate(row.created_at),
  };
}

function mapActionTokenRow(row: DbActionTokenRow): ActionTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    purpose: row.purpose,
    tokenHash: row.token_hash,
    expiresAt: toDate(row.expires_at),
    usedAt: toNullableDate(row.used_at),
    revokedAt: toNullableDate(row.revoked_at),
    createdAt: toDate(row.created_at),
  };
}

export function toAuthUser(record: UserRecord): AuthUser {
  return {
    id: record.id,
    email: record.email,
    fullName: record.fullName,
    phone: record.phone,
    role: record.role,
    status: record.status,
    cinemaIds: record.cinemaIds,
    emailVerifiedAt: record.emailVerifiedAt
      ? record.emailVerifiedAt.toISOString()
      : null,
    createdAt: record.createdAt.toISOString(),
  };
}

function isPgUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23505'
  );
}

function isPgForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23503'
  );
}

function escapeIlike(value: string): string {
  return value
    .replaceAll('\\', '\\\\')
    .replaceAll('%', '\\%')
    .replaceAll('_', '\\_');
}

async function getCinemaIds(knex: Knex, userId: string): Promise<string[]> {
  const rows = await knex<DbAssignmentRow>('user_cinema_assignments')
    .select('cinema_id')
    .where({ user_id: userId });
  return rows.map((row) => row.cinema_id);
}

async function getCinemaIdsMap(
  knex: Knex,
  userIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (userIds.length === 0) {
    return map;
  }
  const rows = await knex<DbAssignmentRow>('user_cinema_assignments')
    .select('user_id', 'cinema_id')
    .whereIn('user_id', userIds);

  for (const row of rows) {
    const existing = map.get(row.user_id);
    if (existing) {
      existing.push(row.cinema_id);
    } else {
      map.set(row.user_id, [row.cinema_id]);
    }
  }
  return map;
}

export function createKnexAuthRepository(knex: Knex): AuthRepository {
  return {
    async findByEmail(normalizedEmail: string): Promise<UserRecord | null> {
      const row = await knex<DbUserRow>('users')
        .whereRaw('LOWER(email) = ?', [normalizedEmail])
        .first();
      if (!row) {
        return null;
      }
      const cinemaIds = await getCinemaIds(knex, row.id);
      return mapRowToRecord(row, cinemaIds);
    },

    async findById(id: string): Promise<UserRecord | null> {
      const row = await knex<DbUserRow>('users').where({ id }).first();
      if (!row) {
        return null;
      }
      const cinemaIds = await getCinemaIds(knex, row.id);
      return mapRowToRecord(row, cinemaIds);
    },

    async createUser(input: CreateUserInput): Promise<UserRecord> {
      try {
        const [inserted] = await knex<DbUserRow>('users')
          .insert({
            email: input.email,
            password_hash: input.passwordHash,
            full_name: input.fullName,
            phone: input.phone ?? null,
            role: input.role,
            status: input.status,
            email_verified_at: input.emailVerifiedAt ?? null,
          })
          .returning('*');
        if (!inserted) throw new Error('User insert returned no row');
        return mapRowToRecord(inserted, []);
      } catch (error) {
        if (isPgUniqueViolation(error)) {
          throw new DuplicateEmailError();
        }
        throw error;
      }
    },

    async updateLastLoginAt(userId: string): Promise<void> {
      const now = new Date();
      await knex('users')
        .where({ id: userId })
        .update({ last_login_at: now, updated_at: now });
    },

    async deleteUnverifiedUser(userId: string): Promise<void> {
      await knex('users')
        .where({ id: userId, status: 'pending_verification' })
        .del();
    },

    async createRefreshToken(
      input: CreateRefreshTokenInput,
    ): Promise<RefreshTokenRecord> {
      const [inserted] = await knex<DbRefreshTokenRow>('refresh_tokens')
        .insert({
          user_id: input.userId,
          family_id: input.familyId,
          token_hash: input.tokenHash,
          expires_at: input.expiresAt,
          user_agent: input.userAgent,
          ip_address: input.ipAddress,
        })
        .returning('*');
      if (!inserted) throw new Error('Refresh token insert returned no row');
      return mapRefreshTokenRow(inserted);
    },

    async findRefreshTokenByHash(
      tokenHash: string,
    ): Promise<RefreshTokenRecord | null> {
      const row = await knex<DbRefreshTokenRow>('refresh_tokens')
        .where({ token_hash: tokenHash })
        .first();
      return row ? mapRefreshTokenRow(row) : null;
    },

    async rotateRefreshToken({ oldTokenId, newToken }) {
      try {
        const newRecord = await knex.transaction(async (trx) => {
          const [inserted] = await trx<DbRefreshTokenRow>('refresh_tokens')
            .insert({
              user_id: newToken.userId,
              family_id: newToken.familyId,
              token_hash: newToken.tokenHash,
              expires_at: newToken.expiresAt,
              user_agent: newToken.userAgent,
              ip_address: newToken.ipAddress,
            })
            .returning('*');
          if (!inserted)
            throw new Error('Refresh token insert returned no row');

          const updatedCount = await trx('refresh_tokens')
            .where({ id: oldTokenId })
            .whereNull('revoked_at')
            .update({
              revoked_at: new Date(),
              revoked_reason: 'rotated',
              replaced_by_token_id: inserted.id,
            });

          if (updatedCount === 0) {
            throw new Error('CONCURRENT_ROTATION');
          }

          return mapRefreshTokenRow(inserted);
        });
        return { rotated: true, newRecord };
      } catch (error) {
        if (error instanceof Error && error.message === 'CONCURRENT_ROTATION') {
          return { rotated: false };
        }
        throw error;
      }
    },

    async revokeRefreshTokenById(id: string, reason: string): Promise<void> {
      await knex('refresh_tokens')
        .where({ id })
        .whereNull('revoked_at')
        .update({ revoked_at: new Date(), revoked_reason: reason });
    },

    async revokeRefreshTokenFamily(
      familyId: string,
      reason: string,
    ): Promise<void> {
      await knex('refresh_tokens')
        .where({ family_id: familyId })
        .whereNull('revoked_at')
        .update({ revoked_at: new Date(), revoked_reason: reason });
    },

    async revokeAllUserRefreshTokens(
      userId: string,
      reason: string,
    ): Promise<void> {
      await knex('refresh_tokens')
        .where({ user_id: userId })
        .whereNull('revoked_at')
        .update({ revoked_at: new Date(), revoked_reason: reason });
    },

    async createActionToken(
      input: CreateActionTokenInput,
    ): Promise<ActionTokenRecord> {
      const [inserted] = await knex<DbActionTokenRow>('user_action_tokens')
        .insert({
          user_id: input.userId,
          purpose: input.purpose,
          token_hash: input.tokenHash,
          expires_at: input.expiresAt,
        })
        .returning('*');
      if (!inserted) throw new Error('Action token insert returned no row');
      return mapActionTokenRow(inserted);
    },

    async findActionTokenByHash(
      tokenHash: string,
      purpose: ActionTokenPurpose,
    ): Promise<ActionTokenRecord | null> {
      const row = await knex<DbActionTokenRow>('user_action_tokens')
        .where({ token_hash: tokenHash, purpose })
        .first();
      return row ? mapActionTokenRow(row) : null;
    },

    async revokeActiveActionTokens(
      userId: string,
      purpose: ActionTokenPurpose,
    ): Promise<void> {
      await knex('user_action_tokens')
        .where({ user_id: userId, purpose })
        .whereNull('used_at')
        .whereNull('revoked_at')
        .update({ revoked_at: new Date() });
    },

    async consumeEmailVerificationToken(
      tokenId: string,
      userId: string,
    ): Promise<boolean> {
      const now = new Date();
      return knex.transaction(async (trx) => {
        const updatedCount = await trx('user_action_tokens')
          .where({
            id: tokenId,
            user_id: userId,
            purpose: 'email_verification',
          })
          .whereNull('used_at')
          .whereNull('revoked_at')
          .andWhere('expires_at', '>', now)
          .update({ used_at: now });

        if (updatedCount === 0) {
          return false;
        }

        await trx('users')
          .where({ id: userId })
          .whereNot('status', 'locked')
          .update({
            status: 'active',
            email_verified_at: now,
            updated_at: now,
          });

        return true;
      });
    },

    async consumePasswordResetToken(
      tokenId: string,
      userId: string,
      newPasswordHash: string,
    ): Promise<boolean> {
      const now = new Date();
      return knex.transaction(async (trx) => {
        const updatedCount = await trx('user_action_tokens')
          .where({
            id: tokenId,
            user_id: userId,
            purpose: 'password_reset',
          })
          .whereNull('used_at')
          .whereNull('revoked_at')
          .andWhere('expires_at', '>', now)
          .update({ used_at: now });

        if (updatedCount === 0) {
          return false;
        }

        await trx('users')
          .where({ id: userId })
          .update({ password_hash: newPasswordHash, updated_at: now });

        await trx('refresh_tokens')
          .where({ user_id: userId })
          .whereNull('revoked_at')
          .update({
            revoked_at: now,
            revoked_reason: 'password_reset',
          });

        return true;
      });
    },

    async updateUserProfile(
      userId: string,
      input: { fullName: string; phone?: string | null },
    ): Promise<UserRecord | null> {
      const now = new Date();
      const updateFields: Record<string, unknown> = {
        full_name: input.fullName,
        updated_at: now,
      };
      if (input.phone !== undefined) {
        updateFields.phone = input.phone;
      }

      const [updated] = await knex<DbUserRow>('users')
        .where({ id: userId })
        .update(updateFields)
        .returning('*');

      if (!updated) {
        return null;
      }
      const cinemaIds = await getCinemaIds(knex, updated.id);
      return mapRowToRecord(updated, cinemaIds);
    },

    async updateUserPasswordAndRevokeSessions(
      userId: string,
      newPasswordHash: string,
      revokeReason: string,
    ): Promise<void> {
      const now = new Date();
      await knex.transaction(async (trx) => {
        await trx('users')
          .where({ id: userId })
          .update({ password_hash: newPasswordHash, updated_at: now });
        await trx('refresh_tokens')
          .where({ user_id: userId })
          .whereNull('revoked_at')
          .update({ revoked_at: now, revoked_reason: revokeReason });
      });
    },

    async listUsers(
      filter: AdminListUsersFilter,
    ): Promise<{ users: UserRecord[]; total: number }> {
      const applyFilter = (qb: Knex.QueryBuilder) => {
        if (filter.search) {
          const pattern = `%${escapeIlike(filter.search)}%`;
          qb.where((sub) => {
            sub
              .whereRaw("email ILIKE ? ESCAPE '\\'", [pattern])
              .orWhereRaw("full_name ILIKE ? ESCAPE '\\'", [pattern]);
          });
        }
        if (filter.role) {
          qb.where('users.role', filter.role);
        }
        if (filter.allowedRoles && filter.allowedRoles.length > 0) {
          qb.whereIn('users.role', filter.allowedRoles);
        }
        if (filter.status) {
          qb.where('users.status', filter.status);
        }
        if (filter.cinemaId) {
          qb.whereExists((sub) => {
            sub
              .select(knex.raw('1'))
              .from('user_cinema_assignments')
              .whereRaw('user_cinema_assignments.user_id = users.id')
              .andWhere('user_cinema_assignments.cinema_id', filter.cinemaId!);
          });
        }
        if (filter.allowedCinemaIds) {
          if (filter.allowedCinemaIds.length === 0) {
            qb.whereRaw('1 = 0');
          } else {
            qb.whereExists((sub) => {
              sub
                .select(knex.raw('1'))
                .from('user_cinema_assignments')
                .whereRaw('user_cinema_assignments.user_id = users.id')
                .andWhere(
                  'user_cinema_assignments.cinema_id',
                  'in',
                  filter.allowedCinemaIds!,
                );
            });
          }
        }
      };

      const countResult = await knex('users')
        .modify(applyFilter)
        .count<{ count: string }>('* as count')
        .first();
      const total = Number(countResult?.count ?? 0);

      const offset = (filter.page - 1) * filter.limit;
      const rows = (await knex<DbUserRow>('users')
        .select('users.*')
        .modify(applyFilter)
        .orderBy('users.created_at', 'desc')
        .limit(filter.limit)
        .offset(offset)) as DbUserRow[];

      const cinemaMap = await getCinemaIdsMap(
        knex,
        rows.map((row) => row.id),
      );
      const users = rows.map((row) =>
        mapRowToRecord(row, cinemaMap.get(row.id) ?? []),
      );

      return { users, total };
    },

    async createAdminUser(input: AdminCreateUserInput): Promise<UserRecord> {
      try {
        return await knex.transaction(async (trx) => {
          const [inserted] = await trx<DbUserRow>('users')
            .insert({
              email: input.email,
              password_hash: input.passwordHash,
              full_name: input.fullName,
              phone: input.phone ?? null,
              role: input.role,
              status: input.status,
              email_verified_at: input.emailVerifiedAt ?? null,
            })
            .returning('*');
          if (!inserted) throw new Error('User insert returned no row');

          const uniqueCinemaIds = [...new Set(input.cinemaIds)];
          if (uniqueCinemaIds.length > 0) {
            await trx('user_cinema_assignments').insert(
              uniqueCinemaIds.map((cinemaId) => ({
                user_id: inserted.id,
                cinema_id: cinemaId,
                assigned_by: input.assignedBy,
              })),
            );
          }

          return mapRowToRecord(inserted, uniqueCinemaIds);
        });
      } catch (error) {
        if (isPgUniqueViolation(error)) {
          throw new DuplicateEmailError();
        }
        if (isPgForeignKeyViolation(error)) {
          throw new InvalidCinemaAssignmentError();
        }
        throw error;
      }
    },

    async updateAdminUser(
      userId: string,
      input: AdminUpdateUserInput,
    ): Promise<UserRecord | null> {
      try {
        return await knex.transaction(async (trx) => {
          const now = new Date();
          const existing = await trx<DbUserRow>('users')
            .where({ id: userId })
            .forUpdate()
            .first();
          if (!existing) {
            return null;
          }

          const existingAssignments = await trx<DbAssignmentRow>(
            'user_cinema_assignments',
          )
            .select('cinema_id')
            .where({ user_id: userId });
          const previousCinemaIds = existingAssignments.map(
            (row) => row.cinema_id,
          );

          const updates: Record<string, unknown> = { updated_at: now };
          if (input.fullName !== undefined) {
            updates.full_name = input.fullName;
          }
          if (input.phone !== undefined) {
            updates.phone = input.phone;
          }
          if (input.role !== undefined) {
            updates.role = input.role;
          }

          const [updated] = await trx<DbUserRow>('users')
            .where({ id: userId })
            .update(updates)
            .returning('*');

          if (!updated) {
            return null;
          }

          let finalCinemaIds = previousCinemaIds;
          if (input.cinemaIds !== undefined) {
            await trx('user_cinema_assignments')
              .where({ user_id: userId })
              .del();
            const uniqueCinemaIds = [...new Set(input.cinemaIds)];
            if (uniqueCinemaIds.length > 0) {
              await trx('user_cinema_assignments').insert(
                uniqueCinemaIds.map((cinemaId) => ({
                  user_id: userId,
                  cinema_id: cinemaId,
                  assigned_by: input.assignedBy,
                })),
              );
            }
            finalCinemaIds = uniqueCinemaIds;
          }

          const roleChanged =
            input.role !== undefined && input.role !== existing.role;
          const sameCinemas = (a: string[], b: string[]) => {
            if (a.length !== b.length) return false;
            const sortedA = [...a].sort();
            const sortedB = [...b].sort();
            return sortedA.every((id, idx) => id === sortedB[idx]);
          };
          const cinemasChanged =
            input.cinemaIds !== undefined &&
            !sameCinemas(previousCinemaIds, finalCinemaIds);

          if (roleChanged || cinemasChanged) {
            await trx('refresh_tokens')
              .where({ user_id: userId })
              .whereNull('revoked_at')
              .update({
                revoked_at: now,
                revoked_reason: 'permissions_changed',
              });
          }

          return mapRowToRecord(updated, finalCinemaIds);
        });
      } catch (error) {
        if (isPgForeignKeyViolation(error)) {
          throw new InvalidCinemaAssignmentError();
        }
        throw error;
      }
    },

    async updateUserStatusAndRevokeIfLocked(
      userId: string,
      input: { status: 'active' | 'locked'; lockedReason: string | null },
    ): Promise<UserRecord | null> {
      return knex.transaction(async (trx) => {
        const now = new Date();
        const isLocked = input.status === 'locked';
        const [updated] = await trx<DbUserRow>('users')
          .where({ id: userId })
          .update({
            status: input.status,
            locked_at: isLocked ? now : null,
            locked_reason: isLocked ? input.lockedReason : null,
            updated_at: now,
          })
          .returning('*');

        if (!updated) {
          return null;
        }

        if (isLocked) {
          await trx('refresh_tokens')
            .where({ user_id: userId })
            .whereNull('revoked_at')
            .update({
              revoked_at: now,
              revoked_reason: 'account_locked',
            });
        }

        const assignments = await trx<DbAssignmentRow>(
          'user_cinema_assignments',
        )
          .select('cinema_id')
          .where({ user_id: userId });

        return mapRowToRecord(
          updated,
          assignments.map((row) => row.cinema_id),
        );
      });
    },

    async findOAuthAccount(
      provider: 'google',
      providerUserId: string,
    ): Promise<OAuthAccountRecord | null> {
      const row = await knex<DbOAuthAccountRow>('user_oauth_accounts')
        .where({ provider, provider_user_id: providerUserId })
        .first();
      return row ? mapOAuthAccountRow(row) : null;
    },

    async findOAuthAccountsByUserId(
      userId: string,
    ): Promise<OAuthAccountRecord[]> {
      const rows = await knex<DbOAuthAccountRow>('user_oauth_accounts')
        .where({ user_id: userId })
        .orderBy('linked_at', 'desc');
      return rows.map(mapOAuthAccountRow);
    },

    async linkOAuthAccount(input): Promise<OAuthAccountRecord> {
      try {
        const [inserted] = await knex<DbOAuthAccountRow>('user_oauth_accounts')
          .insert({
            user_id: input.userId,
            provider: input.provider,
            provider_user_id: input.providerUserId,
            provider_email: input.providerEmail,
          })
          .returning('*');
        if (!inserted) throw new Error('OAuth account insert returned no row');
        return mapOAuthAccountRow(inserted);
      } catch (error) {
        if (isPgUniqueViolation(error)) {
          throw new OAuthAccountConflictError();
        }
        throw error;
      }
    },

    async unlinkOAuthAccount(
      userId: string,
      provider: 'google',
    ): Promise<boolean> {
      const deleted = await knex('user_oauth_accounts')
        .where({ user_id: userId, provider })
        .del();
      return deleted > 0;
    },

    async createOAuthUserAndLink(input): Promise<UserRecord> {
      try {
        return await knex.transaction(async (trx) => {
          const now = new Date();
          const [inserted] = await trx<DbUserRow>('users')
            .insert({
              email: input.email,
              password_hash: null,
              full_name: input.fullName,
              phone: null,
              role: 'customer',
              status: 'active',
              email_verified_at: now,
            })
            .returning('*');
          if (!inserted) throw new Error('User insert returned no row');

          await trx('user_oauth_accounts').insert({
            user_id: inserted.id,
            provider: input.provider,
            provider_user_id: input.providerUserId,
            provider_email: input.providerEmail,
          });

          return mapRowToRecord(inserted, []);
        });
      } catch (error) {
        if (isPgUniqueViolation(error)) {
          throw new DuplicateEmailError();
        }
        throw error;
      }
    },
  };
}
