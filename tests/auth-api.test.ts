import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import express from 'express';
import { SignJWT } from 'jose';
import knex from 'knex';
import request from 'supertest';
import { describe, it, expect, beforeEach } from 'vitest';
import type { AdminUsersQuery, UserRole } from '@skycinema/contracts';
import { createApp } from '../services/core/src/app';
import {
  DuplicateEmailError,
  createKnexAuthRepository,
  optionalAuth,
  requireAuth,
  requireCinemaScope,
  requireRole,
  verifyAccessToken,
  type AuthRepository,
  type CreateActionTokenInput,
  type CreateRefreshTokenInput,
  type CreateUserInput,
  type LiveAuthState,
  type NotificationOutboxInsert,
  type RefreshTokenRecord,
  type RotateRefreshTokenResult,
  type UpdateProfileInput,
  type UserActionTokenPurpose,
  type UserRecord,
} from '../services/core/src/modules/auth';

class InMemoryAuthRepository implements AuthRepository {
  private readonly users = new Map<string, UserRecord>();
  private readonly refreshTokens = new Map<string, RefreshTokenRecord>();
  private readonly actionTokens: Array<{
    userId: string;
    purpose: UserActionTokenPurpose;
    tokenHash: string;
    expiresAt: Date;
    usedAt: Date | null;
    revokedAt: Date | null;
  }> = [];
  readonly outbox: NotificationOutboxInsert[] = [];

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
    return this.getRawByEmail(normalizedEmail);
  }

  async findById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
  }

  async getLiveAuthState(userId: string): Promise<LiveAuthState | null> {
    const u = this.users.get(userId);
    if (!u) return null;
    return {
      userId: u.id,
      role: u.role,
      status: u.status,
      cinemaIds: [...u.cinemaIds],
    };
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
      phone: null,
      role: input.role,
      status: input.status,
      cinemaIds: [],
      emailVerifiedAt: null,
      lockedAt: null,
      lockedReason: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(record.id, record);
    return record;
  }

  async updateLastLoginAt(userId: string): Promise<void> {
    const existing = this.users.get(userId);
    if (existing) {
      const now = new Date();
      existing.lastLoginAt = now;
      existing.updatedAt = now;
    }
  }

  async updateProfile(
    userId: string,
    input: UpdateProfileInput,
  ): Promise<UserRecord> {
    const existing = this.users.get(userId);
    if (!existing) throw new Error('not found');
    if (input.fullName !== undefined) existing.fullName = input.fullName;
    if (input.phone !== undefined) existing.phone = input.phone;
    existing.updatedAt = new Date();
    return { ...existing };
  }

  async updatePassword(userId: string, passwordHash: string): Promise<void> {
    const existing = this.users.get(userId);
    if (existing) {
      existing.passwordHash = passwordHash;
      existing.updatedAt = new Date();
    }
  }

  async markEmailVerified(userId: string): Promise<void> {
    const existing = this.users.get(userId);
    if (existing) {
      existing.emailVerifiedAt = new Date();
      if (existing.status === 'pending_verification') {
        existing.status = 'active';
      }
      existing.updatedAt = new Date();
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
    this.refreshTokens.set(record.tokenHash, record);
    return record;
  }

  async findRefreshTokenByHash(
    tokenHash: string,
  ): Promise<RefreshTokenRecord | null> {
    return this.refreshTokens.get(tokenHash) ?? null;
  }

  async rotateRefreshToken(
    currentTokenHash: string,
    nextToken: Omit<CreateRefreshTokenInput, 'userId' | 'familyId'>,
  ): Promise<RotateRefreshTokenResult> {
    const current = this.refreshTokens.get(currentTokenHash);
    if (!current) return { kind: 'not_found' };
    if (current.revokedAt) {
      await this.revokeRefreshTokenFamily(current.familyId, 'reuse_detected');
      return { kind: 'reuse_detected', familyId: current.familyId };
    }
    if (current.expiresAt.getTime() <= Date.now()) {
      current.revokedAt = new Date();
      current.revokedReason = 'expired';
      return { kind: 'expired' };
    }
    const created = await this.createRefreshToken({
      userId: current.userId,
      familyId: current.familyId,
      ...nextToken,
    });
    current.revokedAt = new Date();
    current.revokedReason = 'rotated';
    current.replacedByTokenId = created.id;
    return { kind: 'rotated', record: created };
  }

  async revokeRefreshToken(
    tokenHash: string,
    reason: string,
  ): Promise<boolean> {
    const token = this.refreshTokens.get(tokenHash);
    if (!token || token.revokedAt) return false;
    token.revokedAt = new Date();
    token.revokedReason = reason;
    return true;
  }

  async revokeRefreshTokenFamily(
    familyId: string,
    reason: string,
  ): Promise<number> {
    let count = 0;
    for (const token of this.refreshTokens.values()) {
      if (token.familyId === familyId && !token.revokedAt) {
        token.revokedAt = new Date();
        token.revokedReason = reason;
        count += 1;
      }
    }
    return count;
  }

  async revokeAllRefreshTokensForUser(
    userId: string,
    reason: string,
    exceptTokenHash?: string,
  ): Promise<number> {
    let count = 0;
    for (const token of this.refreshTokens.values()) {
      if (
        token.userId === userId &&
        !token.revokedAt &&
        token.tokenHash !== exceptTokenHash
      ) {
        token.revokedAt = new Date();
        token.revokedReason = reason;
        count += 1;
      }
    }
    return count;
  }

  async createActionToken(input: CreateActionTokenInput): Promise<void> {
    for (const t of this.actionTokens) {
      if (
        t.userId === input.userId &&
        t.purpose === input.purpose &&
        !t.usedAt &&
        !t.revokedAt
      ) {
        t.revokedAt = new Date();
      }
    }
    this.actionTokens.push({
      userId: input.userId,
      purpose: input.purpose,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      usedAt: null,
      revokedAt: null,
    });
  }

  async consumeActionToken(
    purpose: UserActionTokenPurpose,
    tokenHash: string,
  ): Promise<string | null> {
    const row = this.actionTokens.find(
      (t) =>
        t.purpose === purpose &&
        t.tokenHash === tokenHash &&
        !t.usedAt &&
        !t.revokedAt &&
        t.expiresAt.getTime() > Date.now(),
    );
    if (!row) return null;
    row.usedAt = new Date();
    return row.userId;
  }

  async enqueueNotification(entry: NotificationOutboxInsert): Promise<void> {
    if (
      this.outbox.some((item) => item.idempotencyKey === entry.idempotencyKey)
    ) {
      return;
    }
    this.outbox.push(entry);
  }

  async listUsers(
    query: AdminUsersQuery,
  ): Promise<{ users: UserRecord[]; total: number }> {
    let items = [...this.users.values()];
    if (query.role) items = items.filter((u) => u.role === query.role);
    if (query.status) items = items.filter((u) => u.status === query.status);
    if (query.search) {
      const s = query.search.toLowerCase();
      items = items.filter(
        (u) =>
          u.email.toLowerCase().includes(s) ||
          u.fullName.toLowerCase().includes(s),
      );
    }
    const total = items.length;
    const size = query.pageSize ?? 20;
    const start = (query.page - 1) * size;
    return { users: items.slice(start, start + size), total };
  }

  async updateUserRoleAndCinemas(
    userId: string,
    role: UserRole,
    cinemaIds: string[],
  ): Promise<UserRecord | null> {
    const u = this.users.get(userId);
    if (!u) return null;
    u.role = role;
    u.cinemaIds = [...new Set(cinemaIds)];
    u.updatedAt = new Date();
    return { ...u };
  }

  async updateUserStatus(
    userId: string,
    status: 'active' | 'locked',
    reason?: string | null,
  ): Promise<UserRecord | null> {
    const u = this.users.get(userId);
    if (!u) return null;
    u.status = status;
    u.lockedAt = status === 'locked' ? new Date() : null;
    u.lockedReason = status === 'locked' ? (reason ?? null) : null;
    if (status === 'locked') {
      await this.revokeAllRefreshTokensForUser(userId, 'account_locked');
    }
    return { ...u };
  }
}

