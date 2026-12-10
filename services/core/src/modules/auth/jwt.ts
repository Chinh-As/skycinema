import { SignJWT, jwtVerify } from 'jose';
import { z } from 'zod';
import { userRoleSchema } from '@skycinema/contracts';
import { env } from '../../config';
import type { AuthenticatedUser } from './types';

const JWT_ISSUER = 'skycinema-core';
const JWT_AUDIENCE = 'skycinema-web';

const accessPayloadSchema = z.object({
  sub: z.string().uuid(),
  role: userRoleSchema,
  cinemaIds: z.array(z.string().uuid()),
  exp: z.number().int().positive(),
  iat: z.number().int().positive(),
});

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(env.JWT_ACCESS_SECRET);
}

export async function signAccessToken(user: AuthenticatedUser): Promise<{
  accessToken: string;
  expiresInSeconds: number;
}> {
  const expiresInSeconds = env.JWT_ACCESS_TTL_SECONDS;
  const accessToken = await new SignJWT({
    role: user.role,
    cinemaIds: user.cinemaIds,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime(`${expiresInSeconds}s`)
    .sign(getSecretKey());

  return { accessToken, expiresInSeconds };
}

export async function verifyAccessToken(
  token: string,
): Promise<AuthenticatedUser> {
  const { payload } = await jwtVerify(token, getSecretKey(), {
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    algorithms: ['HS256'],
    requiredClaims: ['exp', 'iat', 'sub'],
  });

  const parsed = accessPayloadSchema.parse(payload);
  return {
    userId: parsed.sub,
    role: parsed.role,
    cinemaIds: parsed.cinemaIds,
  };
}
