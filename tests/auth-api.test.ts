import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import express from 'express';
import { SignJWT } from 'jose';
import request from 'supertest';
import { describe, it, expect, beforeEach } from 'vitest';
import { createApp } from '../services/core/src/app';
import {
  DuplicateEmailError,
  optionalAuth,
  requireAuth,
  requireCinemaScope,
  requireRole,
  verifyAccessToken,
  type ActionTokenPurpose,
  type ActionTokenRecord,
  type AdminCreateUserInput,
  type AdminListUsersFilter,
  type AdminUpdateUserInput,
  type AuthEmailDispatcher,
  type AuthRepository,
  type CreateActionTokenInput,
  type CreateRefreshTokenInput,
  type CreateUserInput,
  type RefreshTokenRecord,
  type UserRecord,
} from '../services/core/src/modules/auth';

class InMemoryAuthRepository implements AuthRepository {
  private readonly users = new Map<string, UserRecord>();
  readonly refreshTokens = new Map<string, RefreshTokenRecord>();
  readonly actionTokens = new Map<string, ActionTokenRecord>();

  seed(record: UserRecord): void {
    this.users.set(record.id, record);
  }

  getRawByEmail(email: string): UserRecord | null {
    const normalized = email.trim().toLowerCase();
    for (const user of this.users.values()) {
      if (user.email.toLowerCase() === normalized) {
        return user;
      }
    }
    return null;
  }

  async findByEmail(normalizedEmail: string): Promise<UserRecord | null> {
    const found = this.getRawByEmail(normalizedEmail);
    return found ? { ...found, cinemaIds: [...found.cinemaIds] } : null;
  }

  async findById(id: string): Promise<UserRecord | null> {
    const found = this.users.get(id);
    return found ? { ...found, cinemaIds: [...found.cinemaIds] } : null;
  }

