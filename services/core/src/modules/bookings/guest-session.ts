import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../../config';
import type { AuthenticatedUser } from '../auth/types';

export const GUEST_SESSION_COOKIE_NAME = 'sky_guest_session';
export const LOOKUP_SESSION_COOKIE_NAME = 'sky_booking_lookup';

const GUEST_SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const LOOKUP_SESSION_TTL_SECONDS = 30 * 60;
const MAX_LOOKUP_BOOKING_IDS = 10;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

export type BookingActor =
  | { holderType: 'user'; userId: string }
  | { holderType: 'guest'; guestSessionHash: string };

export interface LookupSessionCookiePayload {
  bookingIds: string[];
  exp: number;
}

export interface BookingRequestContext {
  auth: AuthenticatedUser | null;
  guestSessionHash: string | null;
  lookupBookingIds: string[];
  primaryActor: BookingActor | null;
}

export function isBookingContextOwner(
  booking: { userId: string | null; guestSessionHash: string | null },
  context: BookingRequestContext,
): boolean {
  return (
    (context.auth !== null &&
      booking.userId !== null &&
      booking.userId === context.auth.userId) ||
    (context.guestSessionHash !== null &&
      booking.guestSessionHash !== null &&
      booking.guestSessionHash === context.guestSessionHash)
  );
}

export function hashGuestSessionToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function actorKey(actor: BookingActor): string {
  return actor.holderType === 'user'
    ? `user:${actor.userId}`
    : `guest:${actor.guestSessionHash}`;
}

export function isSameActor(
  actor: BookingActor,
  holder: {
    holderType: 'user' | 'guest';
    userId: string | null;
    guestSessionHash: string | null;
  },
): boolean {
  if (actor.holderType !== holder.holderType) return false;
  if (actor.holderType === 'user') {
    return holder.userId !== null && holder.userId === actor.userId;
  }
  return (
    holder.guestSessionHash !== null &&
    holder.guestSessionHash === actor.guestSessionHash
  );
}

export function resolveBookingActor(
  req: Request,
  res: Response,
  options?: { issueIfMissing?: boolean },
): BookingActor | null {
  const ctx = resolveBookingRequestContext(req, res, options);
  return ctx.primaryActor;
}

export function signLookupCookieValue(
  payload: LookupSessionCookiePayload,
  secret: string = env.JWT_ACCESS_SECRET,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyLookupCookieValue(
  rawCookie: unknown,
  secret: string = env.JWT_ACCESS_SECRET,
  nowEpochSec: number = Math.floor(Date.now() / 1000),
): LookupSessionCookiePayload | null {
  if (typeof rawCookie !== 'string') return null;
  const parts = rawCookie.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as { bookingIds?: unknown; exp?: unknown };
    if (
      !Array.isArray(obj.bookingIds) ||
      typeof obj.exp !== 'number' ||
      !Number.isFinite(obj.exp) ||
      obj.exp <= nowEpochSec
    ) {
      return null;
    }

    const bookingIds = obj.bookingIds
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .slice(0, MAX_LOOKUP_BOOKING_IDS);

    return {
      bookingIds,
      exp: obj.exp,
    };
  } catch {
    return null;
  }
}

export function grantBookingLookupAccess(
  req: Request,
  res: Response,
  bookingId: string,
  secret: string = env.JWT_ACCESS_SECRET,
): void {
  const existingCookie = (req.cookies as Record<string, unknown> | undefined)?.[
    LOOKUP_SESSION_COOKIE_NAME
  ];
  const existing = verifyLookupCookieValue(existingCookie, secret);
  const nextIds = [
    bookingId,
    ...(existing?.bookingIds.filter((id) => id !== bookingId) ?? []),
  ].slice(0, MAX_LOOKUP_BOOKING_IDS);

  const nowEpochSec = Math.floor(Date.now() / 1000);
  const signedValue = signLookupCookieValue(
    {
      bookingIds: nextIds,
      exp: nowEpochSec + LOOKUP_SESSION_TTL_SECONDS,
    },
    secret,
  );

  res.cookie(LOOKUP_SESSION_COOKIE_NAME, signedValue, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: LOOKUP_SESSION_TTL_SECONDS * 1000,
    secure: env.NODE_ENV === 'production',
  });
}

export function clearBookingSessionCookies(res: Response): void {
  const options = {
    httpOnly: true,
    sameSite: 'strict' as const,
    path: '/',
    secure: env.NODE_ENV === 'production',
  };
  res.clearCookie(GUEST_SESSION_COOKIE_NAME, options);
  res.clearCookie(LOOKUP_SESSION_COOKIE_NAME, options);
}

export function resolveBookingRequestContext(
  req: Request,
  res: Response,
  options?: { issueIfMissing?: boolean },
): BookingRequestContext {
  const auth = req.auth && req.auth.userId.trim().length > 0 ? req.auth : null;

  const cookies = req.cookies as Record<string, unknown> | undefined;
  const rawGuestToken = cookies?.[GUEST_SESSION_COOKIE_NAME];
  let guestSessionHash: string | null = null;

  if (typeof rawGuestToken === 'string' && TOKEN_PATTERN.test(rawGuestToken)) {
    guestSessionHash = hashGuestSessionToken(rawGuestToken);
  } else if (!auth && options?.issueIfMissing) {
    const freshToken = randomBytes(32).toString('base64url');
    res.cookie(GUEST_SESSION_COOKIE_NAME, freshToken, {
      httpOnly: true,
      sameSite: 'strict',
      path: '/',
      maxAge: GUEST_SESSION_MAX_AGE_MS,
      secure: env.NODE_ENV === 'production',
    });
    guestSessionHash = hashGuestSessionToken(freshToken);
  }

  const lookupPayload = verifyLookupCookieValue(
    cookies?.[LOOKUP_SESSION_COOKIE_NAME],
  );
  const lookupBookingIds = lookupPayload?.bookingIds ?? [];

  const primaryActor: BookingActor | null = auth
    ? { holderType: 'user', userId: auth.userId.trim() }
    : guestSessionHash
      ? { holderType: 'guest', guestSessionHash }
      : null;

  return {
    auth,
    guestSessionHash,
    lookupBookingIds,
    primaryActor,
  };
}
