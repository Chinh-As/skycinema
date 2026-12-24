import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import type { AuthSessionResponse, AuthUser } from '@skycinema/contracts';
import {
  ApiError,
  apiRequest,
  setAuthRefreshHandler,
  setAuthTokenProvider,
} from '../../lib/api';
import { logoutSession, refreshSession } from './api';

type AuthSession = {
  user: AuthUser;
  accessToken: string;
};

type AuthContextValue = {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  isLoading: boolean;
  setSession: (session: AuthSessionResponse['data']) => void;
  updateUser: (user: AuthUser) => void;
  refreshAccessToken: () => Promise<string | null>;
  authenticatedRequest: (
    path: string,
    options?: RequestInit,
  ) => Promise<unknown>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// Shared promise deduplicates concurrent refresh requests (including React StrictMode mounts).
let inflightRefreshPromise: Promise<AuthSessionResponse['data'] | null> | null =
  null;

async function runSingleRefresh(): Promise<AuthSessionResponse['data'] | null> {
  if (!inflightRefreshPromise) {
    inflightRefreshPromise = refreshSession()
      .then((res) => res.data)
      .catch(() => null)
      .finally(() => {
        inflightRefreshPromise = null;
      });
  }
  return inflightRefreshPromise;
}

export function getUserInitials(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return 'U';
  }
  if (words.length === 1) {
    return words[0]!.slice(0, 2).toUpperCase();
  }
  return (words[0]![0]! + words[words.length - 1]![0]!).toUpperCase();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<AuthSession | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const sessionRef = useRef<AuthSession | null>(null);
  const authGenerationRef = useRef(0);
  const queryClient = useContext(QueryClientContext);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const setSession = useCallback(
    (data: AuthSessionResponse['data']) => {
      authGenerationRef.current += 1;
      const previousUserId = sessionRef.current?.user.id ?? null;
      const next = { user: data.user, accessToken: data.accessToken };
      sessionRef.current = next;
      setSessionState(next);
      if (previousUserId && previousUserId !== data.user.id) {
        queryClient?.clear();
      }
    },
    [queryClient],
  );

  const updateUser = useCallback((user: AuthUser) => {
    setSessionState((current) => {
      if (!current) {
        return current;
      }
      const next = { ...current, user };
      sessionRef.current = next;
      return next;
    });
  }, []);

  const refreshAccessToken = useCallback(async (): Promise<string | null> => {
    const gen = authGenerationRef.current;
    const nextData = await runSingleRefresh();
    if (gen !== authGenerationRef.current) {
      return sessionRef.current?.accessToken ?? null;
    }
    if (!nextData) {
      sessionRef.current = null;
      setSessionState(null);
      return null;
    }
    const next = { user: nextData.user, accessToken: nextData.accessToken };
    sessionRef.current = next;
    setSessionState(next);
    return next.accessToken;
  }, []);

  useEffect(() => {
    setAuthTokenProvider(() => sessionRef.current?.accessToken ?? null);
    setAuthRefreshHandler(refreshAccessToken);
    return () => {
      setAuthRefreshHandler(null);
      setAuthTokenProvider(() => null);
    };
  }, [refreshAccessToken]);

  useEffect(() => {
    let active = true;
    const gen = authGenerationRef.current;
    void runSingleRefresh().then((data) => {
      if (!active) {
        return;
      }
      if (gen === authGenerationRef.current && data) {
        const next = { user: data.user, accessToken: data.accessToken };
        sessionRef.current = next;
        setSessionState(next);
      }
      setIsBootstrapping(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const authenticatedRequest = useCallback(
    async (path: string, options: RequestInit = {}): Promise<unknown> => {
      let token = sessionRef.current?.accessToken ?? null;
      if (!token) {
        token = await refreshAccessToken();
      }
      if (!token) {
        throw new ApiError({
          status: 401,
          code: 'UNAUTHORIZED',
          message: 'Vui lòng đăng nhập để tiếp tục',
        });
      }

      return apiRequest(path, { ...options, accessToken: token });
    },
    [refreshAccessToken],
  );

  const logout = useCallback(async () => {
    authGenerationRef.current += 1;
    try {
      await logoutSession();
    } catch {
      // Clear local session state even if network logout fails.
    } finally {
      sessionRef.current = null;
      setSessionState(null);
      queryClient?.clear();
    }
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      accessToken: session?.accessToken ?? null,
      isAuthenticated: Boolean(session),
      isBootstrapping,
      isLoading: isBootstrapping,
      setSession,
      updateUser,
      refreshAccessToken,
      authenticatedRequest,
      logout,
    }),
    [
      session,
      isBootstrapping,
      setSession,
      updateUser,
      refreshAccessToken,
      authenticatedRequest,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth phải được sử dụng bên trong AuthProvider');
  }
  return context;
}
