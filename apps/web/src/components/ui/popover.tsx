import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '../../lib/utils';

export type PopoverTriggerProps = {
  ref: RefObject<HTMLButtonElement | null>;
  'aria-expanded': boolean;
  'aria-controls': string | undefined;
  onClick: () => void;
};

type PopoverProps = {
  renderTrigger: (props: PopoverTriggerProps) => ReactNode;
  children: (close: (options?: { returnFocus?: boolean }) => void) => ReactNode;
  align?: 'start' | 'end';
  panelClassName?: string;
};

export function Popover({
  renderTrigger,
  children,
  align = 'end',
  panelClassName,
}: PopoverProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  const close = ({ returnFocus = true }: { returnFocus?: boolean } = {}) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={containerRef}
      className="relative"
      onBlur={(event) => {
        if (
          open &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        ) {
          setOpen(false);
        }
      }}
    >
      {renderTrigger({
        ref: triggerRef,
        'aria-expanded': open,
        'aria-controls': open ? panelId : undefined,
        onClick: () => setOpen((current) => !current),
      })}
      {open && (
        <div
          id={panelId}
          tabIndex={-1}
          className={cn(
            'surface-base absolute top-full z-50 mt-2 focus:outline-none min-w-60 rounded-panel border border-border bg-card p-2 text-foreground shadow-float motion-safe:animate-[toast-in_150ms_ease-out]',
            align === 'end' ? 'right-0' : 'left-0',
            panelClassName,
          )}
        >
          {/* eslint-disable-next-line react-hooks/refs */}
          {children(close)}
        </div>
      )}
    </div>
  );
}