const ASSIGNED_CINEMA_ID = '00000000-0000-4000-8000-000000000401';
const OTHER_CINEMA_ID = '00000000-0000-4000-8000-000000000402';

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
      id: '00000000-0000-4000-8000-000000000001',
      email: 'admin@skycinema.demo',
      fullName: 'Admin Demo',
      role: 'admin',
    }),
  );
  repo.seed(
    makeUser({
      id: '00000000-0000-4000-8000-000000000002',
      email: 'manager@skycinema.demo',
      fullName: 'Manager Demo',
      role: 'manager',
      cinemaIds: [ASSIGNED_CINEMA_ID],
    }),
  );
  repo.seed(
    makeUser({
      id: '00000000-0000-4000-8000-000000000003',
      email: 'staff@skycinema.demo',
      fullName: 'Staff Demo',
      role: 'staff',
      cinemaIds: [ASSIGNED_CINEMA_ID],
    }),
  );
  repo.seed(
    makeUser({
      id: '00000000-0000-4000-8000-000000000004',
      email: 'customer@skycinema.demo',
      fullName: 'Customer Demo',
      role: 'customer',
    }),
  );
  repo.seed(
    makeUser({
      id: '00000000-0000-4000-8000-000000000005',
      email: 'locked@skycinema.demo',
      status: 'locked',
      lockedAt: now,
      lockedReason: 'Vi phạm quy định',
    }),
  );
  repo.seed(
    makeUser({
      id: '00000000-0000-4000-8000-000000000006',
      email: 'pending@skycinema.demo',
      status: 'pending_verification',
      emailVerifiedAt: null,
    }),
  );

  return repo;
}

