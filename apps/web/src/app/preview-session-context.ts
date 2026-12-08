import { createContext, useContext } from 'react';

export type PreviewSession = {
  signedIn: boolean;
  displayName: string;
  initials: string;
  signIn: () => void;
  signOut: () => void;
};

export const PreviewSessionContext = createContext<PreviewSession | null>(null);

export function usePreviewSession() {
  const value = useContext(PreviewSessionContext);
  if (!value) {
    throw new Error(
      'usePreviewSession phải được dùng bên trong PreviewSessionProvider',
    );
  }
  return value;
}
