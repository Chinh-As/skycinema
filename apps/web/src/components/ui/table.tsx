import type { TableHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';
export function Table({
  className,
  ...props
}: TableHTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table
        className={cn(
          'w-full text-left text-sm [&_th]:p-3 [&_td]:p-3 [&_tr]:border-b [&_tr]:border-border',
          className,
        )}
        {...props}
      />
    </div>
  );
}
