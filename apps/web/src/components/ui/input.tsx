import type { InputHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'min-h-11 w-full rounded-lg border border-border bg-card px-3.5 text-sm text-foreground placeholder:text-slate-400 transition-[border-color,box-shadow] duration-150 ease-out focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary disabled:cursor-not-allowed disabled:bg-surface-subtle disabled:text-muted-foreground sm:text-base',
        className,
      )}
      {...props}
    />
  );
}
