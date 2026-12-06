import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { cn } from '../../lib/utils';
import {
  ToastContext,
  type ToastInput,
  type ToastVariant,
} from './toast-context';

const AUTO_DISMISS_MS = 4000;

type ToastItem = ToastInput & { id: number; variant: ToastVariant };

const ICONS = { success: CircleCheck, error: CircleAlert, info: Info };

const TONES: Record<ToastVariant, string> = {
  success: 'text-success',
  error: 'text-destructive',
  info: 'text-highlight',
};

function ToastCard({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: () => void;
}) {
  const timerRef = useRef<number | undefined>(undefined);
  const Icon = ICONS[item.variant];

  const startTimer = useCallback(() => {
    if (item.variant === 'error') return;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(onDismiss, AUTO_DISMISS_MS);
  }, [item.variant, onDismiss]);

  const stopTimer = () => window.clearTimeout(timerRef.current);

  useEffect(() => {
    startTimer();
    return () => window.clearTimeout(timerRef.current);
  }, [startTimer]);

  return (
    <li
      role={item.variant === 'error' ? 'alert' : undefined}
      onMouseEnter={stopTimer}
      onMouseLeave={startTimer}
      onFocus={stopTimer}
      onBlur={startTimer}
      className="pointer-events-auto flex items-start gap-3 rounded-panel border border-border bg-card p-4 text-foreground shadow-float motion-safe:animate-[toast-in_170ms_ease-out]"
    >
      <Icon
        aria-hidden="true"
        className={cn('mt-0.5 size-5 shrink-0', TONES[item.variant])}
      />
      <div className="grid flex-1 gap-0.5">
        <p className="text-sm font-semibold">{item.title}</p>
        {item.description && (
          <p className="text-sm leading-6 text-muted-foreground">
            {item.description}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Đóng thông báo"
        className="-mt-1 -mr-1 inline-flex size-8 shrink-0 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </li>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((input: ToastInput) => {
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    setItems((current) => [
      ...current.slice(-2),
      { ...input, id, variant: input.variant ?? 'info' },
    ]);
  }, []);

  const value = useMemo(() => ({ toast, dismiss }), [toast, dismiss]);

  return (
    <ToastContext value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 top-20 z-50 sm:right-6 sm:left-auto sm:w-96"
      >
        <ol className="grid gap-3">
          {items.map((item) => (
            <ToastCard
              key={item.id}
              item={item}
              onDismiss={() => dismiss(item.id)}
            />
          ))}
        </ol>
      </div>
    </ToastContext>
  );
}
