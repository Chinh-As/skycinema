import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  createGoogleOAuthProvider,
  createOAuthStateValue,
  createPkcePair,
  GOOGLE_CALLBACK_PATH,
  resolveGoogleRedirectUri,
  signOAuthStateCookie,
  verifyOAuthStateCookie,
  type OAuthStatePayload,
} from '../services/core/src/modules/auth/google-oauth';

const secret = 'unit-test-oauth-secret-at-least-32-bytes';

function statePayload(
  overrides: Partial<OAuthStatePayload> = {},
): OAuthStatePayload {
  return {
    state: 'state-value-001',
    codeVerifier: 'verifier-value-001',
    returnTo: '/bookings',
    mode: 'login',
    exp: Math.floor(Date.now() / 1000) + 300,
    ...overrides,
  };
}

describe('PKCE and OAuth state helpers', () => {
  it('creates PKCE pairs with a base64url SHA-256 challenge', () => {
    const pair = createPkcePair();
    expect(pair.codeVerifier).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(pair.codeChallenge).toBe(
      createHash('sha256').update(pair.codeVerifier).digest('base64url'),
    );
  });

  it('creates distinct URL-safe OAuth state values', () => {
    const first = createOAuthStateValue();
    const second = createOAuthStateValue();
    expect(first).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(second).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(first).not.toBe(second);
  });
});

describe('signOAuthStateCookie and verifyOAuthStateCookie', () => {
  it('round-trips valid login and link payloads', () => {
    const login = statePayload();
    const loginCookie = signOAuthStateCookie(login, secret);
    expect(verifyOAuthStateCookie(loginCookie, login.state, secret)).toEqual(
      login,
    );

    const link = statePayload({ mode: 'link', userId: 'user-1' });
    const linkCookie = signOAuthStateCookie(link, secret);
    expect(verifyOAuthStateCookie(linkCookie, link.state, secret)).toEqual(
      link,
    );
  });

  it('rejects missing, malformed, tampered, or mismatched cookie values', () => {
    const payload = statePayload();
    const cookie = signOAuthStateCookie(payload, secret);

    expect(verifyOAuthStateCookie(undefined, payload.state, secret)).toBeNull();
    expect(verifyOAuthStateCookie(cookie, undefined, secret)).toBeNull();
    expect(verifyOAuthStateCookie(undefined, undefined, secret)).toBeNull();
    expect(
      verifyOAuthStateCookie('malformed-without-dot', payload.state, secret),
    ).toBeNull();

    const [encoded, sig] = cookie.split('.');
    const tamperedSig = `${sig?.slice(0, -1)}${sig?.endsWith('A') ? 'B' : 'A'}`;
    expect(
      verifyOAuthStateCookie(
        `${encoded}.${tamperedSig}`,
        payload.state,
        secret,
      ),
    ).toBeNull();

    expect(
      verifyOAuthStateCookie(
        cookie,
        payload.state,
        'wrong-secret-with-at-least-32-chars',
      ),
    ).toBeNull();
    expect(
      verifyOAuthStateCookie(cookie, 'different-state', secret),
    ).toBeNull();
  });

  it('rejects expired payloads, missing fields, and link payloads without userId', () => {
    const expired = statePayload({
      exp: Math.floor(Date.now() / 1000) - 5,
    });
    expect(
      verifyOAuthStateCookie(
        signOAuthStateCookie(expired, secret),
        expired.state,
        secret,
      ),
    ).toBeNull();

    const linkWithoutUser = statePayload({ mode: 'link' });
    expect(
      verifyOAuthStateCookie(
        signOAuthStateCookie(linkWithoutUser, secret),
        linkWithoutUser.state,
        secret,
      ),
    ).toBeNull();

    const missingFields = { state: 'state-only' } as OAuthStatePayload;
    expect(
      verifyOAuthStateCookie(
        signOAuthStateCookie(missingFields, secret),
        missingFields.state,
        secret,
      ),
    ).toBeNull();
  });
});

