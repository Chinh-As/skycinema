import type { PointerEvent, ReactNode } from 'react';
import { cn } from '../../lib/utils';

function followPointer(event: PointerEvent<HTMLDivElement>) {
  if (event.pointerType !== 'mouse') return;
  const box = event.currentTarget.getBoundingClientRect();
  const x = ((event.clientX - box.left) / box.width) * 100;
  const y = ((event.clientY - box.top) / box.height) * 100;
  event.currentTarget.style.setProperty('--sun-x', `${x.toFixed(1)}%`);
  event.currentTarget.style.setProperty('--sun-y', `${y.toFixed(1)}%`);
}

export function Sunlit({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      onPointerMove={followPointer}
      className={cn('sunlit relative isolate overflow-hidden', className)}
    >
      {children}
      <span aria-hidden="true" className="sunlit-glow" />
      <span aria-hidden="true" className="sunlit-sheen" />
    </div>
  );
}
