import type { UserRole, UserStatus } from '@skycinema/contracts';

export type AuthenticatedUser = {
  userId: string;
  role: UserRole;
  cinemaIds: string[];
};

export type LiveAuthState = {
  userId: string;
  role: UserRole;
  status: UserStatus;
  cinemaIds: string[];
};

export type LiveAuthResolver = (
  userId: string,
) => Promise<LiveAuthState | null>;

export type UserRecord = {
  id: string;
  email: string;
  passwordHash: string | null;
  fullName: string;
  phone: string | null;
  role: UserRole;
  status: UserStatus;
  cinemaIds: string[];
  emailVerifiedAt: Date | null;
  lockedAt: Date | null;
  lockedReason: string | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type RefreshTokenRecord = {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  replacedByTokenId: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: Date;
};

export type UserActionTokenPurpose = 'email_verification' | 'password_reset';

export type UserActionTokenRecord = {
  id: string;
  userId: string;
  purpose: UserActionTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

export type OutboxTemplateKey =
  | 'verify_email'
  | 'reset_password'
  | 'booking_ticket'
  | 'booking_cancelled'
  | 'payment_refund_required';

export type NotificationOutboxInsert = {
  idempotencyKey: string;
  templateKey: OutboxTemplateKey;
  recipientEmail: string;
  referenceType: 'user' | 'booking';
  referenceId: string;
  payload: Record<string, unknown>;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthenticatedUser;
      liveAuthResolver?: LiveAuthResolver;
    }
  }
}

export {};