describe('Core Auth API, JWT & RBAC middleware', () => {
  let repo: InMemoryAuthRepository;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    repo = await makeSeededRepo();
    app = createApp({ authRepository: repo });
  });

  describe('POST /api/v1/auth/register', () => {
    it('creates a new customer account with bcrypt-hashed password', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Nguyễn Lê Đức Nhật',
        email: 'NewUser@Example.COM',
        password: 'Password123',
      });

      expect(res.status).toBe(201);
      expect(res.body.data.email).toBe('newuser@example.com');
      expect(res.body.data.role).toBe('customer');
      expect(res.body.data.status).toBe('active');
      expect(res.body.data.passwordHash).toBeUndefined();

      const stored = repo.getRawByEmail('newuser@example.com');
      expect(stored?.passwordHash).toBeTruthy();
      expect(stored?.passwordHash).not.toBe('Password123');
      expect(await bcrypt.compare('Password123', stored!.passwordHash!)).toBe(
        true,
      );
    });

    it('rejects invalid input and Unicode password exceeding 72 UTF-8 bytes', async () => {
      const resWeak = await request(app).post('/api/v1/auth/register').send({
        fullName: 'A',
        email: 'not-an-email',
        password: 'weak',
      });
      expect(resWeak.status).toBe(400);
      expect(resWeak.body.error.code).toBe('VALIDATION_ERROR');

      const resOverBytes = await request(app)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Nguyễn Văn A',
          email: 'unicode@example.com',
          password: 'Aa1' + 'ế'.repeat(24),
        });
      expect(resOverBytes.status).toBe(400);
      expect(resOverBytes.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('rejects duplicate email case-insensitively with 409', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        fullName: 'Customer Duplicate',
        email: 'CUSTOMER@skycinema.demo',
        password: 'Password123',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('returns JWT access token and user profile on valid credentials', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'MANAGER@skycinema.demo',
        password: 'SkyCinema@2026',
      });

      expect(res.status).toBe(200);
      expect(res.body.data.accessToken).toBeTypeOf('string');
      expect(res.body.data.expiresInSeconds).toBe(900);
      expect(res.body.data.user.role).toBe('manager');
      expect(res.body.data.user.cinemaIds).toEqual([ASSIGNED_CINEMA_ID]);

      const verified = await verifyAccessToken(res.body.data.accessToken);
      expect(verified).toEqual({
        userId: '00000000-0000-4000-8000-000000000002',
        role: 'manager',
        cinemaIds: [ASSIGNED_CINEMA_ID],
      });
    });

    it('rejects wrong password and non-existent email with 401', async () => {
      const wrongPass = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@skycinema.demo',
        password: 'WrongPassword123',
      });
      expect(wrongPass.status).toBe(401);
      expect(wrongPass.body.error.code).toBe('INVALID_CREDENTIALS');

      const missingUser = await request(app).post('/api/v1/auth/login').send({
        email: 'nobody@skycinema.demo',
        password: 'SkyCinema@2026',
      });
      expect(missingUser.status).toBe(401);
      expect(missingUser.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('rejects locked and pending_verification accounts with 403', async () => {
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

  describe('GET /api/v1/auth/me', () => {
    it('returns authenticated user profile for valid Bearer token', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@skycinema.demo',
        password: 'SkyCinema@2026',
      });
      const token = loginRes.body.data.accessToken as string;

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.email).toBe('customer@skycinema.demo');
      expect(meRes.body.data.role).toBe('customer');
    });

    it('rejects missing, malformed, wrong-secret, and expired tokens with 401', async () => {
      const missingRes = await request(app).get('/api/v1/auth/me');
      expect(missingRes.status).toBe(401);
      expect(missingRes.body.error.code).toBe('UNAUTHORIZED');

      const malformedRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', 'Basic abc123');
      expect(malformedRes.status).toBe(401);

      const wrongSecretToken = await new SignJWT({
        role: 'customer',
        cinemaIds: [],
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('skycinema-core')
        .setAudience('skycinema-web')
        .setSubject('00000000-0000-4000-8000-000000000004')
        .setExpirationTime('5m')
        .sign(
          new TextEncoder().encode(
            'another-wrong-secret-key-at-least-32-chars',
          ),
        );

      const wrongSecretRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${wrongSecretToken}`);
      expect(wrongSecretRes.status).toBe(401);

      const expiredToken = await new SignJWT({
        role: 'customer',
        cinemaIds: [],
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('skycinema-core')
        .setAudience('skycinema-web')
        .setSubject('00000000-0000-4000-8000-000000000004')
        .setExpirationTime('-5s')
        .sign(
          new TextEncoder().encode('test-jwt-access-secret-at-least-32-bytes'),
        );

      const expiredRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(expiredRes.status).toBe(401);

      const tokenWithoutExp = await new SignJWT({
        role: 'customer',
        cinemaIds: [],
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuer('skycinema-core')
        .setAudience('skycinema-web')
        .setSubject('00000000-0000-4000-8000-000000000004')
        .setIssuedAt()
        .sign(
          new TextEncoder().encode('test-jwt-access-secret-at-least-32-bytes'),
        );

      await expect(verifyAccessToken(tokenWithoutExp)).rejects.toThrow();

      const missingExpRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${tokenWithoutExp}`);
      expect(missingExpRes.status).toBe(401);
      expect(missingExpRes.body.error.code).toBe('UNAUTHORIZED');
    });

    it('rejects /me with 403 if account becomes locked after token issuance', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@skycinema.demo',
        password: 'SkyCinema@2026',
      });
      const token = loginRes.body.data.accessToken as string;

      const user = repo.getRawByEmail('customer@skycinema.demo');
      user!.status = 'locked';

      const meRes = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(meRes.status).toBe(403);
      expect(meRes.body.error.code).toBe('ACCOUNT_LOCKED');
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

    async function loginAs(email: string): Promise<string> {
      const res = await request(app).post('/api/v1/auth/login').send({
        email,
        password: 'SkyCinema@2026',
      });
      return res.body.data.accessToken as string;
    }

    it('supports guest and authenticated users in optionalAuth', async () => {
      const protectedApp = buildProtectedTestApp();
      const guestRes = await request(protectedApp).get('/optional');
      expect(guestRes.status).toBe(200);
      expect(guestRes.body.auth).toBeNull();

      const customerToken = await loginAs('customer@skycinema.demo');
      const authRes = await request(protectedApp)
        .get('/optional')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(authRes.status).toBe(200);
      expect(authRes.body.auth.role).toBe('customer');

      const badRes = await request(protectedApp)
        .get('/optional')
        .set('Authorization', 'Bearer invalid-token');
      expect(badRes.status).toBe(401);
    });

    it('enforces requireRole properly', async () => {
      const protectedApp = buildProtectedTestApp();
      const customerToken = await loginAs('customer@skycinema.demo');
      const staffToken = await loginAs('staff@skycinema.demo');
      const managerToken = await loginAs('manager@skycinema.demo');

      const noAuth = await request(protectedApp).get('/admin-or-manager');
      expect(noAuth.status).toBe(401);

      const customerRes = await request(protectedApp)
        .get('/admin-or-manager')
        .set('Authorization', `Bearer ${customerToken}`);
      expect(customerRes.status).toBe(403);

      const staffRes = await request(protectedApp)
        .get('/admin-or-manager')
        .set('Authorization', `Bearer ${staffToken}`);
      expect(staffRes.status).toBe(403);

      const managerRes = await request(protectedApp)
        .get('/admin-or-manager')
        .set('Authorization', `Bearer ${managerToken}`);
      expect(managerRes.status).toBe(200);
      expect(managerRes.body.role).toBe('manager');
    });

    it('enforces requireCinemaScope for staff/manager while allowing admin', async () => {
      const protectedApp = buildProtectedTestApp();
      const staffToken = await loginAs('staff@skycinema.demo');
      const adminToken = await loginAs('admin@skycinema.demo');

      const assignedOk = await request(protectedApp)
        .post(`/cinemas/${ASSIGNED_CINEMA_ID}/check-in`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(assignedOk.status).toBe(200);

      const unassignedBlocked = await request(protectedApp)
        .post(`/cinemas/${OTHER_CINEMA_ID}/check-in`)
        .set('Authorization', `Bearer ${staffToken}`);
      expect(unassignedBlocked.status).toBe(403);

      const adminAnyCinema = await request(protectedApp)
        .post(`/cinemas/${OTHER_CINEMA_ID}/check-in`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminAnyCinema.status).toBe(200);
    });
  });

  describe('OpenAPI / Swagger documentation', () => {
    it('publishes register, login, me, and lifecycle endpoints and bearerAuth scheme', async () => {
      const res = await request(app).get('/openapi.json');
      expect(res.status).toBe(200);
      expect(res.body.components.securitySchemes.bearerAuth).toBeDefined();
      expect(res.body.paths['/api/v1/auth/register']?.post).toBeDefined();
      expect(res.body.paths['/api/v1/auth/login']?.post).toBeDefined();
      expect(res.body.paths['/api/v1/auth/refresh']?.post).toBeDefined();
      expect(res.body.paths['/api/v1/auth/logout']?.post).toBeDefined();
      expect(res.body.paths['/api/v1/auth/logout-all']?.post).toBeDefined();
      expect(res.body.paths['/api/v1/auth/verify-email']?.post).toBeDefined();
      expect(
        res.body.paths['/api/v1/auth/forgot-password']?.post,
      ).toBeDefined();
      expect(res.body.paths['/api/v1/auth/reset-password']?.post).toBeDefined();
      expect(res.body.paths['/api/v1/auth/profile']?.patch).toBeDefined();
      expect(
        res.body.paths['/api/v1/auth/change-password']?.post,
      ).toBeDefined();
      expect(res.body.paths['/api/v1/auth/me']?.get).toBeDefined();
    });
  });

  describe('Auth lifecycle & 0-second live revocation (T021)', () => {
    const extractRefreshCookie = (res: request.Response): string => {
      const header = res.headers['set-cookie'];
      const list = Array.isArray(header) ? header : header ? [header] : [];
      const found = list.find((c) => c.startsWith('sky_refresh='));
      expect(found).toBeTruthy();
      return found!.split(';')[0]!;
    };

    it('rotates refresh cookies and revokes the entire token family on reuse', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@skycinema.demo',
        password: 'SkyCinema@2026',
      });
      expect(loginRes.status).toBe(200);
      const cookie1 = extractRefreshCookie(loginRes);

      const refresh1 = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookie1);
      expect(refresh1.status).toBe(200);
      const cookie2 = extractRefreshCookie(refresh1);
      expect(cookie2).not.toBe(cookie1);

      const reuse = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookie1);
      expect(reuse.status).toBe(401);
      expect(reuse.body.error.code).toBe('TOKEN_REUSE_DETECTED');

      const afterReuse = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookie2);
      expect(afterReuse.status).toBe(401);
    });

    it('blocks pending_verification login until verified and supports resend + email verification', async () => {
      const verifyApp = createApp({
        authRepository: repo,
        authOptions: {
          emailVerificationRequired: true,
          appPublicUrl: 'https://skycinema.test',
        },
      });
      const regRes = await request(verifyApp)
        .post('/api/v1/auth/register')
        .send({
          fullName: 'Khách Mới',
          email: 'verify-me@skycinema.vn',
          password: 'Password@2026',
        });
      expect(regRes.status).toBe(201);
      expect(regRes.body.data.status).toBe('pending_verification');

      const blockedLogin = await request(verifyApp)
        .post('/api/v1/auth/login')
        .send({
          email: 'verify-me@skycinema.vn',
          password: 'Password@2026',
        });
      expect(blockedLogin.status).toBe(403);
      expect(blockedLogin.body.error.code).toBe('EMAIL_NOT_VERIFIED');

      const mail = repo.outbox.find((m) => m.templateKey === 'verify_email');
      expect(mail).toBeDefined();
      const verifyUrl = new URL(String(mail!.payload.verifyUrl));
      const token = verifyUrl.searchParams.get('token')!;

      const verifyRes = await request(verifyApp)
        .post('/api/v1/auth/verify-email')
        .send({ token });
      expect(verifyRes.status).toBe(200);
      expect(verifyRes.body.data.verified).toBe(true);

      const loginOk = await request(verifyApp).post('/api/v1/auth/login').send({
        email: 'verify-me@skycinema.vn',
        password: 'Password@2026',
      });
      expect(loginOk.status).toBe(200);
    });

    it('handles anti-enumeration forgot-password, reset-password, profile update, change-password, and logout-all', async () => {
      const unknownForgot = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'does-not-exist@skycinema.vn' });
      expect(unknownForgot.status).toBe(200);
      expect(unknownForgot.body.data.accepted).toBe(true);

      const knownForgot = await request(app)
        .post('/api/v1/auth/forgot-password')
        .send({ email: 'customer@skycinema.demo' });
      expect(knownForgot.status).toBe(200);
      expect(knownForgot.body.data.accepted).toBe(true);
      const resetMail = repo.outbox.find(
        (m) => m.templateKey === 'reset_password',
      );
      const resetToken = new URL(
        String(resetMail!.payload.resetUrl),
      ).searchParams.get('token')!;

      const resetRes = await request(app)
        .post('/api/v1/auth/reset-password')
        .send({ token: resetToken, newPassword: 'NewPassword@2026' });
      expect(resetRes.status).toBe(200);

      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@skycinema.demo',
        password: 'NewPassword@2026',
      });
      expect(loginRes.status).toBe(200);
      const accessToken = loginRes.body.data.accessToken as string;
      const cookie = extractRefreshCookie(loginRes);

      const profileRes = await request(app)
        .patch('/api/v1/auth/profile')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ fullName: 'Tên Đã Đổi', phone: '0901234567' });
      expect(profileRes.status).toBe(200);
      expect(profileRes.body.data.user.fullName).toBe('Tên Đã Đổi');

      const changeRes = await request(app)
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${accessToken}`)
        .set('Cookie', cookie)
        .send({
          currentPassword: 'NewPassword@2026',
          newPassword: 'FinalPassword@2026',
        });
      expect(changeRes.status).toBe(200);

      const logoutAll = await request(app)
        .post('/api/v1/auth/logout-all')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(logoutAll.status).toBe(200);
      expect(logoutAll.body.data.revokedSessions).toBeGreaterThanOrEqual(1);
    });

    it('immediately revokes access on the next protected request when account is locked (0s grace window)', async () => {
      const loginRes = await request(app).post('/api/v1/auth/login').send({
        email: 'customer@skycinema.demo',
        password: 'SkyCinema@2026',
      });
      const token = loginRes.body.data.accessToken as string;
      const userId = loginRes.body.data.user.id as string;

      expect(
        (
          await request(app)
            .get('/api/v1/auth/me')
            .set('Authorization', `Bearer ${token}`)
        ).status,
      ).toBe(200);

      await repo.updateUserStatus(userId, 'locked', 'fraud_suspected');

      const afterLock = await request(app)
        .get('/api/v1/auth/me')
        .set('Authorization', `Bearer ${token}`);
      expect(afterLock.status).toBe(403);
      expect(afterLock.body.error.code).toBe('ACCOUNT_LOCKED');
    });
  });

  const pgUrl = process.env.CORE_TEST_DATABASE_URL?.trim();
  const requirePg = process.env.REQUIRE_PG_TESTS === '1';

  describe.skipIf(!pgUrl && !requirePg)(
    'Auth repository live PostgreSQL round-trip (T021)',
    () => {
      it('persists refresh rotation, reuse detection, action tokens, and outbox in PG', async () => {
        if (!pgUrl) {
          throw new Error(
            'CORE_TEST_DATABASE_URL is required for PG auth test',
          );
        }
        const db = knex({ client: 'pg', connection: pgUrl });
        await db.migrate.latest({ directory: 'services/core/migrations' });
        await db('roles')
          .insert([
            {
              code: 'customer',
              name: 'Khách hàng',
              description: 'Customer role',
            },
          ])
          .onConflict('code')
          .ignore();
        const pgRepo = createKnexAuthRepository(db);
        const pgApp = createApp({
          database: db,
          authRepository: pgRepo,
          authOptions: {
            emailVerificationRequired: true,
            appPublicUrl: 'https://skycinema.test',
          },
        });
        const email = `pg-auth-${randomUUID()}@skycinema.test`;
        try {
          const reg = await request(pgApp).post('/api/v1/auth/register').send({
            fullName: 'PG Auth User',
            email,
            password: 'Password@2026',
          });
          expect(reg.status).toBe(201);
          const userId = reg.body.data.id as string;

          const outboxRow = await db('core_notification_outbox')
            .where({ reference_id: userId, template_key: 'verify_email' })
            .first();
          expect(outboxRow).toBeDefined();
          const verifyToken = new URL(
            String(outboxRow.payload.verifyUrl),
          ).searchParams.get('token')!;

          expect(
            (
              await request(pgApp)
                .post('/api/v1/auth/verify-email')
                .send({ token: verifyToken })
            ).status,
          ).toBe(200);

          const login = await request(pgApp).post('/api/v1/auth/login').send({
            email,
            password: 'Password@2026',
          });
          expect(login.status).toBe(200);
          const cookieHeader = login.headers['set-cookie'];
          const refreshCookie = (
            Array.isArray(cookieHeader) ? cookieHeader : [cookieHeader]
          )
            .find((c) => c?.startsWith('sky_refresh='))!
            .split(';')[0]!;

          const refreshRes = await request(pgApp)
            .post('/api/v1/auth/refresh')
            .set('Cookie', refreshCookie);
          expect(refreshRes.status).toBe(200);

          const reuseRes = await request(pgApp)
            .post('/api/v1/auth/refresh')
            .set('Cookie', refreshCookie);
          expect(reuseRes.status).toBe(401);
          expect(reuseRes.body.error.code).toBe('TOKEN_REUSE_DETECTED');
        } finally {
          await db('core_notification_outbox')
            .where({ recipient_email: email })
            .del();
          await db('users').whereRaw('LOWER(email) = ?', [email]).del();
          await db.destroy();
        }
      });
    },
  );
});
