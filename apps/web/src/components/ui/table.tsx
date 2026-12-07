import type { TableHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export function Table({
  className,
  ...props
}: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-card">
      <table
        className={cn(
          'w-full border-collapse text-left text-sm [&_thead_tr]:bg-surface-subtle [&_th]:px-4 [&_th]:py-3.5 [&_th]:font-semibold [&_th]:text-muted-foreground [&_td]:px-4 [&_td]:py-3.5 [&_tbody_tr]:border-t [&_tbody_tr]:border-border [&_tbody_tr]:transition-[background-color] [&_tbody_tr]:duration-150 [&_tbody_tr:hover]:bg-sky-50/50',
          className,
        )}
        {...props}
      />
    </div>
  );
}