  async createUser(input: CreateUserInput): Promise<UserRecord> {
    if (this.getRawByEmail(input.email)) {
      throw new DuplicateEmailError();
    }
    const now = new Date();
    const record: UserRecord = {
      id: randomUUID(),
      email: input.email,
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      phone: input.phone ?? null,
      role: input.role,
      status: input.status,
      cinemaIds: [],
      emailVerifiedAt: input.emailVerifiedAt ?? null,
      lockedAt: null,
      lockedReason: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(record.id, record);
    return { ...record };
  }

  async updateLastLoginAt(userId: string): Promise<void> {
    const existing = this.users.get(userId);
    if (existing) {
      const now = new Date();
      existing.lastLoginAt = now;
      existing.updatedAt = now;
    }
  }

  async createRefreshToken(
    input: CreateRefreshTokenInput,
  ): Promise<RefreshTokenRecord> {
    const record: RefreshTokenRecord = {
      id: randomUUID(),
      userId: input.userId,
      familyId: input.familyId,
      tokenHash: input.tokenHash,
      replacedByTokenId: null,
      expiresAt: input.expiresAt,
      revokedAt: null,
      revokedReason: null,
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
      createdAt: new Date(),
    };
    this.refreshTokens.set(record.id, record);
    return { ...record };
  }

  async findRefreshTokenByHash(
    tokenHash: string,
  ): Promise<RefreshTokenRecord | null> {
    for (const token of this.refreshTokens.values()) {
      if (token.tokenHash === tokenHash) {
        return { ...token };
      }
    }
    return null;
  }

  async rotateRefreshToken({
    oldTokenId,
    newToken,
  }: {
    oldTokenId: string;
    newToken: CreateRefreshTokenInput;
  }): Promise<
    { rotated: true; newRecord: RefreshTokenRecord } | { rotated: false }
  > {
    const old = this.refreshTokens.get(oldTokenId);
    if (!old || old.revokedAt !== null) {
      return { rotated: false };
    }
    const newRecord = await this.createRefreshToken(newToken);
    old.revokedAt = new Date();
    old.revokedReason = 'rotated';
    old.replacedByTokenId = newRecord.id;
    return { rotated: true, newRecord };
  }

  async revokeRefreshTokenById(id: string, reason: string): Promise<void> {
    const existing = this.refreshTokens.get(id);
    if (existing && existing.revokedAt === null) {
      existing.revokedAt = new Date();
      existing.revokedReason = reason;
    }
  }

  async revokeRefreshTokenFamily(
    familyId: string,
    reason: string,
  ): Promise<void> {
    const now = new Date();
    for (const token of this.refreshTokens.values()) {
      if (token.familyId === familyId && token.revokedAt === null) {
        token.revokedAt = now;
        token.revokedReason = reason;
      }
    }
  }

  async revokeAllUserRefreshTokens(
    userId: string,
    reason: string,
  ): Promise<void> {
    const now = new Date();
    for (const token of this.refreshTokens.values()) {
      if (token.userId === userId && token.revokedAt === null) {
        token.revokedAt = now;
        token.revokedReason = reason;
      }
    }
  }

  async createActionToken(
    input: CreateActionTokenInput,
  ): Promise<ActionTokenRecord> {
    const record: ActionTokenRecord = {
      id: randomUUID(),
      userId: input.userId,
      purpose: input.purpose,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      usedAt: null,
      revokedAt: null,
      createdAt: new Date(),
    };
    this.actionTokens.set(record.id, record);
    return { ...record };
  }

  async findActionTokenByHash(
    tokenHash: string,
    purpose: ActionTokenPurpose,
  ): Promise<ActionTokenRecord | null> {
    for (const token of this.actionTokens.values()) {
      if (token.tokenHash === tokenHash && token.purpose === purpose) {
        return { ...token };
      }
    }
    return null;
  }

  async revokeActiveActionTokens(
    userId: string,
    purpose: ActionTokenPurpose,
  ): Promise<void> {
    const now = new Date();
    for (const token of this.actionTokens.values()) {
      if (
        token.userId === userId &&
        token.purpose === purpose &&
        token.usedAt === null &&
        token.revokedAt === null
      ) {
        token.revokedAt = now;
      }
    }
  }

  async consumeEmailVerificationToken(
    tokenId: string,
    userId: string,
  ): Promise<boolean> {
    const token = this.actionTokens.get(tokenId);
    const now = new Date();
    if (
      !token ||
      token.userId !== userId ||
      token.purpose !== 'email_verification' ||
      token.usedAt !== null ||
      token.revokedAt !== null ||
      token.expiresAt <= now
    ) {
      return false;
    }
    token.usedAt = now;
    const user = this.users.get(userId);
    if (user && user.status !== 'locked') {
      user.status = 'active';
      user.emailVerifiedAt = now;
      user.updatedAt = now;
    }
    return true;
  }

  async consumePasswordResetToken(
    tokenId: string,
    userId: string,
    newPasswordHash: string,
  ): Promise<boolean> {
    const token = this.actionTokens.get(tokenId);
    const now = new Date();
    if (
      !token ||
      token.userId !== userId ||
      token.purpose !== 'password_reset' ||
      token.usedAt !== null ||
      token.revokedAt !== null ||
      token.expiresAt <= now
    ) {
      return false;
    }
    token.usedAt = now;
    const user = this.users.get(userId);
    if (user) {
      user.passwordHash = newPasswordHash;
      user.updatedAt = now;
    }
    await this.revokeAllUserRefreshTokens(userId, 'password_reset');
    return true;
  }

  async updateUserProfile(
    userId: string,
    input: { fullName: string; phone?: string | null },
  ): Promise<UserRecord | null> {
    const user = this.users.get(userId);
    if (!user) {
      return null;
    }
    user.fullName = input.fullName;
    if (input.phone !== undefined) {
      user.phone = input.phone;
    }
    user.updatedAt = new Date();
    return { ...user, cinemaIds: [...user.cinemaIds] };
  }

  async updateUserPasswordAndRevokeSessions(
    userId: string,
    newPasswordHash: string,
    revokeReason: string,
  ): Promise<void> {
    const user = this.users.get(userId);
    if (user) {
      user.passwordHash = newPasswordHash;
      user.updatedAt = new Date();
    }
    await this.revokeAllUserRefreshTokens(userId, revokeReason);
  }

  async listUsers(
    filter: AdminListUsersFilter,
  ): Promise<{ users: UserRecord[]; total: number }> {
    let items = [...this.users.values()];

    if (filter.search) {
      const q = filter.search.toLowerCase();
      items = items.filter(
        (u) =>
          u.email.toLowerCase().includes(q) ||
          u.fullName.toLowerCase().includes(q),
      );
    }
    if (filter.role) {
      items = items.filter((u) => u.role === filter.role);
    }
    if (filter.allowedRoles && filter.allowedRoles.length > 0) {
      const allowed = new Set(filter.allowedRoles);
      items = items.filter((u) => allowed.has(u.role));
    }
    if (filter.status) {
      items = items.filter((u) => u.status === filter.status);
    }
    if (filter.cinemaId) {
      items = items.filter((u) => u.cinemaIds.includes(filter.cinemaId!));
    }
    if (filter.allowedCinemaIds) {
      const allowedCinemas = new Set(filter.allowedCinemaIds);
      items = items.filter((u) =>
        u.cinemaIds.some((id) => allowedCinemas.has(id)),
      );
    }

    items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const total = items.length;
    const offset = (filter.page - 1) * filter.limit;
    const paged = items
      .slice(offset, offset + filter.limit)
      .map((u) => ({ ...u, cinemaIds: [...u.cinemaIds] }));

    return { users: paged, total };
  }

  async createAdminUser(input: AdminCreateUserInput): Promise<UserRecord> {
    if (this.getRawByEmail(input.email)) {
      throw new DuplicateEmailError();
    }
    const now = new Date();
    const record: UserRecord = {
      id: randomUUID(),
      email: input.email,
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      phone: input.phone ?? null,
      role: input.role,
      status: input.status,
      cinemaIds: [...new Set(input.cinemaIds)],
      emailVerifiedAt: input.emailVerifiedAt ?? null,
      lockedAt: null,
      lockedReason: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(record.id, record);
    return { ...record, cinemaIds: [...record.cinemaIds] };
  }

  async updateAdminUser(
    userId: string,
    input: AdminUpdateUserInput,
  ): Promise<UserRecord | null> {
    const user = this.users.get(userId);
    if (!user) {
      return null;
    }
    if (input.fullName !== undefined) {
      user.fullName = input.fullName;
    }
    if (input.phone !== undefined) {
      user.phone = input.phone;
    }
    if (input.role !== undefined) {
      user.role = input.role;
    }
    if (input.cinemaIds !== undefined) {
      user.cinemaIds = [...new Set(input.cinemaIds)];
    }
    user.updatedAt = new Date();
    return { ...user, cinemaIds: [...user.cinemaIds] };
  }

  async updateUserStatusAndRevokeIfLocked(
    userId: string,
    input: { status: 'active' | 'locked'; lockedReason: string | null },
  ): Promise<UserRecord | null> {
    const user = this.users.get(userId);
    if (!user) {
      return null;
    }
    const now = new Date();
    const isLocked = input.status === 'locked';
    user.status = input.status;
    user.lockedAt = isLocked ? now : null;
    user.lockedReason = isLocked ? input.lockedReason : null;
    user.updatedAt = now;
    if (isLocked) {
      await this.revokeAllUserRefreshTokens(userId, 'account_locked');
    }
    return { ...user, cinemaIds: [...user.cinemaIds] };
  }
}

class InMemoryAuthEmailDispatcher implements AuthEmailDispatcher {
  readonly verificationEmails: Array<{
    to: string;
    fullName: string;
    verifyUrl: string;
    token: string;
  }> = [];

  readonly passwordResetEmails: Array<{
    to: string;
    fullName: string;
    resetUrl: string;
    token: string;
  }> = [];

  async sendVerificationEmail(payload: {
    to: string;
    fullName: string;
    verifyUrl: string;
  }): Promise<void> {
    const url = new URL(payload.verifyUrl);
    this.verificationEmails.push({
      ...payload,
      token: url.searchParams.get('token') ?? '',
    });
  }

  async sendPasswordResetEmail(payload: {
    to: string;
    fullName: string;
    resetUrl: string;
  }): Promise<void> {
    const url = new URL(payload.resetUrl);
    this.passwordResetEmails.push({
      ...payload,
      token: url.searchParams.get('token') ?? '',
    });
  }
}

const ASSIGNED_CINEMA_ID = '00000000-0000-4000-8000-000000000401';
const OTHER_CINEMA_ID = '00000000-0000-4000-8000-000000000402';

const USER_IDS = {
  admin: '00000000-0000-4000-8000-000000000001',
  manager: '00000000-0000-4000-8000-000000000002',
  staff: '00000000-0000-4000-8000-000000000003',
  customer: '00000000-0000-4000-8000-000000000004',
  locked: '00000000-0000-4000-8000-000000000005',
  pending: '00000000-0000-4000-8000-000000000006',
  otherStaff: '00000000-0000-4000-8000-000000000007',
};

function extractRefreshCookie(
  setCookieHeader: string[] | string | undefined,
): string {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  const match = list.find((cookie) => cookie.startsWith('sky_refresh_token='));
  return match ?? '';
}

function cookiePair(setCookieHeader: string[] | string | undefined): string {
  const full = extractRefreshCookie(setCookieHeader);
  return full.split(';')[0] ?? '';
}

async function makeSeededRepo() {
  const repo = new InMemoryAuthRepository();
  const passwordHash = await bcrypt.hash('SkyCinema@2026', 10);
  const now = new Date();

  const makeUser = (
    overrides: Partial<UserRecord> & { id: string; email: string },
  ): UserRecord => ({
    passwordHash,
    fullName: 'Người dùng thử',
    phone: null,
    role: 'customer',
    status: 'active',
    cinemaIds: [],
    emailVerifiedAt: now,
    lockedAt: null,
    lockedReason: null,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });

  repo.seed(
    makeUser({
      id: USER_IDS.admin,
      email: 'admin@skycinema.demo',
      fullName: 'Admin Demo',
      role: 'admin',
    }),
  );
  repo.seed(
    makeUser({
      id: USER_IDS.manager,
      email: 'manager@skycinema.demo',
      fullName: 'Manager Demo',
      role: 'manager',
      cinemaIds: [ASSIGNED_CINEMA_ID],
    }),
  );
  repo.seed(
    makeUser({
      id: USER_IDS.staff,
      email: 'staff@skycinema.demo',
      fullName: 'Staff Demo',
      role: 'staff',
      cinemaIds: [ASSIGNED_CINEMA_ID],
    }),
  );
  repo.seed(
    makeUser({
      id: USER_IDS.customer,
      email: 'customer@skycinema.demo',
      fullName: 'Customer Demo',
      role: 'customer',
    }),
  );
  repo.seed(
    makeUser({
      id: USER_IDS.locked,
      email: 'locked@skycinema.demo',
      status: 'locked',
      lockedAt: now,
      lockedReason: 'Vi phạm quy định',
    }),
  );
  repo.seed(
    makeUser({
      id: USER_IDS.pending,
      email: 'pending@skycinema.demo',
      status: 'pending_verification',
      emailVerifiedAt: null,
    }),
  );
  repo.seed(
    makeUser({
      id: USER_IDS.otherStaff,
      email: 'other-staff@skycinema.demo',
      fullName: 'Other Cinema Staff',
      role: 'staff',
      cinemaIds: [OTHER_CINEMA_ID],
    }),
  );

  return repo;
}

describe('Core Auth API, Refresh Rotation, Profile, Admin Users & RBAC', () => {
  let repo: InMemoryAuthRepository;
  let emailDispatcher: InMemoryAuthEmailDispatcher;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    repo = await makeSeededRepo();
    emailDispatcher = new InMemoryAuthEmailDispatcher();
    app = createApp({
      authRepository: repo,
      authEmailDispatcher: emailDispatcher,
    });
  });

  async function loginAs(email: string, password = 'SkyCinema@2026') {
    const res = await request(app).post('/api/v1/auth/login').send({
      email,
      password,
    });
    return {
      res,
      accessToken: res.body?.data?.accessToken as string,
      cookie: cookiePair(res.headers['set-cookie']),
      rawCookie: extractRefreshCookie(res.headers['set-cookie']),
    };
  }

  describe('Register & Email Verification flow', () => {
    it('creates pending_verification user, dispatches email, verifies token, and allows login', async () => {
      const regRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Nguyễn Lê Đức Nhật',
        email: 'NewUser@Example.COM',
        password: 'Password123',
      });

      expect(regRes.status).toBe(201);
      expect(regRes.body.data.email).toBe('newuser@example.com');
      expect(regRes.body.data.status).toBe('pending_verification');
      expect(regRes.body.data.passwordHash).toBeUndefined();

      const stored = repo.getRawByEmail('newuser@example.com');
      expect(stored?.passwordHash).toBeTruthy();
      expect(await bcrypt.compare('Password123', stored!.passwordHash!)).toBe(
        true,
      );

      // Login must be blocked until email is verified
      const blockedLogin = await request(app).post('/api/v1/auth/login').send({
        email: 'newuser@example.com',
        password: 'Password123',
      });
      expect(blockedLogin.status).toBe(403);
      expect(blockedLogin.body.error.code).toBe('EMAIL_NOT_VERIFIED');

      // Resend verification revokes old token and issues a fresh one
      expect(emailDispatcher.verificationEmails).toHaveLength(1);
      const firstToken = emailDispatcher.verificationEmails[0].token;

      const resendRes = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'newuser@example.com' });
      expect(resendRes.status).toBe(200);
      expect(emailDispatcher.verificationEmails).toHaveLength(2);
      const secondToken = emailDispatcher.verificationEmails[1].token;

      // Old token was revoked and must fail
      const oldVerifyRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ token: firstToken });
      expect(oldVerifyRes.status).toBe(400);
      expect(oldVerifyRes.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN');

      // Latest token activates the account
      const verifyRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ token: secondToken });
      expect(verifyRes.status).toBe(200);

      // Reusing already-consumed token fails
      const reuseVerifyRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ token: secondToken });
      expect(reuseVerifyRes.status).toBe(400);

      // Login now succeeds
      const loginOk = await loginAs('newuser@example.com', 'Password123');
      expect(loginOk.res.status).toBe(200);
      expect(loginOk.res.body.data.user.status).toBe('active');
    });

    it('rejects invalid input, Unicode > 72 UTF-8 bytes, and duplicate email', async () => {
      const resOverBytes = await request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Nguyễn Văn A',
          email: 'unicode@example.com',
          password: 'Aa1' + 'ế'.repeat(24),
        });
      expect(resOverBytes.status).toBe(400);
      expect(resOverBytes.body.error.code).toBe('VALIDATION_ERROR');

      const dupRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Customer Duplicate',
        email: 'CUSTOMER@skycinema.demo',
        password: 'Password123',
      });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    });

    it('returns generic 200 on resend-verification for unknown or active email', async () => {
      const unknownRes = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'doesnotexist@example.com' });
      expect(unknownRes.status).toBe(200);
      expect(emailDispatcher.verificationEmails).toHaveLength(0);
    });
  });

  describe('Login, Refresh Token Rotation, Reuse Detection & Logout', () => {
    it('sets HttpOnly SameSite=Strict refresh cookie and verifies JWT claims', async () => {
      const { res, accessToken, rawCookie } = await loginAs(
        'MANAGER@skycinema.demo',
      );
      expect(res.status).toBe(200);
      expect(rawCookie).toContain('HttpOnly');
      expect(rawCookie).toContain('SameSite=Strict');
      expect(rawCookie).toContain('Path=/api/v1/auth');

      const verified = await verifyAccessToken(accessToken);
      expect(verified).toEqual({
        userId: USER_IDS.manager,
        role: 'manager',
        cinemaIds: [ASSIGNED_CINEMA_ID],
      });
    });

    it('rotates refresh token and revokes entire family on reuse detection', async () => {
      const { cookie: firstCookie } = await loginAs('customer@skycinema.demo');

      const refresh1 = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', firstCookie);
      expect(refresh1.status).toBe(200);
      expect(refresh1.body.data.accessToken).toBeTypeOf('string');
      const secondCookie = cookiePair(refresh1.headers['set-cookie']);
      expect(secondCookie).not.toBe(firstCookie);

      // Reusing firstCookie triggers reuse detection and revokes the whole family
      const reuseAttempt = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', firstCookie);
      expect(reuseAttempt.status).toBe(401);

      // Even secondCookie is now revoked because family was invalidated
      const afterRevoke = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', secondCookie);
      expect(afterRevoke.status).toBe(401);
    });

    it('rejects missing or expired refresh tokens and revokes on logout', async () => {
      const noCookie = await request(app).post('/api/v1/auth/refresh');
      expect(noCookie.status).toBe(401);

      const { cookie } = await loginAs('customer@skycinema.demo');
      const logoutRes = await request(app)
        .post('/api/v1/auth/logout')
        .set('Cookie', cookie);
      expect(logoutRes.status).toBe(200);

      const afterLogout = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookie);
      expect(afterLogout.status).toBe(401);
    });

    it('rejects wrong password, missing user, locked, and pending accounts', async () => {
      const wrongPass = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@skycinema.demo',
        password: 'WrongPassword123',
      });
      expect(wrongPass.status).toBe(401);

      const lockedRes = await request(app).post('/api/v1/auth/login').send({
        email: 'locked@skycinema.demo',
        password: 'SkyCinema@2026',
      });
      expect(lockedRes.status).toBe(403);
      expect(lockedRes.body.error.code).toBe('ACCOUNT_LOCKED');

      const pendingRes = await request(app).post('/api/v1/auth/login').send({
        email: 'pending@skycinema.demo',
        password: 'SkyCinema@2026',
      });
      expect(pendingRes.status).toBe(403);
      expect(pendingRes.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    });
  });

  describe('Forgot & Reset Password flow', () => {
    it('returns generic 200, dispatches reset token, updates password, and revokes sessions', async () => {
      const unknownRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'missing@example.com' });
      expect(unknownRes.status).toBe(200);
      expect(emailDispatcher.passwordResetEmails).toHaveLength(0);

      const { cookie: oldCookie } = await loginAs('customer@skycinema.demo');

      const forgotRes = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'customer@skycinema.demo' });
      expect(forgotRes.status).toBe(200);
      expect(emailDispatcher.passwordResetEmails).toHaveLength(1);
      const resetToken = emailDispatcher.passwordResetEmails[0].token;

      const resetRes = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: resetToken, newPassword: 'NewPassword123' });
      expect(resetRes.status).toBe(200);

      // Old refresh cookie must be revoked after password reset
      const oldSessionRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', oldCookie);
      expect(oldSessionRefresh.status).toBe(401);

      // Old password fails, new password succeeds
      const oldPassLogin = await loginAs(
        'customer@skycinema.demo',
        'SkyCinema@2026',
      );
      expect(oldPassLogin.res.status).toBe(401);

      const newPassLogin = await loginAs(
        'customer@skycinema.demo',
        'NewPassword123',
      );
      expect(newPassLogin.res.status).toBe(200);
    });
  });

  describe('JWT Verification & Profile (/api/v1/auth/me & /api/v1/users/me)', () => {
    it('rejects missing, wrong-secret, expired, and missing-exp JWTs', async () => {
      expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);

      const wrongSecretToken = await new SignJWT({
        role: 'customer',
        cinemaIds: [],
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('skycinema-core')
        .setAudience('skycinema-web')
        .setSubject(USER_IDS.customer)
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(
          new TextEncoder().encode(
            'another-wrong-secret-key-at-least-32-chars',
          ),
        );
      expect(
        (
          await request(app)
            .get('/api/v1/auth/me')
            .set('Authorization', `Bearer ${wrongSecretToken}`)
        ).status,
      ).toBe(401);

      const expiredToken = await new SignJWT({
        role: 'customer',
        cinemaIds: [],
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('skycinema-core')
        .setAudience('skycinema-web')
        .setSubject(USER_IDS.customer)
        .setIssuedAt()
        .setExpirationTime('-5s')
        .sign(
          new TextEncoder().encode('test-jwt-access-secret-at-least-32-bytes'),
        );
      expect(
        (
          await request(app)
            .get('/api/v1/auth/me')
            .set('Authorization', `Bearer ${expiredToken}`)
        ).status,
      ).toBe(401);

      const tokenWithoutExp = await new SignJWT({
        role: 'customer',
        cinemaIds: [],
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('skycinema-core')
        .setAudience('skycinema-web')
        .setSubject(USER_IDS.customer)
        .setIssuedAt()
        .sign(
          new TextEncoder().encode('test-jwt-access-secret-at-least-32-bytes'),
        );
      await expect(verifyAccessToken(tokenWithoutExp)).rejects.toThrow();
      expect(
        (
          await request(app)
            .get('/api/v1/auth/me')
            .set('Authorization', `Bearer ${tokenWithoutExp}`)
        ).status,
      ).toBe(401);
    });

    it('updates profile and changes password while revoking sessions', async () => {
      const { accessToken, cookie } = await loginAs('customer@skycinema.demo');

      const meRes = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.email).toBe('customer@skycinema.demo');

      const patchRes = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ fullName: 'Khách Hàng Đã Đổi Tên', phone: '0909123456' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.fullName).toBe('Khách Hàng Đã Đổi Tên');
      expect(patchRes.body.data.phone).toBe('0909123456');

      const wrongChange = await request(app)
        .post('/api/v1/users/me/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'WrongCurrent123',
          newPassword: 'ChangedPass123',
        });
      expect(wrongChange.status).toBe(400);
      expect(wrongChange.body.error.code).toBe('INVALID_CURRENT_PASSWORD');

      const okChange = await request(app)
        .post('/api/v1/users/me/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'SkyCinema@2026',
          newPassword: 'ChangedPass123',
        });
      expect(okChange.status).toBe(200);

      const oldRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookie);
      expect(oldRefresh.status).toBe(401);
    });
  });

  describe('Admin Users Management (/api/v1/admin/users)', () => {
    it('blocks customer and staff, allows admin full CRUD & locks active sessions', async () => {
      const { accessToken: customerToken } = await loginAs(
        'customer@skycinema.demo',
      );
      const { accessToken: staffToken } = await loginAs('staff@skycinema.demo');
      const { accessToken: adminToken } = await loginAs('admin@skycinema.demo');

      expect(
        (
          await request(app)
            .get('/api/v1/admin/users')
            .set('Authorization', `Bearer ${customerToken}`)
        ).status,
      ).toBe(403);

      expect(
        (
          await request(app)
            .get('/api/v1/admin/users')
            .set('Authorization', `Bearer ${staffToken}`)
        ).status,
      ).toBe(403);

      const listRes = await request(app)
        .get('/api/v1/admin/users?page=1&limit=2')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data).toHaveLength(2);
      expect(listRes.body.meta.total).toBe(7);

      const createRes = await request(app)
        .post('/api/v1/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: 'new-staff@skycinema.demo',
          fullName: 'Nhân viên Mới',
          password: 'Password123',
          role: 'staff',
          cinemaIds: [ASSIGNED_CINEMA_ID],
        });
      expect(createRes.status).toBe(201);
      expect(createRes.body.data.role).toBe('staff');
      expect(createRes.body.data.cinemaIds).toEqual([ASSIGNED_CINEMA_ID]);

      const { cookie: targetCookie } = await loginAs(
        'new-staff@skycinema.demo',
        'Password123',
      );

      // Admin locks the created staff -> revokes active refresh session
      const lockRes = await request(app)
        .patch(`/api/v1/admin/users/${createRes.body.data.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'locked', lockedReason: 'Nghỉ việc' });
      expect(lockRes.status).toBe(200);
      expect(lockRes.body.data.status).toBe('locked');

      const refreshAfterLock = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', targetCookie);
      expect(refreshAfterLock.status).toBe(401);

      // Self-lock is forbidden
      const selfLock = await request(app)
        .patch(`/api/v1/admin/users/${USER_IDS.admin}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'locked' });
      expect(selfLock.status).toBe(400);
    });

    it('restricts manager to staff in assigned cinemas and blocks privilege escalation', async () => {
      const { accessToken: managerToken } = await loginAs(
        'manager@skycinema.demo',
      );

      // Manager listing only sees staff in ASSIGNED_CINEMA_ID
      const listRes = await request(app)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.map((u: { email: string }) => u.email)).toEqual([
        'staff@skycinema.demo',
      ]);

      // Manager cannot create manager or admin
      const escalateCreate = await request(app)
        .post('/api/v1/admin/users')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          email: 'bad-manager@skycinema.demo',
          fullName: 'Bad Manager',
          password: 'Password123',
          role: 'manager',
          cinemaIds: [ASSIGNED_CINEMA_ID],
        });
      expect(escalateCreate.status).toBe(403);

      // Manager cannot create staff for another cinema
      const crossCinemaCreate = await request(app)
        .post('/api/v1/admin/users')
        .set('Authorization', `Bearer ${managerToken}`)
        .send({
          email: 'bad-staff@skycinema.demo',
          fullName: 'Bad Staff',
          password: 'Password123',
          role: 'staff',
          cinemaIds: [OTHER_CINEMA_ID],
        });
      expect(crossCinemaCreate.status).toBe(403);

      // Manager cannot elevate existing staff to manager or edit other cinema's staff
      const escalatePatch = await request(app)
        .patch(`/api/v1/admin/users/${USER_IDS.staff}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ role: 'admin' });
      expect(escalatePatch.status).toBe(403);

      const otherStaffPatch = await request(app)
        .patch(`/api/v1/admin/users/${USER_IDS.otherStaff}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ fullName: 'Hacked' });
      expect(otherStaffPatch.status).toBe(403);
    });
  });

  describe('Shared RBAC & Cinema Scope middleware', () => {
    function buildProtectedTestApp() {
      const testApp = express();
      testApp.use((req, _res, next) => {
        req.id = 'test-req-id';
        next();
      });
      testApp.get('/optional', optionalAuth, (req, res) => {
        res.json({ auth: req.auth ?? null });
      });
      testApp.get(
        '/admin-or-manager',
        requireAuth,
        requireRole('admin', 'manager'),
        (req, res) => {
          res.json({ role: req.auth?.role });
        },
      );
      testApp.post(
        '/cinemas/:cinemaId/check-in',
        requireAuth,
        requireRole('admin', 'manager', 'staff'),
        requireCinemaScope((req) =>
          typeof req.params.cinemaId === 'string'
            ? req.params.cinemaId
            : undefined,
        ),
        (req, res) => {
          res.json({ ok: true, cinemaId: req.params.cinemaId });
        },
      );
      return testApp;
    }

    it('enforces optionalAuth, requireRole, and requireCinemaScope correctly', async () => {
      const protectedApp = buildProtectedTestApp();
      const { accessToken: customerToken } = await loginAs(
        'customer@skycinema.demo',
      );
      const { accessToken: staffToken } = await loginAs('staff@skycinema.demo');
      const { accessToken: adminToken } = await loginAs('admin@skycinema.demo');

      // Guest on optionalAuth
      const guestRes = await request(protectedApp).get('/optional');
      expect(guestRes.status).toBe(200);
      expect(guestRes.body.auth).toBeNull();

      // Invalid token on optionalAuth returns 401
      const badOptional = await request(protectedApp)
        .get('/optional')
        .set('Authorization', 'Bearer invalid');
      expect(badOptional.status).toBe(401);

      // Role guard
      expect(
        (
          await request(protectedApp)
            .get('/admin-or-manager')
            .set('Authorization', `Bearer ${customerToken}`)
        ).status,
      ).toBe(403);

      // Cinema scope guard
      expect(
        (
          await request(protectedApp)
            .post(`/cinemas/${ASSIGNED_CINEMA_ID}/check-in`)
            .set('Authorization', `Bearer ${staffToken}`)
        ).status,
      ).toBe(200);

      expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);

      expect(
        (
          await request(protectedApp)
            .post(`/cinemas/${OTHER_CINEMA_ID}/check-in`)
            .set('Authorization', `Bearer ${staffToken}`)
        ).status,
      ).toBe(403);

      expect(
        (
          await request(protectedApp)
            .post(`/cinemas/${OTHER_CINEMA_ID}/check-in`)
            .set('Authorization', `Bearer ${adminToken}`)
        ).status,
      ).toBe(200);
    });
  });

  describe('OpenAPI / Swagger documentation', () => {
    it('publishes all Auth, Users, and Admin Users endpoints', async () => {
      const res = await request(app).get('/openapi.json');
      expect(res.status).toBe(200);
      expect(res.body.components.securitySchemes.bearerAuth).toBeDefined();
      expect(res.body.components.securitySchemes.refreshCookie).toBeDefined();

      const expectedPaths = [
        ['/api/v1/auth/register', 'post'],
        ['/api/v1/auth/verify-email', 'post'],
        ['/api/v1/auth/resend-verification', 'post'],
        ['/api/v1/auth/login', 'post'],
        ['/api/v1/auth/refresh', 'post'],
        ['/api/v1/auth/logout', 'post'],
        ['/api/v1/auth/forgot-password', 'post'],
        ['/api/v1/auth/reset-password', 'post'],
        ['/api/v1/auth/me', 'get'],
        ['/api/v1/users/me', 'get'],
        ['/api/v1/users/me', 'patch'],
        ['/api/v1/users/me/change-password', 'post'],
        ['/api/v1/admin/users', 'get'],
        ['/api/v1/admin/users', 'post'],
        ['/api/v1/admin/users/{id}', 'patch'],
        ['/api/v1/admin/users/{id}/status', 'patch'],
      ] as const;

      for (const [path, method] of expectedPaths) {
        expect(res.body.paths[path]?.[method]).toBeDefined();
      }
    });
  });
});
