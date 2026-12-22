import type { UserRole, UserStatus } from '@skycinema/contracts';

export type AuthenticatedUser = {
  userId: string;
  role: UserRole;
  cinemaIds: string[];
};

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

export type ActionTokenPurpose = 'email_verification' | 'password_reset';

export type ActionTokenRecord = {
  id: string;
  userId: string;
  purpose: ActionTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
};

export type OAuthAccountRecord = {
  id: string;
  userId: string;
  provider: 'google';
  providerUserId: string;
  providerEmail: string;
  linkedAt: Date;
};

export type GoogleIdentity = {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
};

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthenticatedUser;
  }
}
