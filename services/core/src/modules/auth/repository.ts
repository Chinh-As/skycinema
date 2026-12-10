import type { Knex } from 'knex';
import type { AuthUser, UserRole, UserStatus } from '@skycinema/contracts';
import type { UserRecord } from './types';

export type CreateUserInput = {
  email: string;
  passwordHash: string;
  fullName: string;
  role: UserRole;
  status: UserStatus;
};

export interface AuthRepository {
  findByEmail(normalizedEmail: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  createUser(input: CreateUserInput): Promise<UserRecord>;
  updateLastLoginAt(userId: string): Promise<void>;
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
            role: input.role,
            status: input.status,
          })
          .returning('*');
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
  };
}
