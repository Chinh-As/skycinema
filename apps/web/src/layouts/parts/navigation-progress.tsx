import { useEffect, useState } from 'react';
import { useNavigation } from 'react-router';

const SHOW_AFTER_MS = 150;

function ProgressBar() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), SHOW_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!visible) return null;
  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] overflow-hidden bg-primary/15"
    >
      <span className="sr-only">Đang mở trang</span>
      <span
        aria-hidden="true"
        className="block h-full w-full origin-left bg-highlight motion-safe:animate-[navigation-progress_12s_cubic-bezier(0.1,0.7,0.2,1)_forwards]"
      />
    </div>
  );
}

export function NavigationProgress() {
  const navigation = useNavigation();
  return navigation.state === 'loading' ? <ProgressBar /> : null;
}
