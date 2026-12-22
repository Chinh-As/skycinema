import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { PreviewSessionContext } from './preview-session-context';

const PREVIEW_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_ENABLE_PREVIEW === 'true';

type PreviewRuntime = typeof import('./preview-session-runtime');

export function PreviewSessionProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(false);
  const runtimeRef = useRef<PreviewRuntime | null>(null);

  useEffect(() => {
    if (!PREVIEW_ENABLED) return;
    let active = true;
    void import('./preview-session-runtime').then((mod) => {
      if (!active) return;
      runtimeRef.current = mod;
      setSignedIn(mod.readPreviewSignedIn());
    });
    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(() => {
    if (!PREVIEW_ENABLED) return;
    if (runtimeRef.current) {
      runtimeRef.current.writePreviewSignedIn(true);
    } else {
      void import('./preview-session-runtime').then((mod) => {
        runtimeRef.current = mod;
        mod.writePreviewSignedIn(true);
      });
    }
    setSignedIn(true);
  }, []);

  const signOut = useCallback(() => {
    if (!PREVIEW_ENABLED) return;
    if (runtimeRef.current) {
      runtimeRef.current.writePreviewSignedIn(false);
    } else {
      void import('./preview-session-runtime').then((mod) => {
        runtimeRef.current = mod;
        mod.writePreviewSignedIn(false);
      });
    }
    setSignedIn(false);
  }, []);

  const value = useMemo(
    () => ({
      signedIn,
      displayName: 'Khách mẫu',
      initials: 'KM',
      signIn,
      signOut,
    }),
    [signedIn, signIn, signOut],
  );

  return (
    <PreviewSessionContext value={value}>{children}</PreviewSessionContext>
  );
}
