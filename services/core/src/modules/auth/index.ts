export { createAuthRouter, REFRESH_COOKIE_NAME } from './router';
export { type AuthServiceOptions } from './service';
export {
  createKnexAuthRepository,
  DuplicateEmailError,
  toAuthUser,
  type AuthRepository,
  type CreateActionTokenInput,
  type CreateRefreshTokenInput,
  type CreateUserInput,
  type RotateRefreshTokenResult,
  type UpdateProfileInput,
} from './repository';
export {
  requireAuth,
  optionalAuth,
  requireRole,
  requireCinemaScope,
} from './middleware';
export { signAccessToken, verifyAccessToken } from './jwt';
export type {
  AuthenticatedUser,
  LiveAuthResolver,
  LiveAuthState,
  NotificationOutboxInsert,
  OutboxTemplateKey,
  RefreshTokenRecord,
  UserActionTokenPurpose,
  UserActionTokenRecord,
  UserRecord,
} from './types';
