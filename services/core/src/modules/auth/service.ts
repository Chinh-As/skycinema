import { createHash, randomBytes, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import type {
  AuthUser,
  ChangePasswordRequest,
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
} from '@skycinema/contracts';
import { env } from '../../config';
import { signAccessToken } from './jwt';
import {
  DuplicateEmailError,
  toAuthUser,
  type AuthRepository,
} from './repository';

const BCRYPT_SALT_ROUNDS = 10;
const DUMMY_PASSWORD_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

export function hashOpaqueToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function generateOpaqueToken(): string {
  return randomBytes(32).toString('base64url');
}

export class AuthHttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = 'AuthHttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface AuthServiceOptions {
  emailVerificationRequired?: boolean;
  appPublicUrl?: string;
  refreshTokenTtlSeconds?: number;
}

export interface RequestMeta {
  userAgent?: string | null;
  ipAddress?: string | null;
}

export function createAuthService(
  repo: AuthRepository,
  options: AuthServiceOptions = {},
) {
  const emailVerificationRequired =
    options.emailVerificationRequired ?? env.EMAIL_VERIFICATION_REQUIRED;
  const appPublicUrl = (options.appPublicUrl ?? env.APP_PUBLIC_URL).replace(
    /\/+$/,
    '',
  );
  const refreshTokenTtlSeconds =
    options.refreshTokenTtlSeconds ?? env.REFRESH_TOKEN_TTL_SECONDS;

  async function issueSession(
    user: Parameters<typeof toAuthUser>[0],
    meta?: RequestMeta,
    existingFamilyId?: string,
  ) {
    const tokenPayload = await signAccessToken({
      userId: user.id,
      role: user.role,
      cinemaIds: user.cinemaIds,
    });
    const rawRefreshToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + refreshTokenTtlSeconds * 1000);
    await repo.createRefreshToken({
      userId: user.id,
      familyId: existingFamilyId ?? randomUUID(),
      tokenHash: hashOpaqueToken(rawRefreshToken),
      expiresAt,
      userAgent: meta?.userAgent ?? null,
      ipAddress: meta?.ipAddress ?? null,
    });

    return {
      accessToken: tokenPayload.accessToken,
      expiresInSeconds: tokenPayload.expiresInSeconds,
      user: toAuthUser(user),
      refreshToken: rawRefreshToken,
      refreshExpiresAt: expiresAt,
    };
  }

  async function enqueueVerificationEmail(userId: string, email: string) {
    const rawToken = generateOpaqueToken();
    const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);
    await repo.createActionToken({
      userId,
      purpose: 'email_verification',
      tokenHash: hashOpaqueToken(rawToken),
      expiresAt,
    });
    await repo.enqueueNotification({
      idempotencyKey: `verify_email:${userId}:${hashOpaqueToken(rawToken).slice(0, 16)}`,
      templateKey: 'verify_email',
      recipientEmail: email,
      referenceType: 'user',
      referenceId: userId,
      payload: {
        verifyUrl: `${appPublicUrl}/verify-email?token=${encodeURIComponent(rawToken)}`,
        expiresAtIso: expiresAt.toISOString(),
      },
    });
  }

  return {
    async register(input: RegisterRequest): Promise<AuthUser> {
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
        const created = await repo.createUser({
          email: normalizedEmail,
          passwordHash,
          fullName: input.fullName.trim(),
          role: 'customer',
          status: emailVerificationRequired ? 'pending_verification' : 'active',
        });
        if (emailVerificationRequired) {
          await enqueueVerificationEmail(created.id, created.email);
        }
        return toAuthUser(created);
      } catch (error) {
        if (error instanceof DuplicateEmailError) {
          throw new AuthHttpError(
            409,
            'EMAIL_ALREADY_EXISTS',
            'Email đã được đăng ký',
          );
        }
        throw error;
      }
    },

    async login(input: LoginRequest, meta?: RequestMeta) {
      const normalizedEmail = input.email.trim().toLowerCase();
      const user = await repo.findByEmail(normalizedEmail);

      const passwordValid = await bcrypt.compare(
        input.password,
        user?.passwordHash ?? DUMMY_PASSWORD_HASH,
      );

      if (!user || !user.passwordHash || !passwordValid) {
        throw new AuthHttpError(
          401,
          'INVALID_CREDENTIALS',
          'Email hoặc mật khẩu không đúng',
        );
      }

      if (user.status === 'locked') {
        throw new AuthHttpError(
          403,
          'ACCOUNT_LOCKED',
          'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
        );
      }

      if (user.status === 'pending_verification') {
        throw new AuthHttpError(
          403,
          'EMAIL_NOT_VERIFIED',
          'Tài khoản chưa được xác thực email. Vui lòng kiểm tra hộp thư hoặc yêu cầu gửi lại email xác thực.',
        );
      }

      await repo.updateLastLoginAt(user.id);
      return issueSession(user, meta);
    },

    async refresh(rawRefreshToken: string | undefined, meta?: RequestMeta) {
      if (!rawRefreshToken) {
        throw new AuthHttpError(
          401,
          'REFRESH_INVALID',
          'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        );
      }

      const nextRaw = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + refreshTokenTtlSeconds * 1000);
      const rotated = await repo.rotateRefreshToken(
        hashOpaqueToken(rawRefreshToken),
        {
          tokenHash: hashOpaqueToken(nextRaw),
          expiresAt,
          userAgent: meta?.userAgent ?? null,
          ipAddress: meta?.ipAddress ?? null,
        },
      );

      if (rotated.kind === 'reuse_detected') {
        throw new AuthHttpError(
          401,
          'TOKEN_REUSE_DETECTED',
          'Phát hiện dùng lại phiên đăng nhập cũ. Toàn bộ phiên liên quan đã bị thu hồi để bảo mật.',
        );
      }
      if (rotated.kind !== 'rotated') {
        throw new AuthHttpError(
          401,
          'REFRESH_INVALID',
          'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        );
      }

      const user = await repo.findById(rotated.record.userId);
      if (!user) {
        await repo.revokeRefreshTokenFamily(
          rotated.record.familyId,
          'user_missing',
        );
        throw new AuthHttpError(
          401,
          'REFRESH_INVALID',
          'Phiên đăng nhập không hợp lệ.',
        );
      }
      if (user.status === 'locked') {
        await repo.revokeAllRefreshTokensForUser(user.id, 'account_locked');
        throw new AuthHttpError(
          401,
          'ACCOUNT_LOCKED',
          'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
        );
      }
      if (user.status === 'pending_verification') {
        throw new AuthHttpError(
          401,
          'REFRESH_INVALID',
          'Tài khoản chưa được xác thực email.',
        );
      }

      const tokenPayload = await signAccessToken({
        userId: user.id,
        role: user.role,
        cinemaIds: user.cinemaIds,
      });

      return {
        accessToken: tokenPayload.accessToken,
        expiresInSeconds: tokenPayload.expiresInSeconds,
        user: toAuthUser(user),
        refreshToken: nextRaw,
        refreshExpiresAt: expiresAt,
      };
    },

    async logout(rawRefreshToken: string | undefined): Promise<void> {
      if (!rawRefreshToken) return;
      await repo.revokeRefreshToken(hashOpaqueToken(rawRefreshToken), 'logout');
    },

    async logoutAll(userId: string): Promise<number> {
      return repo.revokeAllRefreshTokensForUser(userId, 'logout_all');
    },

    async verifyEmail(rawToken: string): Promise<void> {
      const userId = await repo.consumeActionToken(
        'email_verification',
        hashOpaqueToken(rawToken),
      );
      if (!userId) {
        throw new AuthHttpError(
          400,
          'TOKEN_INVALID_OR_EXPIRED',
          'Liên kết xác thực không hợp lệ hoặc đã hết hạn.',
        );
      }
      await repo.markEmailVerified(userId);
    },

    async resendVerification(email: string): Promise<void> {
      const normalized = email.trim().toLowerCase();
      const user = await repo.findByEmail(normalized);
      if (!user || user.status !== 'pending_verification') {
        // Timing-safe anti-enumeration response.
        await bcrypt.compare(normalized, DUMMY_PASSWORD_HASH);
        return;
      }
      await enqueueVerificationEmail(user.id, user.email);
    },

    async forgotPassword(email: string): Promise<void> {
      const normalized = email.trim().toLowerCase();
      const user = await repo.findByEmail(normalized);
      if (!user || user.status === 'locked') {
        await bcrypt.compare(normalized, DUMMY_PASSWORD_HASH);
        return;
      }
      const rawToken = generateOpaqueToken();
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
      await repo.createActionToken({
        userId: user.id,
        purpose: 'password_reset',
        tokenHash: hashOpaqueToken(rawToken),
        expiresAt,
      });
      await repo.enqueueNotification({
        idempotencyKey: `reset_password:${user.id}:${hashOpaqueToken(rawToken).slice(0, 16)}`,
        templateKey: 'reset_password',
        recipientEmail: user.email,
        referenceType: 'user',
        referenceId: user.id,
        payload: {
          resetUrl: `${appPublicUrl}/reset-password?token=${encodeURIComponent(rawToken)}`,
          expiresAtIso: expiresAt.toISOString(),
        },
      });
    },

    async resetPassword(rawToken: string, newPassword: string): Promise<void> {
      const userId = await repo.consumeActionToken(
        'password_reset',
        hashOpaqueToken(rawToken),
      );
      if (!userId) {
        throw new AuthHttpError(
          400,
          'TOKEN_INVALID_OR_EXPIRED',
          'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.',
        );
      }
      const passwordHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
      await repo.updatePassword(userId, passwordHash);
      await repo.revokeAllRefreshTokensForUser(userId, 'password_reset');
    },

    async updateProfile(
      userId: string,
      input: UpdateProfileRequest,
    ): Promise<AuthUser> {
      const updated = await repo.updateProfile(userId, {
        ...(input.fullName !== undefined
          ? { fullName: input.fullName.trim() }
          : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      });
      return toAuthUser(updated);
    },

    async changePassword(
      userId: string,
      input: ChangePasswordRequest,
      currentRefreshToken?: string,
    ): Promise<void> {
      const user = await repo.findById(userId);
      if (!user || !user.passwordHash) {
        throw new AuthHttpError(401, 'UNAUTHORIZED', 'Vui lòng đăng nhập');
      }
      const valid = await bcrypt.compare(
        input.currentPassword,
        user.passwordHash,
      );
      if (!valid) {
        throw new AuthHttpError(
          400,
          'INVALID_CURRENT_PASSWORD',
          'Mật khẩu hiện tại không đúng.',
        );
      }
      const nextHash = await bcrypt.hash(input.newPassword, BCRYPT_SALT_ROUNDS);
      await repo.updatePassword(userId, nextHash);
      await repo.revokeAllRefreshTokensForUser(
        userId,
        'password_changed',
        currentRefreshToken ? hashOpaqueToken(currentRefreshToken) : undefined,
      );
    },

    async getCurrentUser(userId: string): Promise<AuthUser> {
      const user = await repo.findById(userId);
      if (!user) {
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập không hợp lệ',
        );
      }

      if (user.status === 'locked') {
        throw new AuthHttpError(
          403,
          'ACCOUNT_LOCKED',
          'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
        );
      }

      return toAuthUser(user);
    },
  };
}
