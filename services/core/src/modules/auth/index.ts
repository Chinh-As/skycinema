export { createAuthRouter } from './router';
export {
  createKnexAuthRepository,
  DuplicateEmailError,
  toAuthUser,
  type AuthRepository,
  type CreateUserInput,
} from './repository';
export {
  requireAuth,
  optionalAuth,
  requireRole,
  requireCinemaScope,
} from './middleware';
export { signAccessToken, verifyAccessToken } from './jwt';
export type { AuthenticatedUser, UserRecord } from './types';
