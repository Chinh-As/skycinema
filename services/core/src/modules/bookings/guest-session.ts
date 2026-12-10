import { createHash, randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { env } from '../../config';

export const GUEST_SESSION_COOKIE_NAME = 'sky_guest_session';
const GUEST_SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

export type BookingActor =
  | { holderType: 'user'; userId: string }
  | { holderType: 'guest'; guestSessionHash: string };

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
  const reqWithUser = req as Request & { user?: { id?: string } };
  if (reqWithUser.user?.id && reqWithUser.user.id.trim().length > 0) {
    return { holderType: 'user', userId: reqWithUser.user.id.trim() };
  }

  const rawCookie = (req.cookies as Record<string, unknown> | undefined)?.[
    GUEST_SESSION_COOKIE_NAME
  ];
  if (typeof rawCookie === 'string' && TOKEN_PATTERN.test(rawCookie)) {
    return {
      holderType: 'guest',
      guestSessionHash: hashGuestSessionToken(rawCookie),
    };
  }

  if (!options?.issueIfMissing) {
    return null;
  }

  const freshToken = randomBytes(32).toString('base64url');
  res.cookie(GUEST_SESSION_COOKIE_NAME, freshToken, {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    maxAge: GUEST_SESSION_MAX_AGE_MS,
    secure: env.NODE_ENV === 'production',
  });

  return {
    holderType: 'guest',
    guestSessionHash: hashGuestSessionToken(freshToken),
  };
}
