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

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthenticatedUser;
  }
}
