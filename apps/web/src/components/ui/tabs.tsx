import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

export type TabItem<T extends string> = { value: T; label: ReactNode };

type TabsProps<T extends string> = {
  items: readonly TabItem<T>[];
  value: T;
  onValueChange: (value: T) => void;
  label: string;
  idBase: string;
  variant?: 'underline' | 'display' | 'segmented';
  className?: string;
};

const listClasses = {
  underline: 'flex gap-6 border-b border-border',
  display: 'flex items-end gap-6 border-b border-border sm:gap-10',
  segmented:
    'inline-flex gap-1 rounded-control border border-border bg-card p-1',
};

const tabClasses = {
  underline:
    'relative -mb-px min-h-11 px-0.5 text-sm font-semibold text-muted-foreground transition-colors duration-150 hover:text-foreground aria-selected:text-foreground aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:h-0.5 aria-selected:after:bg-highlight',
  display:
    'relative -mb-px pb-2 font-display text-[22px] leading-tight text-muted-foreground transition-colors duration-150 hover:text-foreground aria-selected:text-foreground aria-selected:after:absolute aria-selected:after:inset-x-0 aria-selected:after:bottom-0 aria-selected:after:h-[3px] aria-selected:after:bg-highlight sm:text-[33px]',
  segmented:
    'min-h-10 rounded-[6px] px-4 text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-accent aria-selected:bg-primary aria-selected:text-primary-foreground',
};

export function tabId(idBase: string, value: string) {
  return `${idBase}-tab-${value}`;
}

export function tabPanelProps(idBase: string, value: string) {
  return {
    role: 'tabpanel' as const,
    id: `${idBase}-panel-${value}`,
    'aria-labelledby': tabId(idBase, value),
    tabIndex: 0,
  };
}

export function Tabs<T extends string>({
  items,
  value,
  onValueChange,
  label,
  idBase,
  variant = 'underline',
  className,
}: TabsProps<T>) {
  const tabRefs = useRef(new Map<T, HTMLButtonElement>());

  function handleKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    const lastIndex = items.length - 1;
    const nextIndex = {
      ArrowRight: index === lastIndex ? 0 : index + 1,
      ArrowLeft: index === 0 ? lastIndex : index - 1,
      Home: 0,
      End: lastIndex,
    }[event.key];
    if (nextIndex === undefined) return;
    event.preventDefault();
    const nextItem = items[nextIndex];
    if (!nextItem) return;
    const next = nextItem.value;
    onValueChange(next);
    tabRefs.current.get(next)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cn(listClasses[variant], className)}
    >
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            ref={(node) => {
              if (node) tabRefs.current.set(item.value, node);
              else tabRefs.current.delete(item.value);
            }}
            type="button"
            role="tab"
            id={tabId(idBase, item.value)}
            aria-selected={selected}
            aria-controls={`${idBase}-panel-${item.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onValueChange(item.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={tabClasses[variant]}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
