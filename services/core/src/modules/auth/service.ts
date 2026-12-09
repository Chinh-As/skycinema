import bcrypt from 'bcrypt';
import type {
  AuthUser,
  LoginRequest,
  RegisterRequest,
} from '@skycinema/contracts';
import { signAccessToken } from './jwt';
import {
  DuplicateEmailError,
  toAuthUser,
  type AuthRepository,
} from './repository';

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

export function createAuthService(repo: AuthRepository) {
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
        // Activated immediately until Notification API email verification flow is integrated.
        const created = await repo.createUser({
          email: normalizedEmail,
          passwordHash,
          fullName: input.fullName.trim(),
          role: 'customer',
          status: 'active',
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
        throw error;
      }
    },

    async login(input: LoginRequest): Promise<{
      accessToken: string;
      expiresInSeconds: number;
      user: AuthUser;
    }> {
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

      await repo.updateLastLoginAt(user.id);
      const tokenPayload = await signAccessToken({
        userId: user.id,
        role: user.role,
        cinemaIds: user.cinemaIds,
      });

      return {
        accessToken: tokenPayload.accessToken,
        expiresInSeconds: tokenPayload.expiresInSeconds,
        user: toAuthUser(user),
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
  };
}
