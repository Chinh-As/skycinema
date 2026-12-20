import type { Knex } from 'knex';
import type {
  AdminUsersQuery,
  AuthUser,
  UserRole,
  UserStatus,
} from '@skycinema/contracts';
import type {
  LiveAuthState,
  NotificationOutboxInsert,
  RefreshTokenRecord,
  UserActionTokenPurpose,
  UserRecord,
} from './types';

export type CreateUserInput = {
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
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
  purpose: UserActionTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
};

export type RotateRefreshTokenResult =
  | { kind: 'rotated'; record: RefreshTokenRecord }
  | { kind: 'reuse_detected'; familyId: string }
  | { kind: 'not_found' }
  | { kind: 'expired' };

export type UpdateProfileInput = {
  fullName?: string;
  phone?: string | null;
};

export interface AuthRepository {
  findByEmail(normalizedEmail: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  getLiveAuthState(userId: string): Promise<LiveAuthState | null>;
  createUser(input: CreateUserInput): Promise<UserRecord>;
  updateLastLoginAt(userId: string): Promise<void>;
  updateProfile(userId: string, input: UpdateProfileInput): Promise<UserRecord>;
  updatePassword(userId: string, passwordHash: string): Promise<void>;
  markEmailVerified(userId: string): Promise<void>;
  createRefreshToken(
    input: CreateRefreshTokenInput,
  ): Promise<RefreshTokenRecord>;
  findRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  rotateRefreshToken(
    currentTokenHash: string,
    nextToken: Omit<CreateRefreshTokenInput, 'userId' | 'familyId'>,
  ): Promise<RotateRefreshTokenResult>;
  revokeRefreshToken(tokenHash: string, reason: string): Promise<boolean>;
  revokeRefreshTokenFamily(familyId: string, reason: string): Promise<number>;
  revokeAllRefreshTokensForUser(
    userId: string,
    reason: string,
    exceptTokenHash?: string,
  ): Promise<number>;
  createActionToken(input: CreateActionTokenInput): Promise<void>;
  consumeActionToken(
    purpose: UserActionTokenPurpose,
    tokenHash: string,
  ): Promise<string | null>;
  enqueueNotification(entry: NotificationOutboxInsert): Promise<void>;
  listUsers(
    query: AdminUsersQuery,
  ): Promise<{ users: UserRecord[]; total: number }>;
  updateUserRoleAndCinemas(
    userId: string,
    role: UserRole,
    cinemaIds: string[],
    assignedBy?: string | null,
  ): Promise<UserRecord | null>;
  updateUserStatus(
    userId: string,
    status: 'active' | 'locked',
    reason?: string | null,
  ): Promise<UserRecord | null>;
}

export class DuplicateEmailError extends Error {
  constructor() {
    super('Email đã được đăng ký');
    this.name = 'DuplicateEmailError';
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

type DbRefreshRow = {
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

function mapRefreshRow(row: DbRefreshRow): RefreshTokenRecord {
  return {
    id: row.id,
    userId: row.user_id,
    familyId: row.family_id,
    tokenHash: row.token_hash.trim(),
    replacedByTokenId: row.replaced_by_token_id,
    expiresAt: toDate(row.expires_at),
    revokedAt: toNullableDate(row.revoked_at),
    revokedReason: row.revoked_reason,
    userAgent: row.user_agent,
    ipAddress: row.ip_address,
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

async function getCinemaIds(knex: Knex, userId: string): Promise<string[]> {
  const rows = await knex<{ user_id: string; cinema_id: string }>(
    'user_cinema_assignments',
  )
    .select('cinema_id')
    .where({ user_id: userId });
  return rows.map((row) => row.cinema_id);
}

export function createKnexAuthRepository(knex: Knex): AuthRepository {
  return {
    async findByEmail(normalizedEmail: string): Promise<UserRecord | null> {
      const row = await knex<DbUserRow>('users')
        .whereRaw('LOWER(email) = ?', [normalizedEmail])
        .first();
      if (!row) return null;
      const cinemaIds = await getCinemaIds(knex, row.id);
      return mapRowToRecord(row, cinemaIds);
    },

    async findById(id: string): Promise<UserRecord | null> {
      const row = await knex<DbUserRow>('users').where({ id }).first();
      if (!row) return null;
      const cinemaIds = await getCinemaIds(knex, row.id);
      return mapRowToRecord(row, cinemaIds);
    },

    async getLiveAuthState(userId: string): Promise<LiveAuthState | null> {
      const result = await knex.raw<{
        rows: Array<{
          id: string;
          role: UserRole;
          status: UserStatus;
          cinema_ids: string[] | null;
        }>;
      }>(
        `
        SELECT u.id, u.role, u.status,
               COALESCE(ARRAY_AGG(uca.cinema_id) FILTER (WHERE uca.cinema_id IS NOT NULL), '{}') AS cinema_ids
        FROM users u
        LEFT JOIN user_cinema_assignments uca ON uca.user_id = u.id
        WHERE u.id = ?
        GROUP BY u.id
        `,
        [userId],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        userId: row.id,
        role: row.role,
        status: row.status,
        cinemaIds: Array.isArray(row.cinema_ids) ? row.cinema_ids : [],
      };
    },

    async createUser(input: CreateUserInput): Promise<UserRecord> {
      try {
        const [inserted] = await knex<DbUserRow>('users')
          .insert({
            email: input.email,
            password_hash: input.passwordHash,
            full_name: input.fullName,
            role: input.role,
            status: input.status,
          })
          .returning('*');
        return mapRowToRecord(inserted!, []);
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

    async updateProfile(
      userId: string,
      input: UpdateProfileInput,
    ): Promise<UserRecord> {
      const updates: Record<string, unknown> = { updated_at: new Date() };
      if (input.fullName !== undefined) updates.full_name = input.fullName;
      if (input.phone !== undefined) updates.phone = input.phone;
      const [row] = await knex<DbUserRow>('users')
        .where({ id: userId })
        .update(updates)
        .returning('*');
      if (!row) throw new Error('User not found');
      const cinemaIds = await getCinemaIds(knex, row.id);
      return mapRowToRecord(row, cinemaIds);
    },

    async updatePassword(userId: string, passwordHash: string): Promise<void> {
      await knex('users')
        .where({ id: userId })
        .update({ password_hash: passwordHash, updated_at: new Date() });
    },

    async markEmailVerified(userId: string): Promise<void> {
      const now = new Date();
      await knex('users')
        .where({ id: userId })
        .update({
          email_verified_at: now,
          status: knex.raw(
            "CASE WHEN status = 'pending_verification' THEN 'active' ELSE status END",
          ),
          updated_at: now,
        });
    },

    async createRefreshToken(
      input: CreateRefreshTokenInput,
    ): Promise<RefreshTokenRecord> {
      const [row] = await knex<DbRefreshRow>('refresh_tokens')
        .insert({
          user_id: input.userId,
          family_id: input.familyId,
          token_hash: input.tokenHash,
          expires_at: input.expiresAt,
          user_agent: input.userAgent?.slice(0, 255) ?? null,
          ip_address: input.ipAddress?.slice(0, 45) ?? null,
        })
        .returning('*');
      return mapRefreshRow(row!);
    },

    async findRefreshTokenByHash(
      tokenHash: string,
    ): Promise<RefreshTokenRecord | null> {
      const row = await knex<DbRefreshRow>('refresh_tokens')
        .where({ token_hash: tokenHash })
        .first();
      return row ? mapRefreshRow(row) : null;
    },

    async rotateRefreshToken(
      currentTokenHash: string,
      nextToken: Omit<CreateRefreshTokenInput, 'userId' | 'familyId'>,
    ): Promise<RotateRefreshTokenResult> {
      return knex.transaction(async (trx) => {
        const current = await trx<DbRefreshRow>('refresh_tokens')
          .where({ token_hash: currentTokenHash })
          .forUpdate()
          .first();

        if (!current) {
          return { kind: 'not_found' };
        }

        if (current.revoked_at !== null) {
          await trx('refresh_tokens')
            .where({ family_id: current.family_id })
            .whereNull('revoked_at')
            .update({
              revoked_at: trx.fn.now(),
              revoked_reason: 'reuse_detected',
            });
          return { kind: 'reuse_detected', familyId: current.family_id };
        }

        if (toDate(current.expires_at).getTime() <= Date.now()) {
          await trx('refresh_tokens')
            .where({ id: current.id })
            .update({ revoked_at: trx.fn.now(), revoked_reason: 'expired' });
          return { kind: 'expired' };
        }

        const [inserted] = await trx<DbRefreshRow>('refresh_tokens')
          .insert({
            user_id: current.user_id,
            family_id: current.family_id,
            token_hash: nextToken.tokenHash,
            expires_at: nextToken.expiresAt,
            user_agent: nextToken.userAgent?.slice(0, 255) ?? null,
            ip_address: nextToken.ipAddress?.slice(0, 45) ?? null,
          })
          .returning('*');

        await trx('refresh_tokens').where({ id: current.id }).update({
          revoked_at: trx.fn.now(),
          revoked_reason: 'rotated',
          replaced_by_token_id: inserted!.id,
        });

        return { kind: 'rotated', record: mapRefreshRow(inserted!) };
      });
    },

    async revokeRefreshToken(
      tokenHash: string,
      reason: string,
    ): Promise<boolean> {
      const updated = await knex('refresh_tokens')
        .where({ token_hash: tokenHash })
        .whereNull('revoked_at')
        .update({ revoked_at: knex.fn.now(), revoked_reason: reason });
      return updated > 0;
    },

    async revokeRefreshTokenFamily(
      familyId: string,
      reason: string,
    ): Promise<number> {
      return knex('refresh_tokens')
        .where({ family_id: familyId })
        .whereNull('revoked_at')
        .update({ revoked_at: knex.fn.now(), revoked_reason: reason });
    },

    async revokeAllRefreshTokensForUser(
      userId: string,
      reason: string,
      exceptTokenHash?: string,
    ): Promise<number> {
      const q = knex('refresh_tokens')
        .where({ user_id: userId })
        .whereNull('revoked_at');
      if (exceptTokenHash) {
        q.whereNot({ token_hash: exceptTokenHash });
      }
      return q.update({ revoked_at: knex.fn.now(), revoked_reason: reason });
    },

    async createActionToken(input: CreateActionTokenInput): Promise<void> {
      await knex.transaction(async (trx) => {
        await trx('user_action_tokens')
          .where({ user_id: input.userId, purpose: input.purpose })
          .whereNull('used_at')
          .whereNull('revoked_at')
          .update({ revoked_at: trx.fn.now() });

        await trx('user_action_tokens').insert({
          user_id: input.userId,
          purpose: input.purpose,
          token_hash: input.tokenHash,
          expires_at: input.expiresAt,
        });
      });
    },

    async consumeActionToken(
      purpose: UserActionTokenPurpose,
      tokenHash: string,
    ): Promise<string | null> {
      return knex.transaction(async (trx) => {
        const row = await trx('user_action_tokens')
          .where({ purpose, token_hash: tokenHash })
          .whereNull('used_at')
          .whereNull('revoked_at')
          .andWhere('expires_at', '>', trx.fn.now())
          .forUpdate()
          .first<{ id: string; user_id: string } | undefined>();
        if (!row) return null;
        await trx('user_action_tokens')
          .where({ id: row.id })
          .update({ used_at: trx.fn.now() });
        return row.user_id;
      });
    },

    async enqueueNotification(entry: NotificationOutboxInsert): Promise<void> {
      await knex('core_notification_outbox')
        .insert({
          idempotency_key: entry.idempotencyKey,
          template_key: entry.templateKey,
          recipient_email: entry.recipientEmail,
          reference_type: entry.referenceType,
          reference_id: entry.referenceId,
          payload: JSON.stringify(entry.payload),
          status: 'pending',
        })
        .onConflict('idempotency_key')
        .ignore();
    },

    async listUsers(
      query: AdminUsersQuery,
    ): Promise<{ users: UserRecord[]; total: number }> {
      const baseQuery = knex<DbUserRow>('users as u');
      if (query.role) baseQuery.where('u.role', query.role);
      if (query.status) baseQuery.where('u.status', query.status);
      if (query.search) {
        const pattern = `%${query.search.trim().toLowerCase()}%`;
        baseQuery.where((qb) => {
          qb.whereRaw('LOWER(u.email) LIKE ?', [pattern]).orWhereRaw(
            'LOWER(u.full_name) LIKE ?',
            [pattern],
          );
        });
      }
      if (query.cinemaId) {
        baseQuery.whereExists(
          knex('user_cinema_assignments as uca')
            .select(knex.raw('1'))
            .whereRaw('uca.user_id = u.id')
            .where('uca.cinema_id', query.cinemaId),
        );
      }

      const countRes = await baseQuery
        .clone()
        .count<{ count: string }[]>('* as count');
      const total = Number(countRes[0]?.count ?? 0);

      const pageSize = query.pageSize ?? 20;
      const offset = (query.page - 1) * pageSize;
      const rows = await baseQuery
        .clone()
        .select('u.*')
        .orderBy('u.created_at', 'desc')
        .limit(pageSize)
        .offset(offset);

      if (rows.length === 0) return { users: [], total };

      const assignments = await knex<{ user_id: string; cinema_id: string }>(
        'user_cinema_assignments',
      )
        .select('user_id', 'cinema_id')
        .whereIn(
          'user_id',
          rows.map((r) => r.id),
        );
      const map = new Map<string, string[]>();
      for (const a of assignments) {
        const list = map.get(a.user_id) ?? [];
        list.push(a.cinema_id);
        map.set(a.user_id, list);
      }
      return {
        users: rows.map((r) => mapRowToRecord(r, map.get(r.id) ?? [])),
        total,
      };
    },

    async updateUserRoleAndCinemas(
      userId: string,
      role: UserRole,
      cinemaIds: string[],
      assignedBy?: string | null,
    ): Promise<UserRecord | null> {
      return knex.transaction(async (trx) => {
        const [updated] = await trx<DbUserRow>('users')
          .where({ id: userId })
          .update({ role, updated_at: trx.fn.now() })
          .returning('*');
        if (!updated) return null;

        await trx('user_cinema_assignments').where({ user_id: userId }).del();
        const uniqueCinemaIds = [...new Set(cinemaIds)];
        if (uniqueCinemaIds.length > 0) {
          await trx('user_cinema_assignments').insert(
            uniqueCinemaIds.map((cinemaId) => ({
              user_id: userId,
              cinema_id: cinemaId,
              assigned_by: assignedBy ?? null,
            })),
          );
        }
        return mapRowToRecord(updated, uniqueCinemaIds);
      });
    },

    async updateUserStatus(
      userId: string,
      status: 'active' | 'locked',
      reason?: string | null,
    ): Promise<UserRecord | null> {
      return knex.transaction(async (trx) => {
        const updates =
          status === 'locked'
            ? {
                status,
                locked_at: trx.fn.now(),
                locked_reason: reason ?? null,
                updated_at: trx.fn.now(),
              }
            : {
                status,
                locked_at: null,
                locked_reason: null,
                updated_at: trx.fn.now(),
              };
        const [updated] = await trx<DbUserRow>('users')
          .where({ id: userId })
          .update(updates)
          .returning('*');
        if (!updated) return null;

        if (status === 'locked') {
          await trx('refresh_tokens')
            .where({ user_id: userId })
            .whereNull('revoked_at')
            .update({
              revoked_at: trx.fn.now(),
              revoked_reason: 'account_locked',
            });
        }

        const assignments = await trx<{
          user_id: string;
          cinema_id: string;
        }>('user_cinema_assignments')
          .select('cinema_id')
          .where({ user_id: userId });
        return mapRowToRecord(
          updated,
          assignments.map((a) => a.cinema_id),
        );
      });
    },
  };
}