describe('createGoogleOAuthProvider', () => {
  it('reports configuration based on client id and secret', () => {
    expect(
      createGoogleOAuthProvider({
        clientId: '',
        clientSecret: '',
      }).isConfigured(),
    ).toBe(false);
    expect(
      createGoogleOAuthProvider({
        clientId: 'client-123',
        clientSecret: '',
      }).isConfigured(),
    ).toBe(false);
    expect(
      createGoogleOAuthProvider({
        clientId: 'client-123',
        clientSecret: 'client-secret-456',
      }).isConfigured(),
    ).toBe(true);
  });

  it('throws when building an authorization URL without configuration', () => {
    const provider = createGoogleOAuthProvider({
      clientId: '',
      clientSecret: '',
    });
    expect(() =>
      provider.buildAuthorizationUrl({
        state: 'state-abc',
        codeChallenge: 'challenge-xyz',
      }),
    ).toThrow('Google OAuth is not configured');
  });

  it('builds the Google authorization URL with PKCE parameters', () => {
    const provider = createGoogleOAuthProvider({
      clientId: 'client-123',
      clientSecret: 'client-secret-456',
      redirectUri: 'https://app.skycinema.example/api/v1/auth/google/callback',
    });

    const url = provider.buildAuthorizationUrl({
      state: 'state-abc',
      codeChallenge: 'challenge-xyz',
    });

    expect(
      url.startsWith('https://accounts.google.com/o/oauth2/v2/auth?'),
    ).toBe(true);
    const parsed = new URL(url);
    expect(parsed.searchParams.get('response_type')).toBe('code');
    expect(parsed.searchParams.get('client_id')).toBe('client-123');
    expect(parsed.searchParams.get('redirect_uri')).toBe(
      'https://app.skycinema.example/api/v1/auth/google/callback',
    );
    expect(parsed.searchParams.get('scope')).toBe('openid email profile');
    expect(parsed.searchParams.get('state')).toBe('state-abc');
    expect(parsed.searchParams.get('code_challenge')).toBe('challenge-xyz');
    expect(parsed.searchParams.get('code_challenge_method')).toBe('S256');
    expect(parsed.searchParams.get('prompt')).toBe('select_account');
  });

  it('throws when exchanging a code without configuration', async () => {
    const provider = createGoogleOAuthProvider({
      clientId: '',
      clientSecret: '',
    });
    await expect(
      provider.exchangeCodeForIdentity({
        code: 'auth-code',
        codeVerifier: 'verifier',
      }),
    ).rejects.toThrow('Google OAuth is not configured');
  });

  it('throws on non-2xx token responses', async () => {
    const fetchImpl = vi.fn(
      async () => new Response('bad request', { status: 400 }),
    );
    const provider = createGoogleOAuthProvider({
      clientId: 'client-123',
      clientSecret: 'client-secret-456',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(
      provider.exchangeCodeForIdentity({
        code: 'auth-code',
        codeVerifier: 'verifier',
      }),
    ).rejects.toThrow('Google token exchange failed (400)');

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/token',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('throws when the token response lacks id_token', async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ access_token: 'token-only' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const provider = createGoogleOAuthProvider({
      clientId: 'client-123',
      clientSecret: 'client-secret-456',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    await expect(
      provider.exchangeCodeForIdentity({
        code: 'auth-code',
        codeVerifier: 'verifier',
      }),
    ).rejects.toThrow('Google token response missing id_token');
  });

  it('resolves same-origin callback URI and normalizes cross-origin or wrong-path overrides', () => {
    expect(
      resolveGoogleRedirectUri({
        appBaseUrl: 'https://skycinema-ecru.vercel.app/',
      }),
    ).toEqual({
      redirectUri: `https://skycinema-ecru.vercel.app${GOOGLE_CALLBACK_PATH}`,
      originMismatch: false,
      pathMismatch: false,
    });

    expect(
      resolveGoogleRedirectUri({
        appBaseUrl: 'https://skycinema-ecru.vercel.app',
        configuredRedirectUri:
          'https://skycinema-ecru.vercel.app/api/v1/auth/google/callback',
      }),
    ).toEqual({
      redirectUri:
        'https://skycinema-ecru.vercel.app/api/v1/auth/google/callback',
      originMismatch: false,
      pathMismatch: false,
    });

    expect(
      resolveGoogleRedirectUri({
        appBaseUrl: 'https://skycinema-ecru.vercel.app',
        configuredRedirectUri:
          'https://skycinema.onrender.com/api/v1/auth/google/callback',
      }),
    ).toEqual({
      redirectUri:
        'https://skycinema-ecru.vercel.app/api/v1/auth/google/callback',
      originMismatch: true,
      pathMismatch: false,
    });

    expect(
      resolveGoogleRedirectUri({
        appBaseUrl: 'https://skycinema-ecru.vercel.app',
        configuredRedirectUri:
          'https://skycinema-ecru.vercel.app/auth/google/callback',
      }),
    ).toEqual({
      redirectUri:
        'https://skycinema-ecru.vercel.app/api/v1/auth/google/callback',
      originMismatch: false,
      pathMismatch: true,
    });
  });

  it('uses the normalized same-origin redirect_uri in both authorization URL and token exchange', async () => {
    const onNormalized = vi.fn();
    let capturedBody = '';
    const fetchImpl = vi.fn(
      async (_url: RequestInfo | URL, init?: RequestInit) => {
        capturedBody = String(init?.body ?? '');
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    );

    const provider = createGoogleOAuthProvider({
      clientId: 'client-123',
      clientSecret: 'client-secret-456',
      appBaseUrl: 'https://skycinema-ecru.vercel.app',
      redirectUri: 'https://skycinema.onrender.com/api/v1/auth/google/callback',
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onRedirectUriNormalized: onNormalized,
    });

    expect(onNormalized).toHaveBeenCalledWith({
      configuredRedirectUri:
        'https://skycinema.onrender.com/api/v1/auth/google/callback',
      effectiveRedirectUri:
        'https://skycinema-ecru.vercel.app/api/v1/auth/google/callback',
      appBaseUrl: 'https://skycinema-ecru.vercel.app',
      originMismatch: true,
      pathMismatch: false,
    });

    const authUrl = new URL(
      provider.buildAuthorizationUrl({
        state: 'state-same-origin',
        codeChallenge: 'challenge-same-origin',
      }),
    );
    expect(authUrl.searchParams.get('redirect_uri')).toBe(
      'https://skycinema-ecru.vercel.app/api/v1/auth/google/callback',
    );

    await expect(
      provider.exchangeCodeForIdentity({
        code: 'auth-code',
        codeVerifier: 'verifier',
      }),
    ).rejects.toThrow('Google token response missing id_token');

    const tokenParams = new URLSearchParams(capturedBody);
    expect(tokenParams.get('redirect_uri')).toBe(
      'https://skycinema-ecru.vercel.app/api/v1/auth/google/callback',
    );
  });
});
