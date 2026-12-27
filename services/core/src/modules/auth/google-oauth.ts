import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import pino from 'pino';
import { env } from '../../config';
import type { GoogleIdentity } from './types';

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const GOOGLE_JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

export const GOOGLE_CALLBACK_PATH = '/api/v1/auth/google/callback';

export type ResolvedGoogleRedirectUri = {
  redirectUri: string;
  originMismatch: boolean;
  pathMismatch: boolean;
};

/**
 * Ensures the Google OAuth callback stays on the same origin and path as the
 * frontend proxy (APP_BASE_URL) so both `sky_oauth_state` (SameSite=Lax) and
 * `sky_refresh_token` (SameSite=Strict) cookies live on the frontend domain.
 */
export function resolveGoogleRedirectUri(params: {
  appBaseUrl: string;
  configuredRedirectUri?: string;
}): ResolvedGoogleRedirectUri {
  const baseOrigin = new URL(params.appBaseUrl).origin;
  const canonical = `${baseOrigin}${GOOGLE_CALLBACK_PATH}`;
  const trimmed = params.configuredRedirectUri?.trim();
  if (!trimmed) {
    return {
      redirectUri: canonical,
      originMismatch: false,
      pathMismatch: false,
    };
  }
  const parsed = new URL(trimmed);
  const originMismatch = parsed.origin !== baseOrigin;
  const pathMismatch = parsed.pathname !== GOOGLE_CALLBACK_PATH;
  return {
    redirectUri: canonical,
    originMismatch,
    pathMismatch,
  };
}

export interface GoogleOAuthProvider {
  isConfigured(): boolean;
  buildAuthorizationUrl(params: {
    state: string;
    codeChallenge: string;
  }): string;
  exchangeCodeForIdentity(params: {
    code: string;
    codeVerifier: string;
  }): Promise<GoogleIdentity>;
}

export type OAuthStatePayload = {
  state: string;
  codeVerifier: string;
  returnTo: string;
  mode: 'login' | 'link';
  userId?: string;
  exp: number;
};

export function createPkcePair(): {
  codeVerifier: string;
  codeChallenge: string;
} {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256')
    .update(codeVerifier)
    .digest('base64url');
  return { codeVerifier, codeChallenge };
}

export function createOAuthStateValue(): string {
  return randomBytes(24).toString('base64url');
}

export function signOAuthStateCookie(
  payload: OAuthStatePayload,
  secret: string = env.JWT_ACCESS_SECRET,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString(
    'base64url',
  );
  const sig = createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyOAuthStateCookie(
  cookieValue: string | undefined,
  expectedState: string | undefined,
  secret: string = env.JWT_ACCESS_SECRET,
): OAuthStatePayload | null {
  if (!cookieValue || !expectedState) {
    return null;
  }
  const parts = cookieValue.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, sig] = parts;
  if (!encoded || !sig) {
    return null;
  }
  const expectedSig = createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedSigBuf = Buffer.from(expectedSig, 'utf8');
  if (
    sigBuf.length !== expectedSigBuf.length ||
    !timingSafeEqual(sigBuf, expectedSigBuf)
  ) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const payload = parsed as Partial<OAuthStatePayload>;
  if (
    typeof payload.state !== 'string' ||
    typeof payload.codeVerifier !== 'string' ||
    typeof payload.returnTo !== 'string' ||
    (payload.mode !== 'login' && payload.mode !== 'link') ||
    typeof payload.exp !== 'number'
  ) {
    return null;
  }

  if (payload.mode === 'link' && typeof payload.userId !== 'string') {
    return null;
  }

  if (payload.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }

  const stateBuf = Buffer.from(payload.state, 'utf8');
  const expectedStateBuf = Buffer.from(expectedState, 'utf8');
  if (
    stateBuf.length !== expectedStateBuf.length ||
    !timingSafeEqual(stateBuf, expectedStateBuf)
  ) {
    return null;
  }

  return payload as OAuthStatePayload;
}

