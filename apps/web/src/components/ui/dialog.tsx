import { useEffect, useRef, useId, type ReactNode } from 'react';
import { Button } from './button';
export function Dialog({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(90vw,32rem)] rounded-xl border border-border bg-card p-6 text-foreground backdrop:bg-slate-950/40"
    >
      <h2 id={id} className="mb-4 text-xl font-semibold">
        {title}
      </h2>
      {children}
      <div className="mt-6">
        <Button variant="outline" onClick={onClose}>
          Đóng
        </Button>
      </div>
    </dialog>
  );
}
