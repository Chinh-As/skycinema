import { useEffect, useEffectEvent, useState, type RefObject } from 'react';
import type { AssistantPage } from './assistant-pages';
import { coversControls } from './use-balloon-position';

const STORAGE_KEY = 'skycinema-may-invited';
const MUTED = 'muted';
const APPEAR_MS = 6000;
const STAY_MS = 9000;
const BUBBLE = { width: 280, height: 90 };

function invitedPages() {
  try {
    return window.sessionStorage.getItem(STORAGE_KEY)?.split(',') ?? [];
  } catch {
    return [MUTED];
  }
}

function remember(entry: string) {
  try {
    const entries = new Set([...invitedPages(), entry]);
    window.sessionStorage.setItem(STORAGE_KEY, [...entries].join(','));
  } catch {
    return;
  }
}

function wasInvited(pageId: string) {
  const pages = invitedPages();
  return pages.includes(MUTED) || pages.includes(pageId);
}

function isFillingForm() {
  return (
    document.activeElement?.matches('#content :is(input, select, textarea)') ??
    false
  );
}

function hidesControls(node: HTMLElement) {
  const { left, bottom } = node.getBoundingClientRect();
  return coversControls({
    left: left - BUBBLE.width,
    right: left,
    top: bottom - BUBBLE.height,
    bottom,
  });
}

type InviteOptions = {
  page: AssistantPage;
  narrow: boolean;
  blocked: boolean;
};

export function useAssistantInvite(
  containerRef: RefObject<HTMLElement | null>,
  { page, narrow, blocked }: InviteOptions,
) {
  const [shownFor, setShownFor] = useState<string | null>(null);
  const canInvite =
    page.invite !== null && !blocked && !(narrow && page.isBooking);
  const isInviting = canInvite && shownFor === page.id;

  const invite = useEffectEvent(() => {
    const node = containerRef.current;
    if (!node || wasInvited(page.id)) return;
    if (isFillingForm() || hidesControls(node)) return;
    remember(page.id);
    setShownFor(page.id);
  });

  useEffect(() => {
    if (!canInvite || isInviting || wasInvited(page.id)) return;
    const timer = window.setInterval(invite, APPEAR_MS);
    return () => window.clearInterval(timer);
  }, [canInvite, isInviting, page.id]);

  useEffect(() => {
    if (!isInviting) return;
    const timer = window.setInterval(() => {
      if (containerRef.current?.matches(':hover, :focus-within')) return;
      setShownFor(null);
    }, STAY_MS);
    return () => window.clearInterval(timer);
  }, [containerRef, isInviting]);

  return {
    text: isInviting ? page.invite : null,
    accept: () => {
      remember(page.id);
      setShownFor(null);
    },
    mute: () => {
      remember(MUTED);
      setShownFor(null);
    },
  };
}
