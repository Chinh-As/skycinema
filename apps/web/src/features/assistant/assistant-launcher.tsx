import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMediaQuery } from '../../hooks/use-media-query';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { AssistantBalloon, type BalloonPhase } from './assistant-balloon';
import type { CloseOptions } from './assistant-panel';
import {
  ASSISTANT_DEMO_STATES,
  useAssistantChat,
  type AssistantDemoState,
} from './use-assistant-chat';

const LAUNCH_MS = 420;
const FLOATING_QUERY = '(min-width: 640px)';

const loadPanel = () => import('./assistant-panel');
const AssistantPanel = lazy(() =>
  loadPanel().then((module) => ({ default: module.AssistantPanel })),
);

function useAssistantDemoState(): AssistantDemoState | null {
  const [searchParams] = useSearchParams();
  if (!import.meta.env.DEV) return null;
  const value = searchParams.get('_assistant');
  return (ASSISTANT_DEMO_STATES as readonly string[]).includes(value ?? '')
    ? (value as AssistantDemoState)
    : null;
}

export function AssistantLauncher() {
  const reduced = useReducedMotion();
  const floating = useMediaQuery(FLOATING_QUERY);
  const chat = useAssistantChat(useAssistantDemoState());
  const panelId = useId();
  const balloonRef = useRef<HTMLButtonElement>(null);
  const launchTimer = useRef(0);
  const restoreFocus = useRef(false);
  const [phase, setPhase] = useState<BalloonPhase>('rest');
  const [mounted, setMounted] = useState(false);
  const open = phase === 'away';

  useEffect(() => () => window.clearTimeout(launchTimer.current), []);

  useEffect(() => {
    if (open || !restoreFocus.current) return;
    restoreFocus.current = false;
    balloonRef.current?.focus({ preventScroll: true });
  }, [open]);

  const openPanel = () => {
    if (phase === 'launch' || open) return;
    setMounted(true);
    if (reduced) {
      setPhase('away');
      return;
    }
    setPhase('launch');
    launchTimer.current = window.setTimeout(() => setPhase('away'), LAUNCH_MS);
  };

  const closePanel = ({ restoreFocus: shouldRestore }: CloseOptions) => {
    if (!open) return;
    restoreFocus.current = shouldRestore;
    setPhase('return');
  };

  return (
    <>
      <AssistantBalloon
        ref={balloonRef}
        phase={phase}
        expanded={open}
        controlsId={mounted ? panelId : undefined}
        onActivate={openPanel}
        onIntent={() => void loadPanel()}
      />
      {mounted && (
        <Suspense fallback={null}>
          <AssistantPanel
            id={panelId}
            open={open}
            floating={floating}
            chat={chat}
            onClose={closePanel}
          />
        </Suspense>
      )}
    </>
  );
}
