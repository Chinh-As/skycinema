import type { LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { Select } from '../../../components/ui/select';
import { cn } from '../../../lib/utils';

type FilterSelectProps<T extends string> = {
  label: string;
  icon: LucideIcon;
  value: T | null | undefined;
  onChange: (value: T | null) => void;
  allLabel: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
};

export function FilterSelect<T extends string>({
  label,
  icon: Icon,
  value,
  onChange,
  allLabel,
  disabled,
  className,
  children,
}: FilterSelectProps<T>) {
  const id = useId();
  return (
    <div className={cn('relative min-w-0', className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Icon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Select
        id={id}
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => onChange((event.target.value || null) as T | null)}
        className="truncate rounded-full pr-9 pl-9.5 text-base sm:text-[15px]"
      >
        <option value="">{allLabel}</option>
        {children}
      </Select>
    </div>
  );
}
