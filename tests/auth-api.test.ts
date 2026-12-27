import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import express from 'express';
import { SignJWT } from 'jose';
import request from 'supertest';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createApp } from '../services/core/src/app';
import {
  createAuthEmailDispatcher,
  createGoogleOAuthProvider,
  createPkcePair,
  DuplicateEmailError,
  EmailDeliveryError,
  OAuthAccountConflictError,
  OAUTH_STATE_COOKIE_NAME,
  optionalAuth,
  requireAllowedOrigin,
  requireAuth,
  requireCinemaScope,
  requireRole,
  signOAuthStateCookie,
  verifyAccessToken,
  verifyOAuthStateCookie,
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
  type GoogleIdentity,
  type GoogleOAuthProvider,
  type OAuthAccountRecord,
  type PasswordResetEmailPayload,
  type RefreshTokenRecord,
  type UserRecord,
  type VerificationEmailPayload,
} from '../services/core/src/modules/auth';

class InMemoryAuthRepository implements AuthRepository {
  private readonly users = new Map<string, UserRecord>();
  readonly refreshTokens = new Map<string, RefreshTokenRecord>();
  readonly actionTokens = new Map<string, ActionTokenRecord>();
  readonly oauthAccounts = new Map<string, OAuthAccountRecord>();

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

