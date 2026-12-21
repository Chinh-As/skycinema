import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import type {
  AuthUser,
  ChangePasswordRequest,
  LoginRequest,
  OAuthAccount,
  OAuthProvider,
  RegisterRequest,
  UpdateProfileRequest,
} from '@skycinema/contracts';
import { env } from '../../config';
import {
  EmailDeliveryError,
  type AuthEmailDispatcher,
} from './email-dispatcher';
import { signAccessToken } from './jwt';
import {
  DuplicateEmailError,
  OAuthAccountConflictError,
  toAuthUser,
  type AuthRepository,
} from './repository';
import { generateOpaqueToken, hashOpaqueToken } from './tokens';
import type { GoogleIdentity, UserRecord } from './types';

const BCRYPT_SALT_ROUNDS = 10;
// Pre-computed valid bcrypt hash used to keep timing consistent when email is missing.
const DUMMY_PASSWORD_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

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

export type SessionMetadata = {
  userAgent: string | null;
  ipAddress: string | null;
};

export type LoginSessionResult = {
  accessToken: string;
  expiresInSeconds: number;
  user: AuthUser;
  refreshToken: string;
  refreshTtlSeconds: number;
};

function addSeconds(date: Date, seconds: number): Date {
  return new Date(date.getTime() + seconds * 1000);
}

function buildFrontendActionUrl(path: string, rawToken: string): string {
  const base = env.APP_BASE_URL.replace(/\/$/, '');
  return `${base}${path}?token=${encodeURIComponent(rawToken)}`;
}

function isDefinitelyNotSent(error: unknown): boolean {
  return (
    error instanceof EmailDeliveryError && error.deliveryUncertain === false
  );
}

function toEmailHttpError(
  error: unknown,
  fallbackMessage: string,
): AuthHttpError {
  if (error instanceof EmailDeliveryError) {
    return new AuthHttpError(error.status, error.code, error.message);
  }
  return new AuthHttpError(502, 'EMAIL_DELIVERY_UNCERTAIN', fallbackMessage);
}

