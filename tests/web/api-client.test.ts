import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ApiError,
  apiClient,
  resetApiAuthHooks,
  setAuthRefreshHandler,
  setAuthTokenProvider,
} from '../../apps/web/src/lib/api';

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('unified apiClient', () => {
  beforeEach(() => {
    resetApiAuthHooks();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    resetApiAuthHooks();
    vi.useRealTimers();
  });

  it('validates responses against Zod schema and throws INVALID_RESPONSE on mismatch', async () => {
    const schema = z.object({ data: z.object({ id: z.string() }) });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(200, { data: { id: 'abc' } }))
        .mockResolvedValueOnce(jsonResponse(200, { data: { id: 123 } })),
    );

    const ok = await apiClient.get('/test', { schema });
    expect(ok.data.id).toBe('abc');

    await expect(apiClient.get('/test', { schema })).rejects.toMatchObject({
      name: 'ApiError',
      status: 502,
      code: 'INVALID_RESPONSE',
    });
  });

  it('maps server error envelopes to ApiError with code and requestId', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(404, {
          error: { code: 'NOT_FOUND', message: 'Không tìm thấy' },
          requestId: 'req-123',
        }),
      ),
    );

    await expect(apiClient.get('/missing')).rejects.toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Không tìm thấy',
      requestId: 'req-123',
    });
  });

  it('handles 204 No Content without trying to parse JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );
    await expect(apiClient.delete('/holds/1')).resolves.toBeUndefined();
  });

  it('deduplicates concurrent 401 refresh calls via single-flight and retries once', async () => {
    let token = 'expired-token';
    setAuthTokenProvider(() => token);
    const refreshSpy = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 15));
      token = 'fresh-token';
      return 'fresh-token';
    });
    setAuthRefreshHandler(refreshSpy);

    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const auth = new Headers(init?.headers).get('Authorization');
        if (auth === 'Bearer fresh-token') {
          return jsonResponse(200, { ok: true });
        }
        return jsonResponse(401, {
          error: { code: 'UNAUTHORIZED', message: 'Hết hạn phiên' },
          requestId: 'r1',
        });
      },
    );
    vi.stubGlobal('fetch', fetchMock);

    const [a, b] = await Promise.all([
      apiClient.get('/protected-a'),
      apiClient.get('/protected-b'),
    ]);

    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('throws REQUEST_TIMEOUT when request exceeds timeoutMs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: RequestInfo | URL, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(init.signal?.reason ?? new Error('aborted'));
            });
          }),
      ),
    );

    const err = await apiClient.get('/slow', { timeoutMs: 25 }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 408, code: 'REQUEST_TIMEOUT' });
  });

  it('does not attempt refresh on /auth/refresh 401 or when skipAuthRefresh is true', async () => {
    const refreshSpy = vi.fn(async () => 'new-token');
    setAuthRefreshHandler(refreshSpy);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(401, {
          error: { code: 'REFRESH_INVALID', message: 'Invalid' },
          requestId: 'r2',
        }),
      ),
    );

    await expect(apiClient.post('/auth/refresh')).rejects.toMatchObject({
      status: 401,
    });
    await expect(
      apiClient.get('/me', { skipAuthRefresh: true }),
    ).rejects.toMatchObject({ status: 401 });
    expect(refreshSpy).not.toHaveBeenCalled();
  });
});
