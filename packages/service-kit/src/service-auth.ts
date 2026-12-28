import { randomUUID, createPrivateKey, createPublicKey } from 'node:crypto';
import { SignJWT, jwtVerify, importPKCS8, importSPKI } from 'jose';
import type { RequestHandler } from 'express';
import { z } from 'zod';

export const serviceAuthFields = {
  SERVICE_AUTH_MODE: z.enum(['legacy', 'ed25519']).default('legacy'),
  SERVICE_TOKEN_PRIVATE_KEY: z.string().default(''),
  SERVICE_TOKEN_PUBLIC_KEY: z.string().default(''),
};
type Config = z.infer<z.ZodObject<typeof serviceAuthFields>>;
const pem = (value: string) => value.replace(/\\n/g, '\n').trim();

/** Validate configuration at startup, never echo a key in an error. */
export function validateServiceAuthConfig(
  config: Config,
  ctx: z.RefinementCtx,
  caller: boolean,
) {
  if (config.SERVICE_AUTH_MODE !== 'ed25519') return;
  const field = caller
    ? 'SERVICE_TOKEN_PRIVATE_KEY'
    : 'SERVICE_TOKEN_PUBLIC_KEY';
  try {
    const key = caller
      ? createPrivateKey(pem(config[field]))
      : createPublicKey(pem(config[field]));
    if (key.asymmetricKeyType !== 'ed25519') throw Error('Invalid key');
  } catch {
    ctx.addIssue({
      code: 'custom',
      path: [field],
      message: 'Cần khóa Ed25519 PEM hợp lệ cho xác thực dịch vụ.',
    });
  }
}

export async function signServiceToken(options: {
  privateKey: string;
  audience: 'payment' | 'notification';
  scope: string;
  now?: Date;
}) {
  const now = Math.floor((options.now?.getTime() ?? Date.now()) / 1000);
  const key = await importPKCS8(pem(options.privateKey), 'EdDSA');
  return new SignJWT({ scope: options.scope })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setIssuer('skycinema-core')
    .setSubject('core')
    .setAudience(options.audience)
    .setIssuedAt(now)
    .setExpirationTime(now + 60)
    .setJti(randomUUID())
    .sign(key);
}

export async function verifyServiceToken(
  token: string,
  options: {
    publicKey: string;
    audience: 'payment' | 'notification';
    scope: string;
    now?: Date;
  },
) {
  const { payload } = await jwtVerify(
    token,
    await importSPKI(pem(options.publicKey), 'EdDSA'),
    {
      algorithms: ['EdDSA'],
      issuer: 'skycinema-core',
      subject: 'core',
      audience: options.audience,
      requiredClaims: ['iat', 'exp', 'sub', 'aud', 'scope', 'jti'],
      currentDate: options.now,
      maxTokenAge: 60,
    },
  );
  const now = Math.floor((options.now?.getTime() ?? Date.now()) / 1000);
  if (
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number' ||
    payload.exp <= payload.iat ||
    payload.exp - payload.iat > 60 ||
    payload.iat > now ||
    payload.scope !== options.scope
  )
    throw Error('Invalid service token claims');
  return payload;
}

/** A fresh token per HTTP attempt; shared-secret/API-key remains a separate layer. */
export async function serviceRequestHeaders(
  audience: 'payment' | 'notification',
  scope: string,
): Promise<Record<string, string>> {
  if (process.env.SERVICE_AUTH_MODE !== 'ed25519') return {};
  const token = await signServiceToken({
    privateKey: process.env.SERVICE_TOKEN_PRIVATE_KEY ?? '',
    audience,
    scope,
  });
  return { Authorization: `Bearer ${token}` };
}

/** Strict mode never falls back to a shared secret on an invalid/missing JWT. */
export function requireServiceToken(options: {
  mode: 'legacy' | 'ed25519';
  publicKey: string;
  audience: 'payment' | 'notification';
  scope: string | ((method: string, path: string) => string);
}): RequestHandler {
  return async (req, res, next) => {
    if (options.mode === 'legacy') {
      next();
      return;
    }
    const scope =
      typeof options.scope === 'string'
        ? options.scope
        : options.scope(req.method, req.path);
    try {
      const header = req.get('Authorization');
      if (!header?.startsWith('Bearer ')) throw Error('Missing token');
      await verifyServiceToken(header.slice(7), {
        publicKey: options.publicKey,
        audience: options.audience,
        scope,
      });
      next();
    } catch {
      res.status(401).json({
        error: {
          code: 'INVALID_SERVICE_TOKEN',
          message: 'Token dịch vụ không hợp lệ.',
        },
        requestId: String(req.id),
      });
    }
  };
}

export function paymentRequestScope(method: string, path: string) {
  if (method === 'GET') return 'payments:read';
  if (path.endsWith('/refund')) return 'payments:refund';
  if (path.endsWith('/simulate')) return 'payments:simulate';
  return 'payments:create';
}
