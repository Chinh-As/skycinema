import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { PreviewSessionContext } from './preview-session-context';

const STORAGE_KEY = 'skycinema.preview-session';

function readSignedIn() {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === 'signed-in';
  } catch {
    return false;
  }
}

function writeSignedIn(signedIn: boolean) {
  try {
    if (signedIn) sessionStorage.setItem(STORAGE_KEY, 'signed-in');
    else sessionStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function PreviewSessionProvider({ children }: { children: ReactNode }) {
  const [signedIn, setSignedIn] = useState(readSignedIn);

  const signIn = useCallback(() => {
    writeSignedIn(true);
    setSignedIn(true);
  }, []);

  const signOut = useCallback(() => {
    writeSignedIn(false);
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
