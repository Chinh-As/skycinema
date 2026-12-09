import { useSyncExternalStore } from 'react';

export const MOTION_STORAGE_KEY = 'skycinema.motion';
const MOTION_EVENT = 'skycinema:motion';

function applyPaused(paused: boolean) {
  const root = document.documentElement;
  if (paused) root.dataset.motion = 'paused';
  else delete root.dataset.motion;
}

function persistPaused(paused: boolean) {
  try {
    localStorage.setItem(MOTION_STORAGE_KEY, paused ? 'paused' : 'on');
    return true;
  } catch {
    return false;
  }
}

export function setMotionPaused(paused: boolean) {
  applyPaused(paused);
  persistPaused(paused);
  window.dispatchEvent(new Event(MOTION_EVENT));
}

function subscribe(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== MOTION_STORAGE_KEY) return;
    applyPaused(event.newValue === 'paused');
    onChange();
  };
  window.addEventListener(MOTION_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(MOTION_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

function getSnapshot() {
  return document.documentElement.dataset.motion === 'paused';
}

export function useMotionPaused() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
