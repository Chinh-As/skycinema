import { X } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import { useModalDialog } from './use-modal-dialog';

type DrawerProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  titleHidden?: boolean;
  side?: 'left' | 'right';
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
};

export function Drawer({
  open,
  onClose,
  title,
  titleHidden = false,
  side = 'right',
  children,
  footer,
  className,
}: DrawerProps) {
  const dialogRef = useModalDialog(open);
  const titleId = useId();

  return (
    // Native <dialog> handles Escape via onCancel; backdrop click closes the drawer.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={cn(
        'surface-base ui-overlay m-0 h-dvh max-h-none w-[min(100vw,22rem)] max-w-none border-border bg-card p-0 text-foreground shadow-float',
        side === 'right'
          ? 'ui-drawer-right ml-auto border-l'
          : 'ui-drawer-left mr-auto border-r',
        className,
      )}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
          <h2
            id={titleId}
            className={cn(
              'font-display text-2xl leading-snug',
              titleHidden && 'sr-only',
            )}
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="-mr-2 ml-auto inline-flex size-11 items-center justify-center rounded-control text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-5">
          {children}
        </div>
        {footer && (
          <div className="flex flex-wrap justify-end gap-3 border-t border-border px-5 py-4">
            {footer}
          </div>
        )}
      </div>
    </dialog>
  );
}
