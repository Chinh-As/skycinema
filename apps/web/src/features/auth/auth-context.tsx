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
import type { AuthSessionResponse, AuthUser } from '@skycinema/contracts';
import { setAuthRefreshHandler, setAuthTokenProvider } from '../../lib/api';
import { logoutAccount, refreshSession } from './api';

type AuthSession = {
  user: AuthUser;
  accessToken: string;
};

type AuthContextValue = {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setSession: (session: AuthSessionResponse['data']) => void;
  updateUser: (user: AuthUser) => void;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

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

function isDemoPaymentPreview(): boolean {
  return (
    window.location.pathname.startsWith('/payments') &&
    new URLSearchParams(window.location.search)
      .get('bookingRef')
      ?.startsWith('SKY-DEMO-') === true
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(() => !isDemoPaymentPreview());
  const tokenRef = useRef<string | null>(null);
  const authEpochRef = useRef(0);

  const setSession = useCallback((data: AuthSessionResponse['data']) => {
    authEpochRef.current += 1;
    tokenRef.current = data.accessToken;
    setSessionState({
      user: data.user,
      accessToken: data.accessToken,
    });
    setIsLoading(false);
  }, []);

  const updateUser = useCallback((user: AuthUser) => {
    setSessionState((prev) => (prev ? { ...prev, user } : prev));
  }, []);

  const clearSession = useCallback(() => {
    authEpochRef.current += 1;
    tokenRef.current = null;
    setSessionState(null);
    setIsLoading(false);
  }, []);

  const logout = useCallback(() => {
    clearSession();
    void logoutAccount().catch(() => {
      // Cookie cleanup best-effort; local session is already cleared.
    });
  }, [clearSession]);

  useEffect(() => {
    setAuthTokenProvider(() => tokenRef.current);
    setAuthRefreshHandler(async () => {
      try {
        const res = await refreshSession();
        tokenRef.current = res.data.accessToken;
        setSessionState({
          user: res.data.user,
          accessToken: res.data.accessToken,
        });
        return res.data.accessToken;
      } catch {
        clearSession();
        return null;
      }
    });

    if (isDemoPaymentPreview()) {
      return () => {
        setAuthRefreshHandler(null);
        setAuthTokenProvider(() => null);
      };
    }

    let active = true;
    const authEpoch = authEpochRef.current;
    void refreshSession()
      .then((res) => {
        if (!active || authEpoch !== authEpochRef.current) return;
        tokenRef.current = res.data.accessToken;
        setSessionState({
          user: res.data.user,
          accessToken: res.data.accessToken,
        });
      })
      .catch(() => {
        if (!active || authEpoch !== authEpochRef.current) return;
        clearSession();
      })
      .finally(() => {
        if (active && authEpoch === authEpochRef.current) {
          setIsLoading(false);
        }
      });

    return () => {
      active = false;
      setAuthRefreshHandler(null);
      setAuthTokenProvider(() => null);
    };
  }, [clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      accessToken: session?.accessToken ?? null,
      isAuthenticated: Boolean(session),
      isLoading,
      setSession,
      updateUser,
      logout,
    }),
    [session, isLoading, setSession, updateUser, logout],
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