export type GoogleOAuthProviderOptions = {
  clientId?: string;
  clientSecret?: string;
  appBaseUrl?: string;
  redirectUri?: string;
  fetchImpl?: typeof fetch;
  onRedirectUriNormalized?: (details: {
    configuredRedirectUri: string;
    effectiveRedirectUri: string;
    appBaseUrl: string;
    originMismatch: boolean;
    pathMismatch: boolean;
  }) => void;
};

export function createGoogleOAuthProvider(
  options: GoogleOAuthProviderOptions = {},
): GoogleOAuthProvider {
  const clientId = options.clientId ?? env.GOOGLE_CLIENT_ID;
  const clientSecret = options.clientSecret ?? env.GOOGLE_CLIENT_SECRET;
  const directOverrideOnly =
    options.redirectUri !== undefined && options.appBaseUrl === undefined;
  let redirectUri: string;
  if (directOverrideOnly) {
    redirectUri = options.redirectUri!;
  } else {
    const appBaseUrl = options.appBaseUrl ?? env.APP_BASE_URL;
    const configuredRedirectUri =
      options.redirectUri ?? env.GOOGLE_REDIRECT_URI;
    const resolved = resolveGoogleRedirectUri({
      appBaseUrl,
      configuredRedirectUri,
    });
    redirectUri = resolved.redirectUri;
    if (
      (resolved.originMismatch || resolved.pathMismatch) &&
      configuredRedirectUri
    ) {
      const details = {
        configuredRedirectUri,
        effectiveRedirectUri: resolved.redirectUri,
        appBaseUrl,
        originMismatch: resolved.originMismatch,
        pathMismatch: resolved.pathMismatch,
      };
      if (options.onRedirectUriNormalized) {
        options.onRedirectUriNormalized(details);
      } else if (env.NODE_ENV !== 'test') {
        pino({ level: env.LOG_LEVEL }).warn(
          details,
          'GOOGLE_REDIRECT_URI does not match APP_BASE_URL origin/path; normalized callback URI to keep OAuth state and refresh cookies on the same origin',
        );
      }
    }
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;

  function getJwks() {
    if (!jwks) {
      jwks = createRemoteJWKSet(GOOGLE_JWKS_URL);
    }
    return jwks;
  }

  return {
    isConfigured(): boolean {
      return Boolean(clientId && clientSecret);
    },

    buildAuthorizationUrl({ state, codeChallenge }): string {
      if (!clientId || !clientSecret) {
        throw new Error('Google OAuth is not configured');
      }
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: clientId,
        redirect_uri: redirectUri,
        scope: 'openid email profile',
        state,
        code_challenge: codeChallenge,
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
      return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`;
    },

    async exchangeCodeForIdentity({
      code,
      codeVerifier,
    }): Promise<GoogleIdentity> {
      if (!clientId || !clientSecret) {
        throw new Error('Google OAuth is not configured');
      }

      const tokenResponse = await fetchImpl(GOOGLE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
          code_verifier: codeVerifier,
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (!tokenResponse.ok) {
        throw new Error(
          `Google token exchange failed (${tokenResponse.status})`,
        );
      }

      const tokenBody = (await tokenResponse.json()) as {
        id_token?: unknown;
      };
      if (typeof tokenBody.id_token !== 'string' || !tokenBody.id_token) {
        throw new Error('Google token response missing id_token');
      }

      const { payload } = await jwtVerify(tokenBody.id_token, getJwks(), {
        issuer: GOOGLE_ISSUERS,
        audience: clientId,
        requiredClaims: ['sub', 'email', 'exp'],
      });

      const sub = typeof payload.sub === 'string' ? payload.sub : '';
      const email =
        typeof payload.email === 'string'
          ? payload.email.trim().toLowerCase()
          : '';
      const emailVerified = payload.email_verified === true;
      const rawName =
        typeof payload.name === 'string' && payload.name.trim().length >= 2
          ? payload.name.trim()
          : email.split('@')[0] || 'Khách hàng';

      if (!sub || !email) {
        throw new Error('Google ID token missing required identity claims');
      }

      return {
        sub,
        email,
        emailVerified,
        name: rawName.slice(0, 120),
      };
    },
  };
}
