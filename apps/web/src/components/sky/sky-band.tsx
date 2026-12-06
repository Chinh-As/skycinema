import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

export function SkyBand({
  title,
  children,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'relative isolate overflow-hidden bg-linear-to-b from-sky-from to-sky-to',
        className,
      )}
    >
      <img
        src="/images/sky/cloud-02.webp"
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none absolute top-1/2 -right-16 -z-10 w-[min(78vw,680px)] -translate-y-1/2 select-none motion-safe:animate-[cloud-drift_45s_ease-in-out_infinite_alternate]"
      />
      <div className="page-container flex min-h-[94px] items-center py-4 md:min-h-[100px] xl:min-h-[118px]">
        <h1 className="font-display text-[39px] leading-tight text-foreground xl:text-[51px]">
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}
