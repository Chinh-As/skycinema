// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEffect, useState } from 'react';
import { apiClient, resetApiAuthHooks } from '../../apps/web/src/lib/api';
import {
  AuthProvider,
  useAuth,
} from '../../apps/web/src/features/auth/auth-context';

const mockUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'customer@skycinema.vn',
  fullName: 'Nguyễn An',
  phone: null,
  role: 'customer' as const,
  status: 'active' as const,
  cinemaIds: [],
  emailVerifiedAt: '2026-12-20T00:00:00.000Z',
  createdAt: '2026-12-20T00:00:00.000Z',
};

function StatusConsumer() {
  const { user, isAuthenticated, isLoading } = useAuth();
  if (isLoading) return <div>loading</div>;
  return <div>{isAuthenticated ? `authed:${user?.email}` : 'guest'}</div>;
}

function RefreshRecoveryConsumer() {
  const { isLoading } = useAuth();
  const [result, setResult] = useState('pending');
  useEffect(() => {
    if (isLoading) return;
    void Promise.all([
      apiClient.get('/protected-1'),
      apiClient.get('/protected-2'),
    ]).then((items) => setResult(JSON.stringify(items)));
  }, [isLoading]);
  return <div data-testid="recovery">{result}</div>;
}

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AuthProvider bootstrap & single-flight 401 refresh (T022)', () => {
  afterEach(() => {
    cleanup();
    resetApiAuthHooks();
    vi.restoreAllMocks();
  });

  it('bootstraps session via /auth/refresh on mount', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        json(200, {
          data: {
            accessToken: 'boot-token',
            expiresInSeconds: 900,
            user: mockUser,
          },
        }),
      ),
    );

    render(
      <AuthProvider>
        <StatusConsumer />
      </AuthProvider>,
    );

    expect(screen.getByText('loading')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(`authed:${mockUser.email}`)).toBeInTheDocument();
    });
  });

  it('falls back cleanly to guest when /auth/refresh returns 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        json(401, {
          error: { code: 'REFRESH_INVALID', message: 'Expired' },
          requestId: 'r1',
        }),
      ),
    );

    render(
      <AuthProvider>
        <StatusConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('guest')).toBeInTheDocument();
    });
  });

  it('recovers concurrent 401 API calls with a single refresh call', async () => {
    let refreshCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/auth/refresh')) {
          refreshCount += 1;
          return json(200, {
            data: {
              accessToken: `tok-${refreshCount}`,
              expiresInSeconds: 900,
              user: mockUser,
            },
          });
        }
        const auth = new Headers(init?.headers).get('Authorization');
        if (auth === 'Bearer tok-2') {
          return json(200, { ok: url.endsWith('1') ? 1 : 2 });
        }
        return json(401, {
          error: { code: 'UNAUTHORIZED', message: 'Expired' },
          requestId: 'r2',
        });
      }),
    );

    render(
      <AuthProvider>
        <RefreshRecoveryConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('recovery')).toHaveTextContent(
        JSON.stringify([{ ok: 1 }, { ok: 2 }]),
      );
    });
    // 1 bootstrap refresh + 1 single-flight recovery refresh
    expect(refreshCount).toBe(2);
  });
});
