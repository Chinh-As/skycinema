import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../../../lib/utils';

type PlaneHeadingProps = {
  level: 1 | 2;
  children: ReactNode;
} & Omit<ComponentProps<'h2'>, 'children'>;

function PaperPlane() {
  return (
    <svg
      viewBox="0 0 236 56"
      fill="none"
      aria-hidden="true"
      className="w-28 shrink-0 overflow-visible sm:w-36 xl:w-44"
    >
      <path
        className="plane-trail-line"
        d="M2 32c22-2 38 6 58 5 24-1 34-12 30-22-3-8-15-9-20-1-6 10 6 25 26 30 30 8 62 2 92-15"
        strokeWidth="2"
        strokeDasharray="6 5"
        strokeLinecap="round"
      />
      <g className="plane-trail-plane">
        <path d="M176 20 234 2l-24 32-9-10z" fill="#ffd45e" />
        <path d="M176 20 234 2l-33 22-6 14z" fill="#f0b13a" />
        <path d="M201 24 234 2l-39 36z" fill="#c27f1e" />
      </g>
    </svg>
  );
}

export function PlaneHeading({
  level,
  children,
  className,
  ...props
}: PlaneHeadingProps) {
  const Heading = `h${level}` as const;
  return (
    <div className="flex min-w-0 items-center gap-3 sm:gap-5">
      <Heading
        className={cn(
          'font-display whitespace-nowrap text-foreground focus:outline-none',
          level === 1
            ? 'text-[32px] md:text-[39px] xl:text-[46px]'
            : 'text-[30px] md:text-[36px]',
          'leading-tight',
          className,
        )}
        {...props}
      >
        {children}
      </Heading>
      <PaperPlane />
    </div>
  );
}
