import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

type EmptyStateVariant = 'empty' | 'error' | 'not-found';

const CLOUD_PATH =
  'M44 86h76a22 22 0 0 0 3-43.8A34 34 0 0 0 58.6 34 26 26 0 0 0 44 86Z';

function CloudIllustration({ variant }: { variant: EmptyStateVariant }) {
  return (
    <svg
      viewBox="0 0 168 120"
      aria-hidden="true"
      className="h-28 w-40 text-highlight"
      fill="none"
    >
      <ellipse cx="84" cy="108" rx="52" ry="6" className="fill-accent" />
      <path
        d={CLOUD_PATH}
        className="fill-card stroke-border"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {variant === 'empty' && (
        <g className="fill-highlight/60">
          <circle cx="70" cy="66" r="3.5" />
          <circle cx="84" cy="66" r="3.5" />
          <circle cx="98" cy="66" r="3.5" />
        </g>
      )}
      {variant === 'error' && (
        <g
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.7"
        >
          <path d="M62 94l-4 9" />
          <path d="M84 94l-4 9" />
          <path d="M106 94l-4 9" />
          <path d="M74 60c4-4 16-4 20 0" />
        </g>
      )}
      {variant === 'not-found' && (
        <g stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round">
          <path d="M126 22l26-10-9 26-7-9-10-7Z" className="fill-card" />
          <path d="M136 29l16-17" />
          <path
            d="M122 30c-14 6-22 4-30 10"
            strokeDasharray="3 5"
            strokeLinecap="round"
            opacity="0.6"
          />
        </g>
      )}
    </svg>
  );
}

type EmptyStateProps = {
  variant?: EmptyStateVariant;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  headingLevel?: 1 | 2 | 3;
  className?: string;
};

export function EmptyState({
  variant = 'empty',
  title,
  description,
  action,
  headingLevel = 2,
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3 px-4 py-10 text-center',
        className,
      )}
    >
      <CloudIllustration variant={variant} />
      <Heading className="font-display text-2xl leading-snug text-foreground sm:text-3xl">
        {title}
      </Heading>
      {description && (
        <p className="max-w-md text-base leading-7 text-muted-foreground">
          {description}
        </p>
      )}
      {action && (
        <div className="mt-2 flex flex-wrap justify-center gap-3">{action}</div>
      )}
    </div>
  );
}
