const STORAGE_KEY = 'skycinema.preview-session';

export function readPreviewSignedIn(): boolean {
  try {
    return sessionStorage.getItem(STORAGE_KEY) === 'signed-in';
  } catch {
    return false;
  }
}

export function writePreviewSignedIn(signedIn: boolean): boolean {
  try {
    if (signedIn) sessionStorage.setItem(STORAGE_KEY, 'signed-in');
    else sessionStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
