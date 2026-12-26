import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { SkyCloud } from './sky-cloud';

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
    <div className={cn('relative isolate overflow-hidden', className)}>
      <SkyCloud
        cloud={2}
        className="top-1/2 -right-16 -z-10 w-[min(78vw,680px)] -translate-y-1/2 motion-safe:animate-[cloud-drift_45s_ease-in-out_infinite_alternate]"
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
