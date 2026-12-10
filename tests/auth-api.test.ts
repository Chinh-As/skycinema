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
  type AuthRepository,
  type CreateUserInput,
  type UserRecord,
} from '../services/core/src/modules/auth';

class InMemoryAuthRepository implements AuthRepository {
  private readonly users = new Map<string, UserRecord>();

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
    it('publishes register, login, me endpoints and bearerAuth scheme', async () => {
      const res = await request(app).get('/openapi.json');
      expect(res.status).toBe(200);
      expect(res.body.components.securitySchemes.bearerAuth).toBeDefined();
      expect(res.body.paths['/api/v1/auth/register']?.post).toBeDefined();
      expect(res.body.paths['/api/v1/auth/login']?.post).toBeDefined();
      expect(res.body.paths['/api/v1/auth/me']?.get).toBeDefined();
    });
  });
});
