import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Keep offscreen sections out of the initial render, mount before scrolling in.
 * Focus/click also activates the section so keyboard and anchor links work. */
export function ViewportSection({
  children,
  fallback,
  className,
}: {
  children: ReactNode;
  fallback: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready) return;
    const target = ref.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [ready]);
  return (
    <div
      ref={ref}
      className={className}
      onFocus={() => setReady(true)}
      onPointerEnter={() => setReady(true)}
    >
      {ready || typeof IntersectionObserver === 'undefined'
        ? children
        : fallback}
    </div>
  );
}
