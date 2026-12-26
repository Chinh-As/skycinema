import { X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { useModalDialog } from './use-modal-dialog';

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  dismissible?: boolean;
  className?: string;
};

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dismissible = true,
  className,
}: DialogProps) {
  const dialogRef = useModalDialog(open);
  const titleId = useId();
  const descriptionId = useId();

  return (
    // Native <dialog> handles Escape via onCancel; backdrop click closes when dismissible.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (dismissible) onClose();
      }}
      onClick={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose();
      }}
      className={cn(
        'surface-base ui-overlay ui-dialog m-auto w-[min(calc(100vw-2rem),32rem)] rounded-panel border border-border bg-card p-0 text-foreground shadow-float',
        className,
      )}
    >
      <div className="grid gap-4 p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="grid gap-1.5">
            <h2 id={titleId} className="font-display text-2xl leading-snug">
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                className="text-sm leading-6 text-muted-foreground"
              >
                {description}
              </p>
            )}
          </div>
          {dismissible && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="-mt-1 -mr-2 inline-flex size-10 shrink-0 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          )}
        </div>
        {children}
        {footer && (
          <div className="flex flex-wrap justify-end gap-3 pt-2">{footer}</div>
        )}
      </div>
    </dialog>
  );
}
