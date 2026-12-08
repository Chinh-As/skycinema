import type { ComponentProps } from 'react';
import { cn } from '../../lib/utils';

export const fieldControlClasses =
  'w-full rounded-control border border-field bg-card px-3 text-base text-foreground transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:border-locked disabled:bg-muted disabled:text-locked-foreground aria-invalid:border-destructive';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      className={cn(fieldControlClasses, 'min-h-11', className)}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      className={cn(
        fieldControlClasses,
        'min-h-24 py-2.5 leading-6',
        className,
      )}
      {...props}
    />
  );
}
