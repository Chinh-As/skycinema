import type { ComponentProps } from 'react';
import { cn } from '../../../lib/utils';
import { pillClasses, pillTones } from './pill-styles';

export function FilterChip({
  pressed,
  className,
  ...props
}: ComponentProps<'button'> & { pressed: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={cn(
        pillClasses,
        pressed ? pillTones.selected : pillTones.glass,
        className,
      )}
      {...props}
    />
  );
}
