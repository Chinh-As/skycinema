import { ArrowUp } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { Button } from '../../../components/ui/button';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';

function subscribe(onChange: () => void) {
  window.addEventListener('scroll', onChange, { passive: true });
  return () => window.removeEventListener('scroll', onChange);
}

export function BackToTop() {
  const reduced = useReducedMotion();
  const visible = useSyncExternalStore(
    subscribe,
    () => window.scrollY > window.innerHeight,
    () => false,
  );
  if (!visible) return null;

  return (
    <Button
      variant="secondary"
      size="icon"
      aria-label="Về đầu trang"
      onClick={() => {
        window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
        document.getElementById('content')?.focus({ preventScroll: true });
      }}
      className="fixed bottom-4 left-4 z-30 rounded-full shadow-float md:bottom-6 md:left-6"
    >
      <ArrowUp aria-hidden="true" />
    </Button>
  );
}
