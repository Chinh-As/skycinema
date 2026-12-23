import { SendHorizontal, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { cn } from '../../lib/utils';
import { BalloonGlyph } from './assistant-balloon';
import { AssistantReply, QuestionChips } from './assistant-message';
import type { AssistantChat } from './use-assistant-chat';
import { QUESTION_MAX_LENGTH, STARTER_QUESTIONS } from './types';

export type CloseOptions = { restoreFocus: boolean };

type AssistantPanelProps = {
  id: string;
  open: boolean;
  floating: boolean;
  chat: AssistantChat;
  onClose: (options: CloseOptions) => void;
};

export function AssistantPanel({
  id,
  open,
  floating,
  chat,
  onClose,
}: AssistantPanelProps) {
  const reduced = useReducedMotion();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const noteId = useId();
  const inputId = useId();
  const [draft, setDraft] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const mode = floating ? 'floating' : 'modal';
    if (!open) {
      if (dialog.open) dialog.close();
      return;
    }
    if (dialog.open && dialog.dataset.mode === mode) return;
    if (dialog.open) dialog.close();
    dialog.dataset.mode = mode;
    if (floating) {
      dialog.show();
      inputRef.current?.focus();
    } else {
      dialog.showModal();
    }
  }, [open, floating]);

  useEffect(() => {
    const area = scrollRef.current;
    if (!open || !area) return;
    area.scrollTo({
      top: area.scrollHeight,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [open, reduced, chat.entries.length, chat.status]);

  const pick = (question: string) => {
    setDraft(question);
    inputRef.current?.focus();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (chat.send(draft)) setDraft('');
  };

  const navigateAway = () => {
    if (!floating) onClose({ restoreFocus: false });
  };

  const canSend = draft.trim().length > 0 && chat.status !== 'pending';

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-labelledby={titleId}
      aria-describedby={noteId}
      onCancel={(event) => {
        event.preventDefault();
        onClose({ restoreFocus: true });
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        onClose({ restoreFocus: true });
      }}
      className={cn(
        'ui-overlay ui-assistant overflow-hidden bg-card p-0 text-foreground',
        floating
          ? 'fixed top-auto right-4 bottom-4 left-auto z-40 m-0 h-[min(36rem,calc(100dvh-6.5rem))] w-[min(380px,calc(100vw-2rem))] rounded-panel border border-border shadow-float sm:right-6 sm:bottom-6 lg:right-10'
          : 'fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0',
      )}
    >
      <div className="flex h-full flex-col">
        <div className="surface-dark flex items-center gap-3 bg-navy px-5 py-4 text-white">
          <BalloonGlyph className="size-8" />
          <div className="grid gap-1">
            <h2 id={titleId} className="font-display text-[26px] leading-none">
              Mây
            </h2>
            <p className="text-xs font-semibold">Trợ lý SkyCinema</p>
          </div>
          <button
            type="button"
            onClick={() => onClose({ restoreFocus: true })}
            aria-label="Đóng trợ lý Mây"
            className="-mr-2 ml-auto inline-flex size-11 items-center justify-center rounded-control text-white transition-colors hover:bg-white/10"
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        </div>

        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto overscroll-contain px-5 py-4"
        >
          <p
            id={noteId}
            className="border-b border-border pb-3 text-sm leading-6 text-muted-foreground"
          >
            Mây dùng AI của Google để hiểu câu hỏi, chỉ tra cứu và không đặt vé
            thay bạn. Đừng nhập thông tin cá nhân.
          </p>
          <div className="py-4">
            <QuestionChips
              label="Câu hỏi gợi ý"
              questions={STARTER_QUESTIONS}
              onPick={pick}
            />
          </div>
          <div
            role="log"
            aria-label="Hội thoại với Mây"
            className="grid gap-4 pb-1"
          >
            {chat.entries.map((entry) => {
              if (entry.role === 'user') {
                return (
                  <p
                    key={entry.id}
                    className="ml-auto max-w-[88%] rounded-control bg-accent px-4 py-2.5 text-[15px] leading-6 break-words text-foreground"
                  >
                    <span className="sr-only">Bạn hỏi: </span>
                    {entry.text}
                  </p>
                );
              }
              if (entry.role === 'notice') {
                return (
                  <p
                    key={entry.id}
                    className="text-center text-xs text-muted-foreground"
                  >
                    {entry.text}
                  </p>
                );
              }
              return (
                <AssistantReply
                  key={entry.id}
                  answer={entry.answer}
                  onNavigate={navigateAway}
                  onPick={pick}
                />
              );
            })}
            {chat.status === 'pending' && (
              <div className="flex items-center justify-between gap-3 rounded-control bg-muted px-4 py-2">
                <p role="status" className="flex items-center gap-2 text-sm">
                  <span aria-hidden="true" className="flex gap-1">
                    {[0, 150, 300].map((delay) => (
                      <span
                        key={delay}
                        style={{ animationDelay: `${delay}ms` }}
                        className="size-1.5 rounded-full bg-muted-foreground motion-safe:animate-[assistant-dot_900ms_ease-in-out_infinite]"
                      />
                    ))}
                  </span>
                  Mây đang tra cứu…
                </p>
                <Button variant="ghost" size="sm" onClick={chat.cancel}>
                  Hủy
                </Button>
              </div>
            )}
            {chat.status === 'error' && (
              <div
                role="alert"
                className="grid gap-2 rounded-control border border-destructive/30 bg-destructive-soft px-4 py-3"
              >
                <p className="text-sm text-destructive">
                  Mây chưa trả lời được. Bạn kiểm tra kết nối rồi thử lại nhé.
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={chat.retry}
                  className="justify-self-start"
                >
                  Thử lại
                </Button>
              </div>
            )}
          </div>
        </div>

        <form
          onSubmit={submit}
          className="flex items-center gap-2 border-t border-border px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <label htmlFor={inputId} className="sr-only">
            Câu hỏi cho Mây
          </label>
          <Input
            ref={inputRef}
            id={inputId}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Nhập câu hỏi…"
            maxLength={QUESTION_MAX_LENGTH}
            autoComplete="off"
            enterKeyHint="send"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!canSend}
            aria-label="Gửi câu hỏi"
            className="shrink-0 disabled:border disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
          >
            <SendHorizontal aria-hidden="true" />
          </Button>
        </form>
      </div>
    </dialog>
  );
}
