import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

type TableProps = ComponentProps<'table'> & { wrapperClassName?: string };

export function Table({ className, wrapperClassName, ...props }: TableProps) {
  return (
    <div
      className={cn(
        'relative overflow-x-auto rounded-panel border border-border bg-card',
        wrapperClassName,
      )}
    >
      <table
        className={cn(
          'w-full border-collapse text-left text-sm text-foreground [&_tbody_tr]:border-t [&_tbody_tr]:border-border [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-accent/40 [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle [&_th]:px-4 [&_th]:py-3 [&_th]:font-semibold [&_thead]:bg-muted',
          className,
        )}
        {...props}
      />
    </div>
  );
}
