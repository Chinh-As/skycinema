import { cn } from '../../lib/utils';

export const LOGO_CLOUD_PATH =
  'M6.5 17a3.5 3.5 0 0 1-.6-6.95 5.5 5.5 0 0 1 10.6-1.3A4 4 0 0 1 17.5 17Z';
export const LOGO_STAND_PATH = 'M9 17v4M15 17v4M6 21h12';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn('size-7 shrink-0', className)}
    >
      <path d={LOGO_CLOUD_PATH} />
      <path d={LOGO_STAND_PATH} />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-2 font-display text-[1.625rem] leading-none',
        className,
      )}
    >
      <LogoMark />
      <span>SkyCinema</span>
    </span>
  );
}