export function createAuthService(
  repo: AuthRepository,
  emailDispatcher: AuthEmailDispatcher,
) {
  async function createSessionForUser(
    user: UserRecord,
    meta: SessionMetadata,
  ): Promise<LoginSessionResult> {
    await repo.updateLastLoginAt(user.id);
    const tokenPayload = await signAccessToken({
      userId: user.id,
      role: user.role,
      cinemaIds: user.cinemaIds,
    });

    const refreshToken = generateOpaqueToken();
    const refreshTtlSeconds = env.REFRESH_TOKEN_TTL_SECONDS;
    await repo.createRefreshToken({
      userId: user.id,
      familyId: randomUUID(),
      tokenHash: hashOpaqueToken(refreshToken),
      expiresAt: addSeconds(new Date(), refreshTtlSeconds),
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    });

    return {
      accessToken: tokenPayload.accessToken,
      expiresInSeconds: tokenPayload.expiresInSeconds,
      user: toAuthUser(user),
      refreshToken,
      refreshTtlSeconds,
    };
  }

  async function issueEmailVerification(user: {
    id: string;
    email: string;
    fullName: string;
  }): Promise<void> {
    await repo.revokeActiveActionTokens(user.id, 'email_verification');
    const rawToken = generateOpaqueToken();
    const expiresAt = addSeconds(new Date(), env.EMAIL_VERIFY_TTL_SECONDS);
    const actionToken = await repo.createActionToken({
      userId: user.id,
      purpose: 'email_verification',
      tokenHash: hashOpaqueToken(rawToken),
      expiresAt,
    });

    await emailDispatcher.sendVerificationEmail({
      userId: user.id,
      idempotencyKey: `verify_${actionToken.id}`,
      to: user.email,
      fullName: user.fullName,
      verifyUrl: buildFrontendActionUrl('/verify-email', rawToken),
      expiresAt,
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

      let created;
      try {
        created = await repo.createUser({
          email: normalizedEmail,
          passwordHash,
          fullName: input.fullName.trim(),
          role: 'customer',
          status: 'pending_verification',
          emailVerifiedAt: null,
        });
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

      try {
        await issueEmailVerification(created);
      } catch (error) {
        if (isDefinitelyNotSent(error)) {
          await repo.deleteUnverifiedUser(created.id);
        }
        throw toEmailHttpError(
          error,
          'Chưa xác nhận được trạng thái gửi email. Vui lòng kiểm tra hộp thư hoặc dùng chức năng gửi lại email xác thực.',
        );
      }
      return toAuthUser(created);
    },

    async verifyEmail(rawToken: string): Promise<{ message: string }> {
      const tokenRecord = await repo.findActionTokenByHash(
        hashOpaqueToken(rawToken),
        'email_verification',
      );
      const now = new Date();
      if (
        !tokenRecord ||
        tokenRecord.usedAt !== null ||
        tokenRecord.revokedAt !== null ||
        tokenRecord.expiresAt <= now
      ) {
        throw new AuthHttpError(
          400,
          'INVALID_OR_EXPIRED_TOKEN',
          'Liên kết xác thực email không hợp lệ hoặc đã hết hạn',
        );
      }

      const user = await repo.findById(tokenRecord.userId);
      if (!user) {
        throw new AuthHttpError(
          400,
          'INVALID_OR_EXPIRED_TOKEN',
          'Liên kết xác thực email không hợp lệ hoặc đã hết hạn',
        );
      }
      if (user.status === 'locked') {
        throw new AuthHttpError(
          403,
          'ACCOUNT_LOCKED',
          'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
        );
      }

      const consumed = await repo.consumeEmailVerificationToken(
        tokenRecord.id,
        tokenRecord.userId,
      );
      if (!consumed) {
        throw new AuthHttpError(
          400,
          'INVALID_OR_EXPIRED_TOKEN',
          'Liên kết xác thực email không hợp lệ hoặc đã hết hạn',
        );
      }

      return {
        message: 'Xác thực email thành công. Bạn có thể đăng nhập ngay.',
      };
    },

    async resendVerification(email: string): Promise<{ message: string }> {
      const genericMessage =
        'Nếu tài khoản đang chờ xác thực, hệ thống đã gửi lại email hướng dẫn.';
      const normalizedEmail = email.trim().toLowerCase();
      const user = await repo.findByEmail(normalizedEmail);

      if (!user || user.status !== 'pending_verification') {
        return { message: genericMessage };
      }

      try {
        await issueEmailVerification(user);
      } catch (error) {
        if (isDefinitelyNotSent(error)) {
          await repo.revokeActiveActionTokens(user.id, 'email_verification');
        }
        throw toEmailHttpError(
          error,
          'Chưa xác nhận được trạng thái gửi email. Vui lòng kiểm tra hộp thư hoặc thử gửi lại sau.',
        );
      }
      return { message: genericMessage };
    },

    async login(
      input: LoginRequest,
      meta: SessionMetadata,
    ): Promise<LoginSessionResult> {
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
          'Vui lòng xác thực email trước khi đăng nhập',
        );
      }

      return createSessionForUser(user, meta);
    },

    async refresh(
      rawRefreshToken: string | undefined,
      meta: SessionMetadata,
    ): Promise<LoginSessionResult> {
      if (!rawRefreshToken) {
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập không tồn tại hoặc đã hết hạn',
        );
      }

      const tokenRecord = await repo.findRefreshTokenByHash(
        hashOpaqueToken(rawRefreshToken),
      );
      if (!tokenRecord) {
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập không hợp lệ',
        );
      }

      if (tokenRecord.revokedAt !== null) {
        await repo.revokeRefreshTokenFamily(
          tokenRecord.familyId,
          'reuse_detected',
        );
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.',
        );
      }

      const now = new Date();
      if (tokenRecord.expiresAt <= now) {
        await repo.revokeRefreshTokenById(tokenRecord.id, 'expired');
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        );
      }

      const user = await repo.findById(tokenRecord.userId);
      if (!user) {
        await repo.revokeRefreshTokenFamily(
          tokenRecord.familyId,
          'user_missing',
        );
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập không hợp lệ',
        );
      }
      if (user.status === 'locked') {
        await repo.revokeRefreshTokenFamily(
          tokenRecord.familyId,
          'account_locked',
        );
        throw new AuthHttpError(
          403,
          'ACCOUNT_LOCKED',
          'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
        );
      }
      if (user.status !== 'active') {
        await repo.revokeRefreshTokenFamily(
          tokenRecord.familyId,
          'inactive_account',
        );
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập không hợp lệ',
        );
      }

      const nextRefreshToken = generateOpaqueToken();
      const refreshTtlSeconds = env.REFRESH_TOKEN_TTL_SECONDS;
      const rotation = await repo.rotateRefreshToken({
        oldTokenId: tokenRecord.id,
        newToken: {
          userId: user.id,
          familyId: tokenRecord.familyId,
          tokenHash: hashOpaqueToken(nextRefreshToken),
          expiresAt: addSeconds(now, refreshTtlSeconds),
          userAgent: meta.userAgent,
          ipAddress: meta.ipAddress,
        },
      });

      if (!rotation.rotated) {
        await repo.revokeRefreshTokenFamily(
          tokenRecord.familyId,
          'reuse_detected',
        );
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập đã bị thu hồi. Vui lòng đăng nhập lại.',
        );
      }

      const accessPayload = await signAccessToken({
        userId: user.id,
        role: user.role,
        cinemaIds: user.cinemaIds,
      });

      return {
        accessToken: accessPayload.accessToken,
        expiresInSeconds: accessPayload.expiresInSeconds,
        user: toAuthUser(user),
        refreshToken: nextRefreshToken,
        refreshTtlSeconds,
      };
    },

    async logout(rawRefreshToken: string | undefined): Promise<void> {
      if (!rawRefreshToken) {
        return;
      }
      const tokenRecord = await repo.findRefreshTokenByHash(
        hashOpaqueToken(rawRefreshToken),
      );
      if (tokenRecord && tokenRecord.revokedAt === null) {
        await repo.revokeRefreshTokenById(tokenRecord.id, 'logout');
      }
    },

    async forgotPassword(email: string): Promise<{ message: string }> {
      const genericMessage =
        'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.';
      const normalizedEmail = email.trim().toLowerCase();
      const user = await repo.findByEmail(normalizedEmail);

      if (!user || user.status === 'locked') {
        return { message: genericMessage };
      }

      await repo.revokeActiveActionTokens(user.id, 'password_reset');
      const rawToken = generateOpaqueToken();
      const expiresAt = addSeconds(new Date(), env.PASSWORD_RESET_TTL_SECONDS);

      const actionToken = await repo.createActionToken({
        userId: user.id,
        purpose: 'password_reset',
        tokenHash: hashOpaqueToken(rawToken),
        expiresAt,
      });

      try {
        await emailDispatcher.sendPasswordResetEmail({
          userId: user.id,
          idempotencyKey: `reset_${actionToken.id}`,
          to: user.email,
          fullName: user.fullName,
          resetUrl: buildFrontendActionUrl('/reset-password', rawToken),
          expiresAt,
        });
      } catch (error) {
        if (isDefinitelyNotSent(error)) {
          await repo.revokeActiveActionTokens(user.id, 'password_reset');
        }
        throw toEmailHttpError(
          error,
          'Chưa xác nhận được trạng thái gửi email đặt lại mật khẩu. Vui lòng kiểm tra hộp thư hoặc thử lại sau.',
        );
      }

      return { message: genericMessage };
    },

    async resetPassword(
      rawToken: string,
      newPassword: string,
    ): Promise<{ message: string }> {
      const tokenRecord = await repo.findActionTokenByHash(
        hashOpaqueToken(rawToken),
        'password_reset',
      );
      const now = new Date();
      if (
        !tokenRecord ||
        tokenRecord.usedAt !== null ||
        tokenRecord.revokedAt !== null ||
        tokenRecord.expiresAt <= now
      ) {
        throw new AuthHttpError(
          400,
          'INVALID_OR_EXPIRED_TOKEN',
          'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
        );
      }

      const user = await repo.findById(tokenRecord.userId);
      if (!user) {
        throw new AuthHttpError(
          400,
          'INVALID_OR_EXPIRED_TOKEN',
          'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
        );
      }
      if (user.status === 'locked') {
        throw new AuthHttpError(
          403,
          'ACCOUNT_LOCKED',
          'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
        );
      }

      const newPasswordHash = await bcrypt.hash(
        newPassword,
        BCRYPT_SALT_ROUNDS,
      );
      const consumed = await repo.consumePasswordResetToken(
        tokenRecord.id,
        tokenRecord.userId,
        newPasswordHash,
      );
      if (!consumed) {
        throw new AuthHttpError(
          400,
          'INVALID_OR_EXPIRED_TOKEN',
          'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn',
        );
      }

      return {
        message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.',
      };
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

    async updateProfile(
      userId: string,
      input: UpdateProfileRequest,
    ): Promise<AuthUser> {
      const current = await repo.findById(userId);
      if (!current) {
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập không hợp lệ',
        );
      }
      if (current.status === 'locked') {
        throw new AuthHttpError(
          403,
          'ACCOUNT_LOCKED',
          'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
        );
      }

      const updated = await repo.updateUserProfile(userId, {
        fullName: input.fullName.trim(),
        phone:
          input.phone === undefined
            ? undefined
            : input.phone === null
              ? null
              : input.phone.trim(),
      });
      if (!updated) {
        throw new AuthHttpError(
          401,
          'UNAUTHORIZED',
          'Phiên đăng nhập không hợp lệ',
        );
      }

      return toAuthUser(updated);
    },

    async changePassword(
      userId: string,
      input: ChangePasswordRequest,
    ): Promise<{ message: string }> {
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

      if (!user.passwordHash) {
        throw new AuthHttpError(
          400,
          'INVALID_CURRENT_PASSWORD',
          'Tài khoản chưa thiết lập mật khẩu đăng nhập trực tiếp',
        );
      }

      const matches = await bcrypt.compare(
        input.currentPassword,
        user.passwordHash,
      );
      if (!matches) {
        throw new AuthHttpError(
          400,
          'INVALID_CURRENT_PASSWORD',
          'Mật khẩu hiện tại không đúng',
        );
      }

      const nextHash = await bcrypt.hash(input.newPassword, BCRYPT_SALT_ROUNDS);
      await repo.updateUserPasswordAndRevokeSessions(
        userId,
        nextHash,
        'password_changed',
      );

      return {
        message: 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại.',
      };
    },

    async handleGoogleLogin(
      identity: GoogleIdentity,
      meta: SessionMetadata,
    ): Promise<LoginSessionResult> {
      if (!identity.emailVerified) {
        throw new AuthHttpError(
          403,
          'GOOGLE_EMAIL_NOT_VERIFIED',
          'Email Google chưa được xác minh',
        );
      }

      const normalizedEmail = identity.email.trim().toLowerCase();
      const existingOAuth = await repo.findOAuthAccount('google', identity.sub);

      if (existingOAuth) {
        const linkedUser = await repo.findById(existingOAuth.userId);
        if (!linkedUser) {
          throw new AuthHttpError(
            401,
            'UNAUTHORIZED',
            'Tài khoản liên kết không tồn tại',
          );
        }
        if (linkedUser.status === 'locked') {
          throw new AuthHttpError(
            403,
            'ACCOUNT_LOCKED',
            'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
          );
        }
        return createSessionForUser(linkedUser, meta);
      }

      const existingByEmail = await repo.findByEmail(normalizedEmail);
      if (existingByEmail) {
        if (existingByEmail.status === 'locked') {
          throw new AuthHttpError(
            403,
            'ACCOUNT_LOCKED',
            'Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.',
          );
        }
        if (
          existingByEmail.status !== 'active' ||
          !existingByEmail.emailVerifiedAt
        ) {
          throw new AuthHttpError(
            403,
            'OAUTH_EMAIL_UNVERIFIED_CONFLICT',
            'Email này đã đăng ký nhưng chưa xác thực. Vui lòng xác thực email trước khi đăng nhập bằng Google.',
          );
        }

        try {
          await repo.linkOAuthAccount({
            userId: existingByEmail.id,
            provider: 'google',
            providerUserId: identity.sub,
            providerEmail: normalizedEmail,
          });
        } catch (error) {
          if (error instanceof OAuthAccountConflictError) {
            throw new AuthHttpError(
              409,
              'OAUTH_ACCOUNT_ALREADY_LINKED',
              'Tài khoản này đã được liên kết với một tài khoản Google khác',
            );
          }
          throw error;
        }
        return createSessionForUser(existingByEmail, meta);
      }

      try {
        const created = await repo.createOAuthUserAndLink({
          email: normalizedEmail,
          fullName: identity.name.trim().slice(0, 120) || 'Khách hàng',
          provider: 'google',
          providerUserId: identity.sub,
          providerEmail: normalizedEmail,
        });
        return createSessionForUser(created, meta);
      } catch (error) {
        if (error instanceof DuplicateEmailError) {
          throw new AuthHttpError(
            409,
            'EMAIL_ALREADY_EXISTS',
            'Email đã được đăng ký. Vui lòng thử đăng nhập lại.',
          );
        }
        throw error;
      }
    },

    async linkGoogleAccount(
      userId: string,
      identity: GoogleIdentity,
    ): Promise<OAuthAccount> {
      if (!identity.emailVerified) {
        throw new AuthHttpError(
          403,
          'GOOGLE_EMAIL_NOT_VERIFIED',
          'Email Google chưa được xác minh',
        );
      }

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

      const existingOAuth = await repo.findOAuthAccount('google', identity.sub);
      if (existingOAuth) {
        if (existingOAuth.userId === userId) {
          return {
            id: existingOAuth.id,
            provider: existingOAuth.provider,
            providerEmail: existingOAuth.providerEmail,
            linkedAt: existingOAuth.linkedAt.toISOString(),
          };
        }
        throw new AuthHttpError(
          409,
          'OAUTH_ACCOUNT_ALREADY_LINKED',
          'Tài khoản Google này đã được liên kết với người dùng khác',
        );
      }

      try {
        const linked = await repo.linkOAuthAccount({
          userId,
          provider: 'google',
          providerUserId: identity.sub,
          providerEmail: identity.email.trim().toLowerCase(),
        });
        return {
          id: linked.id,
          provider: linked.provider,
          providerEmail: linked.providerEmail,
          linkedAt: linked.linkedAt.toISOString(),
        };
      } catch (error) {
        if (error instanceof OAuthAccountConflictError) {
          throw new AuthHttpError(
            409,
            'OAUTH_ACCOUNT_ALREADY_LINKED',
            'Tài khoản SkyCinema đã liên kết với một tài khoản Google khác',
          );
        }
        throw error;
      }
    },

    async getOAuthAccounts(userId: string): Promise<{
      accounts: OAuthAccount[];
      hasPassword: boolean;
    }> {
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
      const rows = await repo.findOAuthAccountsByUserId(userId);
      return {
        accounts: rows.map((row) => ({
          id: row.id,
          provider: row.provider,
          providerEmail: row.providerEmail,
          linkedAt: row.linkedAt.toISOString(),
        })),
        hasPassword: Boolean(user.passwordHash),
      };
    },

    async unlinkOAuthAccount(
      userId: string,
      provider: OAuthProvider,
    ): Promise<{ message: string }> {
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
      if (!user.passwordHash) {
        throw new AuthHttpError(
          400,
          'CANNOT_UNLINK_LAST_LOGIN_METHOD',
          'Tài khoản chưa có mật khẩu. Vui lòng dùng chức năng Quên mật khẩu để thiết lập mật khẩu trước khi hủy liên kết Google.',
        );
      }
      const deleted = await repo.unlinkOAuthAccount(userId, provider);
      if (!deleted) {
        throw new AuthHttpError(
          404,
          'OAUTH_ACCOUNT_NOT_FOUND',
          'Chưa liên kết tài khoản Google',
        );
      }
      return { message: 'Đã hủy liên kết tài khoản Google' };
    },
  };
}