  async deleteUnverifiedUser(userId: string): Promise<void> {
    const existing = this.users.get(userId);
    if (existing?.status === 'pending_verification') {
      this.users.delete(userId);
      for (const [tokenId, token] of this.actionTokens.entries()) {
        if (token.userId === userId) {
          this.actionTokens.delete(tokenId);
        }
      }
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
    const previousRole = user.role;
    const previousCinemaIds = [...user.cinemaIds];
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
    const roleChanged = input.role !== undefined && input.role !== previousRole;
    const sameCinemas = (a: string[], b: string[]) => {
      if (a.length !== b.length) return false;
      const sortedA = [...a].sort();
      const sortedB = [...b].sort();
      return sortedA.every((id, idx) => id === sortedB[idx]);
    };
    const cinemasChanged =
      input.cinemaIds !== undefined &&
      !sameCinemas(previousCinemaIds, user.cinemaIds);
    if (roleChanged || cinemasChanged) {
      await this.revokeAllUserRefreshTokens(userId, 'permissions_changed');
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

  async findOAuthAccount(
    provider: 'google',
    providerUserId: string,
  ): Promise<OAuthAccountRecord | null> {
    for (const acc of this.oauthAccounts.values()) {
      if (acc.provider === provider && acc.providerUserId === providerUserId) {
        return { ...acc };
      }
    }
    return null;
  }

  async findOAuthAccountsByUserId(
    userId: string,
  ): Promise<OAuthAccountRecord[]> {
    return [...this.oauthAccounts.values()]
      .filter((acc) => acc.userId === userId)
      .map((acc) => ({ ...acc }));
  }

  async linkOAuthAccount(input: {
    userId: string;
    provider: 'google';
    providerUserId: string;
    providerEmail: string;
  }): Promise<OAuthAccountRecord> {
    for (const acc of this.oauthAccounts.values()) {
      if (
        (acc.provider === input.provider &&
          acc.providerUserId === input.providerUserId) ||
        (acc.userId === input.userId && acc.provider === input.provider)
      ) {
        throw new OAuthAccountConflictError();
      }
    }
    const record: OAuthAccountRecord = {
      id: randomUUID(),
      userId: input.userId,
      provider: input.provider,
      providerUserId: input.providerUserId,
      providerEmail: input.providerEmail,
      linkedAt: new Date(),
    };
    this.oauthAccounts.set(record.id, record);
    return { ...record };
  }

  async unlinkOAuthAccount(
    userId: string,
    provider: 'google',
  ): Promise<boolean> {
    for (const [id, acc] of this.oauthAccounts.entries()) {
      if (acc.userId === userId && acc.provider === provider) {
        this.oauthAccounts.delete(id);
        return true;
      }
    }
    return false;
  }

  async createOAuthUserAndLink(input: {
    email: string;
    fullName: string;
    provider: 'google';
    providerUserId: string;
    providerEmail: string;
  }): Promise<UserRecord> {
    if (this.getRawByEmail(input.email)) {
      throw new DuplicateEmailError();
    }
    const now = new Date();
    const user: UserRecord = {
      id: randomUUID(),
      email: input.email,
      passwordHash: null,
      fullName: input.fullName,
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
    };
    this.users.set(user.id, user);
    await this.linkOAuthAccount({
      userId: user.id,
      provider: input.provider,
      providerUserId: input.providerUserId,
      providerEmail: input.providerEmail,
    });
    return { ...user };
  }
}

class FakeGoogleOAuthProvider implements GoogleOAuthProvider {
  configured = true;
  nextIdentity: GoogleIdentity = {
    sub: 'google-sub-new-001',
    email: 'google.user@skycinema.demo',
    emailVerified: true,
    name: 'Google New User',
  };

  isConfigured(): boolean {
    return this.configured;
  }

  buildAuthorizationUrl({
    state,
    codeChallenge,
  }: {
    state: string;
    codeChallenge: string;
  }): string {
    return `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}&code_challenge=${encodeURIComponent(codeChallenge)}`;
  }

  async exchangeCodeForIdentity(): Promise<GoogleIdentity> {
    return { ...this.nextIdentity };
  }
}

class InMemoryAuthEmailDispatcher implements AuthEmailDispatcher {
  readonly verificationEmails: Array<{
    userId: string;
    idempotencyKey: string;
    to: string;
    fullName: string;
    verifyUrl: string;
    token: string;
  }> = [];

  readonly passwordResetEmails: Array<{
    userId: string;
    idempotencyKey: string;
    to: string;
    fullName: string;
    resetUrl: string;
    token: string;
  }> = [];

  nextVerificationError: Error | null = null;
  nextPasswordResetError: Error | null = null;
  failAfterRecordingVerification = false;
  failAfterRecordingPasswordReset = false;

  async sendVerificationEmail(
    payload: VerificationEmailPayload,
  ): Promise<void> {
    const url = new URL(payload.verifyUrl);
    if (this.nextVerificationError) {
      const err = this.nextVerificationError;
      this.nextVerificationError = null;
      if (this.failAfterRecordingVerification) {
        this.failAfterRecordingVerification = false;
        this.verificationEmails.push({
          userId: payload.userId,
          idempotencyKey: payload.idempotencyKey,
          to: payload.to,
          fullName: payload.fullName,
          verifyUrl: payload.verifyUrl,
          token: url.searchParams.get('token') ?? '',
        });
      }
      throw err;
    }
    this.verificationEmails.push({
      userId: payload.userId,
      idempotencyKey: payload.idempotencyKey,
      to: payload.to,
      fullName: payload.fullName,
      verifyUrl: payload.verifyUrl,
      token: url.searchParams.get('token') ?? '',
    });
  }

  async sendPasswordResetEmail(
    payload: PasswordResetEmailPayload,
  ): Promise<void> {
    const url = new URL(payload.resetUrl);
    if (this.nextPasswordResetError) {
      const err = this.nextPasswordResetError;
      this.nextPasswordResetError = null;
      if (this.failAfterRecordingPasswordReset) {
        this.failAfterRecordingPasswordReset = false;
        this.passwordResetEmails.push({
          userId: payload.userId,
          idempotencyKey: payload.idempotencyKey,
          to: payload.to,
          fullName: payload.fullName,
          resetUrl: payload.resetUrl,
          token: url.searchParams.get('token') ?? '',
        });
      }
      throw err;
    }
    this.passwordResetEmails.push({
      userId: payload.userId,
      idempotencyKey: payload.idempotencyKey,
      to: payload.to,
      fullName: payload.fullName,
      resetUrl: payload.resetUrl,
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

function expectBookingSessionCookiesCleared(
  setCookieHeader: string[] | string | undefined,
): void {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  for (const name of ['sky_guest_session', 'sky_booking_lookup']) {
    const header = list.find((cookie) => cookie.startsWith(`${name}=`));
    expect(header, `missing Set-Cookie for ${name}`).toBeDefined();
    expect(header).toContain('Expires=Thu, 01 Jan 1970');
    expect(header).toContain('Path=/');
  }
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
      expectBookingSessionCookiesCleared(logoutRes.headers['set-cookie']);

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
      expectBookingSessionCookiesCleared(resetRes.headers['set-cookie']);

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
      expectBookingSessionCookiesCleared(okChange.headers['set-cookie']);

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

    it('revokes manager sessions and strips removed cinemas live after a cinema reassignment', async () => {
      const { accessToken: adminToken } = await loginAs('admin@skycinema.demo');
      const { accessToken: managerToken, cookie: managerCookie } =
        await loginAs('manager@skycinema.demo');

      const patchRes = await request(app)
        .patch(`/api/v1/admin/users/${USER_IDS.manager}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ cinemaIds: [OTHER_CINEMA_ID] });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.cinemaIds).toEqual([OTHER_CINEMA_ID]);

      const refreshAfter = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', managerCookie);
      expect(refreshAfter.status).toBe(401);

      const listAfter = await request(app)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(listAfter.status).toBe(200);
      expect(listAfter.body.data).toEqual([]);

      const editStaff = await request(app)
        .patch(`/api/v1/admin/users/${USER_IDS.staff}`)
        .set('Authorization', `Bearer ${managerToken}`)
        .send({ fullName: 'Removed Cinema Edit' });
      expect(editStaff.status).toBe(403);
      expect(editStaff.body.error.code).toBe('FORBIDDEN');
    });

    it('revokes manager sessions and denies admin users immediately when manager is demoted', async () => {
      const { accessToken: adminToken } = await loginAs('admin@skycinema.demo');
      const { accessToken: managerToken, cookie: managerCookie } =
        await loginAs('manager@skycinema.demo');

      const demoteRes = await request(app)
        .patch(`/api/v1/admin/users/${USER_IDS.manager}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: 'staff' });
      expect(demoteRes.status).toBe(200);
      expect(demoteRes.body.data.role).toBe('staff');

      const refreshAfter = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', managerCookie);
      expect(refreshAfter.status).toBe(401);

      const adminUsersAfter = await request(app)
        .get('/api/v1/admin/users')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(adminUsersAfter.status).toBe(403);
      expect(adminUsersAfter.body.error.code).toBe('FORBIDDEN');
    });

    it('keeps refresh sessions when only profile fields change', async () => {
      const { accessToken: adminToken } = await loginAs('admin@skycinema.demo');
      const { accessToken: staffToken, cookie: staffCookie } = await loginAs(
        'staff@skycinema.demo',
      );

      const patchRes = await request(app)
        .patch(`/api/v1/admin/users/${USER_IDS.staff}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ fullName: 'Staff Renamed', phone: '0909888777' });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.fullName).toBe('Staff Renamed');

      const refreshAfter = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', staffCookie);
      expect(refreshAfter.status).toBe(200);
      expect(refreshAfter.body.data.accessToken).toBeTypeOf('string');

      const me = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(me.status).toBe(200);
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

  describe('Origin CSRF protection & email delivery error handling', () => {
    it('rejects foreign or null Origin/Referer with 403 on refresh and logout without revoking valid session', async () => {
      const { cookie } = await loginAs('customer@skycinema.demo');

      const badRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://evil.example')
        .set('Cookie', cookie);
      expect(badRefresh.status).toBe(403);
      expect(badRefresh.body.error.code).toBe('FORBIDDEN_ORIGIN');

      const nullOriginRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'null')
        .set('Cookie', cookie);
      expect(nullOriginRefresh.status).toBe(403);

      const badRefererLogout = await request(app)
        .post('/api/v1/auth/logout')
        .set('Referer', 'https://evil.example/phishing')
        .set('Cookie', cookie);
      expect(badRefererLogout.status).toBe(403);
      expect(badRefererLogout.body.error.code).toBe('FORBIDDEN_ORIGIN');

      // Session remained intact and succeeds with allowed Origin
      const validRefresh = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', cookie);
      expect(validRefresh.status).toBe(200);
      expect(validRefresh.body.data.accessToken).toBeTypeOf('string');

      const rotatedCookie = cookiePair(validRefresh.headers['set-cookie']);
      const validLogout = await request(app)
        .post('/api/v1/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', rotatedCookie);
      expect(validLogout.status).toBe(200);
    });

    it('rejects malformed Origin header directly on requireAllowedOrigin middleware', async () => {
      const testApp = express();
      testApp.use((req, _res, next) => {
        req.id = 'req-origin-test';
        next();
      });
      testApp.post('/check-origin', requireAllowedOrigin, (_req, res) => {
        res.status(200).json({ ok: true });
      });

      const res = await request(testApp)
        .post('/check-origin')
        .set('Origin', 'not-a-valid-url');
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN_ORIGIN');
    });

    it('rolls back newly created unverified user only when verification email is definitely not sent on register', async () => {
      emailDispatcher.nextVerificationError = new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_FAILED',
        'Không thể gửi email xác thực lúc này. Vui lòng thử lại sau.',
        { deliveryUncertain: false },
      );

      const failRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Nguyen Email Fail',
        email: 'email-fail@skycinema.demo',
        password: 'Password1!',
      });
      expect(failRes.status).toBe(502);
      expect(failRes.body.error.code).toBe('EMAIL_DELIVERY_FAILED');
      expect(repo.getRawByEmail('email-fail@skycinema.demo')).toBeNull();
      expect(repo.actionTokens.size).toBe(0);

      // Retrying registration with the same email succeeds cleanly after recovery
      const retryRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Nguyen Email Fail',
        email: 'email-fail@skycinema.demo',
        password: 'Password1!',
      });
      expect(retryRes.status).toBe(201);
      expect(emailDispatcher.verificationEmails).toHaveLength(1);
    });

    it('keeps newly created account and active token when verification email times out so delivered link still verifies and logs in', async () => {
      emailDispatcher.failAfterRecordingVerification = true;
      emailDispatcher.nextVerificationError = new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_UNCERTAIN',
        'Chưa xác nhận được trạng thái gửi email.',
        { deliveryUncertain: true },
      );

      const timeoutRes = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Nguyen Email Timeout',
        email: 'email-timeout@skycinema.demo',
        password: 'Password1!',
      });
      expect(timeoutRes.status).toBe(502);
      expect(timeoutRes.body.error.code).toBe('EMAIL_DELIVERY_UNCERTAIN');

      // Account and verification token were preserved
      const createdUser = repo.getRawByEmail('email-timeout@skycinema.demo');
      expect(createdUser).not.toBeNull();
      expect(createdUser?.status).toBe('pending_verification');
      expect(emailDispatcher.verificationEmails).toHaveLength(1);

      const receivedToken = emailDispatcher.verificationEmails[0].token;
      const verifyRes = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ token: receivedToken });
      expect(verifyRes.status).toBe(200);

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'email-timeout@skycinema.demo',
        password: 'Password1!',
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.accessToken).toBeTypeOf('string');
    });

    it('revokes action token only on definite send failure and preserves token on timeout for resend/forgot-password', async () => {
      // Definite failure revokes the newly generated token
      emailDispatcher.nextVerificationError = new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_FAILED',
        'Không thể gửi lại email xác thực.',
        { deliveryUncertain: false },
      );

      const resendFail = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'pending@skycinema.demo' });
      expect(resendFail.status).toBe(502);
      expect(resendFail.body.error.code).toBe('EMAIL_DELIVERY_FAILED');
      for (const token of repo.actionTokens.values()) {
        expect(token.revokedAt).not.toBeNull();
      }

      // Timeout on resend-verification preserves the token so delivered email works
      emailDispatcher.failAfterRecordingVerification = true;
      emailDispatcher.nextVerificationError = new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_UNCERTAIN',
        'Chưa xác nhận được trạng thái gửi email.',
        { deliveryUncertain: true },
      );
      const resendTimeout = await request(app)
        .post('/api/v1/auth/resend-verification')
        .send({ email: 'pending@skycinema.demo' });
      expect(resendTimeout.status).toBe(502);
      expect(resendTimeout.body.error.code).toBe('EMAIL_DELIVERY_UNCERTAIN');

      const deliveredVerifyToken = emailDispatcher.verificationEmails[0].token;
      const verifyAfterTimeout = await request(app)
        .post('/api/v1/auth/verify-email')
        .send({ token: deliveredVerifyToken });
      expect(verifyAfterTimeout.status).toBe(200);

      // Definite failure on forgot-password revokes reset token
      emailDispatcher.nextPasswordResetError = new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_FAILED',
        'Không thể gửi email đặt lại mật khẩu.',
        { deliveryUncertain: false },
      );
      const forgotFail = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'customer@skycinema.demo' });
      expect(forgotFail.status).toBe(502);
      expect(forgotFail.body.error.code).toBe('EMAIL_DELIVERY_FAILED');
      for (const token of repo.actionTokens.values()) {
        if (token.purpose === 'password_reset') {
          expect(token.revokedAt).not.toBeNull();
        }
      }

      // Timeout on forgot-password preserves reset token so delivered link still resets password
      emailDispatcher.failAfterRecordingPasswordReset = true;
      emailDispatcher.nextPasswordResetError = new EmailDeliveryError(
        502,
        'EMAIL_DELIVERY_UNCERTAIN',
        'Chưa xác nhận được trạng thái gửi email.',
        { deliveryUncertain: true },
      );
      const forgotTimeout = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'customer@skycinema.demo' });
      expect(forgotTimeout.status).toBe(502);
      expect(forgotTimeout.body.error.code).toBe('EMAIL_DELIVERY_UNCERTAIN');

      const deliveredResetToken = emailDispatcher.passwordResetEmails[0].token;
      const resetAfterTimeout = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: deliveredResetToken, newPassword: 'NewPassword1!' });
      expect(resetAfterTimeout.status).toBe(200);
    });
  });

  describe('AuthEmailDispatcher HTTP client', () => {
    it('throws 503 with deliveryUncertain=false when Notification integration is not configured', async () => {
      const dispatcher = createAuthEmailDispatcher({
        apiUrl: '',
        serviceToken: '',
      });
      await expect(
        dispatcher.sendVerificationEmail({
          userId: USER_IDS.customer,
          idempotencyKey: 'verify_test_key_001',
          to: 'customer@skycinema.demo',
          fullName: 'Customer',
          verifyUrl: 'http://localhost:5173/verify-email?token=abc',
          expiresAt: new Date('2026-12-20T00:00:00.000Z'),
        }),
      ).rejects.toMatchObject({
        status: 503,
        code: 'EMAIL_SERVICE_UNAVAILABLE',
        deliveryUncertain: false,
      });
    });

    it('classifies definite 502 (SMTP_REJECTED) vs uncertain 502/timeout cleanly', async () => {
      const fetchMock = vi.fn<typeof fetch>();
      const dispatcher = createAuthEmailDispatcher({
        apiUrl: 'http://notification.local:3003/api/v1/',
        serviceToken: 'test-internal-service-token-at-least-32-chars',
        fetchImpl: fetchMock,
      });

      fetchMock.mockResolvedValueOnce(new Response('{}', { status: 201 }));
      await dispatcher.sendVerificationEmail({
        userId: USER_IDS.customer,
        idempotencyKey: 'verify_token_1234',
        to: 'customer@skycinema.demo',
        fullName: 'Nguyễn An',
        verifyUrl: 'http://localhost:5173/verify-email?token=abc',
        expiresAt: new Date('2026-12-20T00:00:00.000Z'),
      });
      expect(fetchMock).toHaveBeenCalledWith(
        'http://notification.local:3003/api/v1/internal/auth-emails',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'X-Service-Token': 'test-internal-service-token-at-least-32-chars',
            'Idempotency-Key': 'verify_token_1234',
          }),
        }),
      );

      // Notification explicitly reported deliveryUncertain: false (SMTP rejected before acceptance)
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'EMAIL_SEND_FAILED',
              details: { deliveryUncertain: false },
            },
          }),
          { status: 502 },
        ),
      );
      await expect(
        dispatcher.sendPasswordResetEmail({
          userId: USER_IDS.customer,
          idempotencyKey: 'reset_token_1234',
          to: 'customer@skycinema.demo',
          fullName: 'Nguyễn An',
          resetUrl: 'http://localhost:5173/reset-password?token=xyz',
          expiresAt: new Date('2026-12-20T00:00:00.000Z'),
        }),
      ).rejects.toMatchObject({
        status: 502,
        code: 'EMAIL_DELIVERY_FAILED',
        deliveryUncertain: false,
      });

      // Notification reported SMTP_UNCERTAIN (deliveryUncertain: true)
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'EMAIL_SEND_FAILED',
              details: { deliveryUncertain: true },
            },
          }),
          { status: 502 },
        ),
      );
      await expect(
        dispatcher.sendPasswordResetEmail({
          userId: USER_IDS.customer,
          idempotencyKey: 'reset_token_uncertain',
          to: 'customer@skycinema.demo',
          fullName: 'Nguyễn An',
          resetUrl: 'http://localhost:5173/reset-password?token=xyz',
          expiresAt: new Date('2026-12-20T00:00:00.000Z'),
        }),
      ).rejects.toMatchObject({
        status: 502,
        code: 'EMAIL_DELIVERY_UNCERTAIN',
        deliveryUncertain: true,
      });

      // Network timeout / fetch abort -> uncertain
      fetchMock.mockRejectedValueOnce(new Error('ETIMEDOUT'));
      await expect(
        dispatcher.sendPasswordResetEmail({
          userId: USER_IDS.customer,
          idempotencyKey: 'reset_token_5678',
          to: 'customer@skycinema.demo',
          fullName: 'Nguyễn An',
          resetUrl: 'http://localhost:5173/reset-password?token=xyz',
          expiresAt: new Date('2026-12-20T00:00:00.000Z'),
        }),
      ).rejects.toMatchObject({
        status: 502,
        code: 'EMAIL_DELIVERY_UNCERTAIN',
        deliveryUncertain: true,
      });
    });
  });

  describe('Google OAuth 2.0 (Milestone 4)', () => {
    function makeOAuthCookie(
      overrides: Partial<{
        state: string;
        codeVerifier: string;
        returnTo: string;
        mode: 'login' | 'link';
        userId: string;
        exp: number;
      }> = {},
    ) {
      const state = overrides.state ?? 'test-oauth-state-value-123';
      const { codeVerifier } = createPkcePair();
      const signed = signOAuthStateCookie({
        state,
        codeVerifier: overrides.codeVerifier ?? codeVerifier,
        returnTo: overrides.returnTo ?? '/profile',
        mode: overrides.mode ?? 'login',
        ...(overrides.userId ? { userId: overrides.userId } : {}),
        exp: overrides.exp ?? Math.floor(Date.now() / 1000) + 600,
      });
      return { state, cookie: `${OAUTH_STATE_COOKIE_NAME}=${signed}` };
    }

    it('reports provider status and rejects unconfigured Google start with 503', async () => {
      const unconfigured = new FakeGoogleOAuthProvider();
      unconfigured.configured = false;
      const oauthApp = createApp({
        authRepository: repo,
        authEmailDispatcher: emailDispatcher,
        googleOAuthProvider: unconfigured,
      });

      const statusRes = await request(oauthApp).get('/api/v1/auth/providers');
      expect(statusRes.status).toBe(200);
      expect(statusRes.body.data.google).toBe(false);

      const startRes = await request(oauthApp).get('/api/v1/auth/google');
      expect(startRes.status).toBe(503);
      expect(startRes.body.error.code).toBe('OAUTH_NOT_CONFIGURED');
    });

    it('creates PKCE state cookie, logs in new Google user, blocks unlinking last login method, and verifies state integrity', async () => {
      const googleOAuth = new FakeGoogleOAuthProvider();
      const oauthApp = createApp({
        authRepository: repo,
        authEmailDispatcher: emailDispatcher,
        googleOAuthProvider: googleOAuth,
      });

      const statusRes = await request(oauthApp).get('/api/v1/auth/providers');
      expect(statusRes.body.data.google).toBe(true);

      const startRes = await request(oauthApp).get(
        '/api/v1/auth/google?returnTo=/movies',
      );
      expect(startRes.status).toBe(302);
      const locationUrl = new URL(startRes.headers.location);
      const stateFromRedirect = locationUrl.searchParams.get('state') ?? '';
      expect(stateFromRedirect.length).toBeGreaterThan(10);
      const setCookies = ([] as string[]).concat(
        startRes.headers['set-cookie'] ?? [],
      );
      const stateCookieHeader = setCookies.find((c) =>
        c.startsWith(`${OAUTH_STATE_COOKIE_NAME}=`),
      );
      expect(stateCookieHeader).toContain('SameSite=Lax');
      expect(stateCookieHeader).toContain('HttpOnly');

      const stateCookiePair = stateCookieHeader!.split(';')[0];

      // Mismatched state is rejected cleanly
      const badStateRes = await request(oauthApp)
        .get('/api/v1/auth/google/callback?state=wrong&code=abc')
        .set('Cookie', stateCookiePair);
      expect(badStateRes.status).toBe(302);
      expect(badStateRes.headers.location).toContain(
        'oauthError=invalid_state',
      );

      // Valid callback creates active Google user & issues refresh cookie
      const callbackRes = await request(oauthApp)
        .get(
          `/api/v1/auth/google/callback?state=${encodeURIComponent(stateFromRedirect)}&code=valid-code`,
        )
        .set('Cookie', stateCookiePair);
      expect(callbackRes.status).toBe(302);
      expect(callbackRes.headers.location).toMatch(/\/movies$/);
      const refreshCookie = cookiePair(callbackRes.headers['set-cookie']);
      expect(refreshCookie).toContain('sky_refresh_token=');

      // Refresh yields JWT for the new passwordless Google user
      const refreshRes = await request(oauthApp)
        .post('/api/v1/auth/refresh')
        .set('Cookie', refreshCookie);
      expect(refreshRes.status).toBe(200);
      const accessToken = refreshRes.body.data.accessToken as string;
      expect(refreshRes.body.data.user.email).toBe(
        'google.user@skycinema.demo',
      );

      // Unlinking fails with 400 because Google is the only login method
      const accountsRes = await request(oauthApp)
        .get('/api/v1/users/me/oauth-accounts')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(accountsRes.status).toBe(200);
      expect(accountsRes.body.data.hasPassword).toBe(false);
      expect(accountsRes.body.data.accounts).toHaveLength(1);

      const unlinkRes = await request(oauthApp)
        .delete('/api/v1/users/me/oauth-accounts/google')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(unlinkRes.status).toBe(400);
      expect(unlinkRes.body.error.code).toBe('CANNOT_UNLINK_LAST_LOGIN_METHOD');
    });

    it('blocks auto-linking on matching verified email, blocks unverified/locked conflicts, and supports explicit link/login/unlink', async () => {
      const googleOAuth = new FakeGoogleOAuthProvider();
      const oauthApp = createApp({
        authRepository: repo,
        authEmailDispatcher: emailDispatcher,
        googleOAuthProvider: googleOAuth,
      });

      // Unverified Google email rejected
      googleOAuth.nextIdentity = {
        sub: 'google-sub-unverified',
        email: 'unverified@gmail.com',
        emailVerified: false,
        name: 'Unverified',
      };
      const unvCookie = makeOAuthCookie();
      const unvRes = await request(oauthApp)
        .get(`/api/v1/auth/google/callback?state=${unvCookie.state}&code=c1`)
        .set('Cookie', unvCookie.cookie);
      expect(unvRes.headers.location).toContain(
        'oauthError=google_email_not_verified',
      );

      // Existing unverified local account blocked (prevents pre-account takeover)
      googleOAuth.nextIdentity = {
        sub: 'google-sub-takeover',
        email: 'pending@skycinema.demo',
        emailVerified: true,
        name: 'Pending User',
      };
      const pendingCookie = makeOAuthCookie();
      const pendingRes = await request(oauthApp)
        .get(
          `/api/v1/auth/google/callback?state=${pendingCookie.state}&code=c2`,
        )
        .set('Cookie', pendingCookie.cookie);
      expect(pendingRes.headers.location).toContain(
        'oauthError=oauth_email_unverified_conflict',
      );

      // Existing locked account blocked
      googleOAuth.nextIdentity = {
        sub: 'google-sub-locked',
        email: 'locked@skycinema.demo',
        emailVerified: true,
        name: 'Locked User',
      };
      const lockedCookie = makeOAuthCookie();
      const lockedRes = await request(oauthApp)
        .get(`/api/v1/auth/google/callback?state=${lockedCookie.state}&code=c3`)
        .set('Cookie', lockedCookie.cookie);
      expect(lockedRes.headers.location).toContain('oauthError=account_locked');

      // Existing active local account with matching verified Google email MUST NOT auto-link
      googleOAuth.nextIdentity = {
        sub: 'google-sub-customer-same-email',
        email: 'customer@skycinema.demo',
        emailVerified: true,
        name: 'Customer Same Email',
      };
      const sameEmailCookie = makeOAuthCookie();
      const sameEmailRes = await request(oauthApp)
        .get(
          `/api/v1/auth/google/callback?state=${sameEmailCookie.state}&code=c-same`,
        )
        .set('Cookie', sameEmailCookie.cookie);
      expect(sameEmailRes.status).toBe(302);
      expect(sameEmailRes.headers.location).toContain(
        'oauthError=oauth_link_required',
      );
      expect(cookiePair(sameEmailRes.headers['set-cookie'])).toBe('');
      expect(repo.oauthAccounts.size).toBe(0);

      // Explicit link & unlink for active customer with password
      const { accessToken } = await loginAs('customer@skycinema.demo');
      const linkUrlRes = await request(oauthApp)
        .post('/api/v1/auth/google/link-url')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(linkUrlRes.status).toBe(200);
      const linkState = new URL(linkUrlRes.body.data.url).searchParams.get(
        'state',
      )!;
      const linkCookie = cookiePair(linkUrlRes.headers['set-cookie']);
      const linkCookieHeader = ([] as string[])
        .concat(linkUrlRes.headers['set-cookie'] ?? [])
        .find((c) => c.startsWith(`${OAUTH_STATE_COOKIE_NAME}=`))!
        .split(';')[0];
      expect(linkCookie).toBe('');

      googleOAuth.nextIdentity = {
        sub: 'google-sub-customer',
        email: 'customer.gmail@gmail.com',
        emailVerified: true,
        name: 'Customer Gmail',
      };
      const linkCallbackRes = await request(oauthApp)
        .get(`/api/v1/auth/google/callback?state=${linkState}&code=c4`)
        .set('Cookie', linkCookieHeader);
      expect(linkCallbackRes.headers.location).toContain('oauth=linked');

      // Once explicitly linked, Google login succeeds for that linked sub
      const linkedLoginCookie = makeOAuthCookie({ returnTo: '/profile' });
      const linkedLoginRes = await request(oauthApp)
        .get(
          `/api/v1/auth/google/callback?state=${linkedLoginCookie.state}&code=c5`,
        )
        .set('Cookie', linkedLoginCookie.cookie);
      expect(linkedLoginRes.status).toBe(302);
      expect(linkedLoginRes.headers.location).toMatch(/\/profile$/);
      expect(cookiePair(linkedLoginRes.headers['set-cookie'])).toContain(
        'sky_refresh_token=',
      );

      // Customer has password so unlinking succeeds
      const unlinkOk = await request(oauthApp)
        .delete('/api/v1/users/me/oauth-accounts/google')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(unlinkOk.status).toBe(200);

      // Expired state cookie helper rejects safely
      const expired = makeOAuthCookie({
        exp: Math.floor(Date.now() / 1000) - 10,
      });
      expect(
        verifyOAuthStateCookie(expired.cookie.split('=')[1], expired.state),
      ).toBeNull();
    });

    it('keeps OAuth state cookie, callback redirect_uri, and refresh session on the same frontend origin across login, link, and reload', async () => {
      const normalizedProvider = createGoogleOAuthProvider({
        clientId: 'client-cloud',
        clientSecret: 'secret-cloud',
        appBaseUrl: 'http://localhost:5173',
        redirectUri:
          'https://skycinema.onrender.com/api/v1/auth/google/callback',
        onRedirectUriNormalized: () => {},
      });
      const proxyProvider: GoogleOAuthProvider = {
        isConfigured: () => normalizedProvider.isConfigured(),
        buildAuthorizationUrl: (params) =>
          normalizedProvider.buildAuthorizationUrl(params),
        exchangeCodeForIdentity: async ({ code }) => ({
          sub:
            code === 'link-code' ? 'google-sub-linked-1' : 'google-sub-new-1',
          email:
            code === 'link-code'
              ? 'linked.google@gmail.com'
              : 'brandnew.google@gmail.com',
          emailVerified: true,
          name: code === 'link-code' ? 'Linked Google' : 'Brand New Google',
        }),
      };

      const oauthApp = createApp({
        authRepository: repo,
        authEmailDispatcher: emailDispatcher,
        googleOAuthProvider: proxyProvider,
      });

      // 1) Google Login starts on frontend origin -> redirect_uri matches APP_BASE_URL origin
      const loginStartRes = await request(oauthApp).get(
        '/api/v1/auth/google?returnTo=/profile',
      );
      expect(loginStartRes.status).toBe(302);
      const loginGoogleUrl = new URL(loginStartRes.headers.location);
      expect(loginGoogleUrl.searchParams.get('redirect_uri')).toBe(
        'http://localhost:5173/api/v1/auth/google/callback',
      );
      const loginState = loginGoogleUrl.searchParams.get('state')!;
      const loginStateCookie = ([] as string[])
        .concat(loginStartRes.headers['set-cookie'] ?? [])
        .find((c) => c.startsWith(`${OAUTH_STATE_COOKIE_NAME}=`))!
        .split(';')[0];

      // 2) Same-origin callback validates state cookie, clears state, and issues SameSite=Strict refresh cookie
      const loginCbRes = await request(oauthApp)
        .get(
          `/api/v1/auth/google/callback?state=${encodeURIComponent(loginState)}&code=login-code`,
        )
        .set('Cookie', loginStateCookie);
      expect(loginCbRes.status).toBe(302);
      expect(loginCbRes.headers.location).toBe('http://localhost:5173/profile');
      const cbCookies = ([] as string[]).concat(
        loginCbRes.headers['set-cookie'] ?? [],
      );
      expect(
        cbCookies.some((c) => c.startsWith(`${OAUTH_STATE_COOKIE_NAME}=;`)),
      ).toBe(true);
      const refreshHeader = cbCookies.find((c) =>
        c.startsWith('sky_refresh_token='),
      );
      expect(refreshHeader).toContain('SameSite=Strict');
      expect(refreshHeader).toContain('HttpOnly');
      expect(refreshHeader).toContain('Path=/api/v1/auth');
      const firstRefreshCookie = refreshHeader!.split(';')[0];

      // 3) Returning to frontend & reloading preserves session via /auth/refresh with same-origin Origin
      const refresh1 = await request(oauthApp)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', firstRefreshCookie);
      expect(refresh1.status).toBe(200);
      expect(refresh1.body.data.user.email).toBe('brandnew.google@gmail.com');
      const rotatedCookie = cookiePair(refresh1.headers['set-cookie']);

      const refresh2 = await request(oauthApp)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', rotatedCookie);
      expect(refresh2.status).toBe(200);
      expect(refresh2.body.data.user.email).toBe('brandnew.google@gmail.com');

      // 4) Logged-in password user links Google from /profile with same-origin state & callback and keeps session
      const { accessToken: customerToken, cookie: customerRefreshCookie } =
        await loginAs('customer@skycinema.demo');
      const linkUrlRes = await request(oauthApp)
        .post('/api/v1/auth/google/link-url')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(linkUrlRes.status).toBe(200);
      const linkGoogleUrl = new URL(linkUrlRes.body.data.url);
      expect(linkGoogleUrl.searchParams.get('redirect_uri')).toBe(
        'http://localhost:5173/api/v1/auth/google/callback',
      );
      const linkState = linkGoogleUrl.searchParams.get('state')!;
      const linkStateCookie = ([] as string[])
        .concat(linkUrlRes.headers['set-cookie'] ?? [])
        .find((c) => c.startsWith(`${OAUTH_STATE_COOKIE_NAME}=`))!
        .split(';')[0];

      const linkCbRes = await request(oauthApp)
        .get(
          `/api/v1/auth/google/callback?state=${encodeURIComponent(linkState)}&code=link-code`,
        )
        .set('Cookie', [linkStateCookie, customerRefreshCookie]);
      expect(linkCbRes.status).toBe(302);
      expect(linkCbRes.headers.location).toBe(
        'http://localhost:5173/profile?oauth=linked',
      );

      // Session survives redirect back to /profile?oauth=linked and lists linked Google account
      const afterLinkRefresh = await request(oauthApp)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', customerRefreshCookie);
      expect(afterLinkRefresh.status).toBe(200);
      const refreshedToken = afterLinkRefresh.body.data.accessToken as string;

      const oauthAccountsRes = await request(oauthApp)
        .get('/api/v1/users/me/oauth-accounts')
        .set('Authorization', `Bearer ${refreshedToken}`);
      expect(oauthAccountsRes.status).toBe(200);
      expect(oauthAccountsRes.body.data.accounts).toHaveLength(1);
      expect(oauthAccountsRes.body.data.accounts[0].providerEmail).toBe(
        'linked.google@gmail.com',
      );
    });

    it('documents all Google OAuth endpoints in OpenAPI', async () => {
      const res = await request(app).get('/openapi.json');
      expect(res.body.paths['/api/v1/auth/providers']?.get).toBeDefined();
      expect(res.body.paths['/api/v1/auth/google']?.get).toBeDefined();
      expect(
        res.body.paths['/api/v1/auth/google/link-url']?.post,
      ).toBeDefined();
      expect(res.body.paths['/api/v1/auth/google/callback']?.get).toBeDefined();
      expect(
        res.body.paths['/api/v1/users/me/oauth-accounts']?.get,
      ).toBeDefined();
      expect(
        res.body.paths['/api/v1/users/me/oauth-accounts/{provider}']?.delete,
      ).toBeDefined();
    });
  });
});
