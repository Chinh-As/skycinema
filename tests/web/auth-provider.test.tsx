// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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

function RequestRecoveryConsumer() {
  const { isLoading, authenticatedRequest } = useAuth();
  const [result, setResult] = useState('pending');
  useEffect(() => {
    if (isLoading) return;
    void authenticatedRequest('/protected')
      .then((value) => setResult(JSON.stringify(value)))
      .catch(() => setResult('error'));
  }, [isLoading, authenticatedRequest]);
  return <div data-testid="request-recovery">{result}</div>;
}

function LogoutRaceConsumer() {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  return (
    <div>
      <div data-testid="status">
        {isLoading
          ? 'loading'
          : isAuthenticated
            ? `authed:${user?.email}`
            : 'guest'}
      </div>
      <button type="button" onClick={() => void logout()}>
        logout
      </button>
    </div>
  );
}

function SetSessionConsumer() {
  const { isLoading, isAuthenticated, setSession } = useAuth();
  return (
    <div>
      <div data-testid="auth-state">
        {isLoading ? 'loading' : isAuthenticated ? 'authed' : 'guest'}
      </div>
      <button
        type="button"
        onClick={() =>
          setSession({
            accessToken: 'login-token',
            expiresInSeconds: 900,
            user: mockUser,
          })
        }
      >
        sign-in
      </button>
    </div>
  );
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

  it('does not resurrect a logged-out session when an in-flight bootstrap refresh resolves and clears the query cache', async () => {
    let resolveRefresh!: (value: Response) => void;
    const refreshResponse = new Promise<Response>((resolve) => {
      resolveRefresh = resolve;
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/refresh')) {
          return refreshResponse;
        }
        if (url.endsWith('/auth/logout')) {
          return json(200, { data: { message: 'Đăng xuất thành công' } });
        }
        return json(404, {
          error: { code: 'NOT_FOUND', message: 'Not found' },
          requestId: 'r3',
        });
      }),
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(['cached-admin-data'], { secret: true });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <LogoutRaceConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    screen.getByRole('button', { name: 'logout' }).click();
    await waitFor(() => {
      expect(queryClient.getQueryData(['cached-admin-data'])).toBeUndefined();
    });
    resolveRefresh(
      json(200, {
        data: {
          accessToken: 'stale-token',
          expiresInSeconds: 900,
          user: mockUser,
        },
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId('status')).toHaveTextContent('guest');
    });
  });

  it('refreshes only once and retries cleanly when authenticatedRequest hits a 401', async () => {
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
        if (url.endsWith('/protected')) {
          const auth = new Headers(init?.headers).get('Authorization');
          if (auth === 'Bearer tok-2') {
            return json(200, { ok: true });
          }
          return json(401, {
            error: { code: 'UNAUTHORIZED', message: 'Expired' },
            requestId: 'r4',
          });
        }
        return json(404, {
          error: { code: 'NOT_FOUND', message: 'Not found' },
          requestId: 'r5',
        });
      }),
    );

    render(
      <AuthProvider>
        <RequestRecoveryConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('request-recovery')).toHaveTextContent(
        JSON.stringify({ ok: true }),
      );
    });
    // 1 bootstrap refresh + 1 recovery refresh
    expect(refreshCount).toBe(2);
  });

  it('does not perform a second refresh when a 401 retry is still rejected', async () => {
    let refreshCount = 0;
    let protectedCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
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
        if (url.endsWith('/protected')) {
          protectedCalls += 1;
          return json(401, {
            error: { code: 'UNAUTHORIZED', message: 'Still expired' },
            requestId: 'r6',
          });
        }
        return json(404, {
          error: { code: 'NOT_FOUND', message: 'Not found' },
          requestId: 'r7',
        });
      }),
    );

    render(
      <AuthProvider>
        <RequestRecoveryConsumer />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('request-recovery')).toHaveTextContent('error');
    });
    // 1 bootstrap refresh + 1 recovery refresh (no second refresh in authenticatedRequest)
    expect(refreshCount).toBe(2);
    expect(protectedCalls).toBe(2);
  });

  it('clears cached guest queries when transitioning from guest to authenticated via setSession', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        json(401, {
          error: { code: 'REFRESH_INVALID', message: 'Guest' },
          requestId: 'r8',
        }),
      ),
    );
    const queryClient = new QueryClient();
    queryClient.setQueryData(['booking-checkout', null, 'b-1'], {
      masked: true,
    });

    render(
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <SetSessionConsumer />
        </AuthProvider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('guest');
    });
    expect(queryClient.getQueryData(['booking-checkout', null, 'b-1'])).toEqual(
      { masked: true },
    );

    screen.getByRole('button', { name: 'sign-in' }).click();

    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('authed');
    });
    expect(
      queryClient.getQueryData(['booking-checkout', null, 'b-1']),
    ).toBeUndefined();
  });
});
