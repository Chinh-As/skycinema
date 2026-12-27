import { ChevronDown, type LucideIcon } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '../../../lib/utils';

const TYPEAHEAD_RESET_MS = 600;

export type PickerOption = {
  id: string;
  text: string;
  content: ReactNode;
  disabled?: boolean;
};

export type PickerGroup = { label?: string; options: PickerOption[] };

type BookingPickerProps = {
  label: string;
  icon: LucideIcon;
  placeholder: string;
  groups: PickerGroup[];
  value: string;
  valueText?: string;
  open: boolean;
  muted?: boolean;
  status?: string;
  layout?: 'list' | 'grid';
  triggerRef: RefObject<HTMLButtonElement | null>;
  panelClassName?: string;
  onOpen: () => void;
  onClose: () => void;
  onSelect: (id: string, byPointer: boolean) => void;
};

function searchable(text: string) {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase();
}

export function BookingPicker({
  label,
  icon: Icon,
  placeholder,
  groups,
  value,
  valueText,
  open,
  muted = false,
  status,
  layout = 'list',
  triggerRef,
  panelClassName,
  onOpen,
  onClose,
  onSelect,
}: BookingPickerProps) {
  const baseId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const [activeId, setActiveId] = useState<string | null>(null);

  const enabled = groups
    .flatMap((group) => group.options)
    .filter((option) => !option.disabled);
  const active =
    enabled.find((option) => option.id === activeId) ??
    enabled.find((option) => option.id === value) ??
    enabled[0];
  const optionId = (id: string) => `${baseId}-option-${id}`;
  const listId = `${baseId}-list`;
  const labelId = `${baseId}-label`;

  useEffect(() => {
    if (!open) return;
    panelRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [open]);

  function openList() {
    setActiveId(value || null);
    onOpen();
  }

  function moveTo(option: PickerOption | undefined) {
    if (!option) return;
    setActiveId(option.id);
    document
      .getElementById(optionId(option.id))
      ?.scrollIntoView?.({ block: 'nearest' });
  }

  function moveBy(step: number) {
    const index = active ? enabled.indexOf(active) : -1;
    moveTo(enabled[Math.min(Math.max(index + step, 0), enabled.length - 1)]);
  }

  function typeahead(key: string, now: number) {
    const previous =
      now - typed.current.at < TYPEAHEAD_RESET_MS ? typed.current.text : '';
    const text = previous + searchable(key);
    typed.current = { text, at: now };
    moveTo(
      enabled.find((option) =>
        searchable(option.text)
          .split(/\s+/)
          .some((_, index, words) =>
            words.slice(index).join(' ').startsWith(text),
          ),
      ),
    );
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) {
        event.preventDefault();
        openList();
      }
      return;
    }
    if (key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      if (active) onSelect(active.id, false);
    } else if (
      key === 'ArrowDown' ||
      (layout === 'grid' && key === 'ArrowRight')
    ) {
      event.preventDefault();
      moveBy(1);
    } else if (
      key === 'ArrowUp' ||
      (layout === 'grid' && key === 'ArrowLeft')
    ) {
      event.preventDefault();
      moveBy(-1);
    } else if (key === 'Home') {
      event.preventDefault();
      moveTo(enabled[0]);
    } else if (key === 'End') {
      event.preventDefault();
      moveTo(enabled.at(-1));
    } else if (
      key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      typeahead(key, event.timeStamp);
    }
  }

  function renderOption(option: PickerOption) {
    const selected = option.id === value;
    return (
      // eslint-disable-next-line jsx-a11y/click-events-have-key-events
      <div
        key={option.id}
        id={optionId(option.id)}
        role="option"
        tabIndex={-1}
        aria-selected={selected}
        aria-disabled={option.disabled || undefined}
        onClick={() => {
          if (!option.disabled) onSelect(option.id, true);
        }}
        onPointerMove={() => {
          if (!option.disabled && option.id !== activeId)
            setActiveId(option.id);
        }}
        className={cn(
          'cursor-pointer rounded-[10px] text-left transition-colors duration-100',
          layout === 'grid' ? 'border border-border px-3 py-2' : 'px-3 py-2.5',
          option.id === active?.id && 'bg-accent text-accent-foreground',
          selected && 'font-semibold ring-1 ring-highlight ring-inset',
          option.disabled &&
            'cursor-not-allowed border-transparent bg-muted text-muted-foreground',
        )}
      >
        {option.content}
      </div>
    );
  }

  return (
    <div
      className="relative min-w-0 xl:not-first:before:absolute xl:not-first:before:inset-y-1 xl:not-first:before:left-0 xl:not-first:before:w-px xl:not-first:before:bg-glass-rule"
      onBlur={(event) => {
        if (open && !event.currentTarget.contains(event.relatedTarget))
          onClose();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && active ? optionId(active.id) : undefined}
        onClick={(event) => {
          event.currentTarget.focus();
          if (open) onClose();
          else openList();
        }}
        onKeyDown={handleKeyDown}
        onKeyUp={(event) => {
          if (event.key === ' ') event.preventDefault();
        }}
        className={cn(
          'group flex min-h-[72px] w-full items-center gap-3 rounded-[22px] px-3 py-2 text-left transition-colors duration-150 hover:bg-glass-chip lg:px-4',
          open && 'bg-glass-chip',
        )}
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-glass-chip text-foreground ring-1 ring-glass-rule/40 lg:size-12">
          <Icon aria-hidden="true" className="size-5 lg:size-[22px]" />
        </span>
        <span className="min-w-0 flex-1">
          <span
            id={labelId}
            className="block text-sm leading-5 text-foreground"
          >
            {label}
          </span>
          <span className="line-clamp-2 text-base leading-6 font-semibold wrap-anywhere text-foreground lg:text-[17px]">
            {valueText ?? placeholder}
          </span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'size-5 shrink-0 text-foreground transition-transform duration-200 motion-reduce:transition-none',
            open && 'rotate-180',
            muted && 'opacity-50',
          )}
        />
      </button>

      <div
        ref={panelRef}
        hidden={!open}
        className={cn(
          'absolute top-full left-0 z-30 mt-3 w-full scroll-my-24 rounded-[18px] border border-border bg-card p-2 text-foreground shadow-float motion-safe:animate-[picker-in_160ms_ease-out]',
          panelClassName,
        )}
      >
        {status && (
          <p role="status" className="px-3 py-4 text-sm text-muted-foreground">
            {status}
          </p>
        )}
        <div
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-labelledby={labelId}
          onMouseDown={(event) => event.preventDefault()}
          className="max-h-[min(380px,56dvh)] overflow-y-auto overscroll-contain focus:outline-none"
        >
          {open &&
            groups.map((group, index) =>
              group.label ? (
                <div
                  key={group.label}
                  role="group"
                  aria-labelledby={`${baseId}-group-${index}`}
                  className="p-2 not-first:mt-1 not-first:border-t not-first:border-border not-first:pt-3"
                >
                  <p
                    id={`${baseId}-group-${index}`}
                    className="mb-2 text-sm font-semibold"
                  >
                    {group.label}
                  </p>
                  <div
                    role="presentation"
                    className={cn(
                      layout === 'grid' &&
                        'grid grid-cols-2 gap-2 sm:grid-cols-3',
                    )}
                  >
                    {group.options.map(renderOption)}
                  </div>
                </div>
              ) : (
                group.options.map(renderOption)
              ),
            )}
        </div>
      </div>
    </div>
  );
}
