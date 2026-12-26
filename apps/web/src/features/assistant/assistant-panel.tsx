import { Info, Minus, MoreHorizontal, Send, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Popover } from '../../components/ui/popover';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { cn } from '../../lib/utils';
import { MayBalloon } from './assistant-balloon';
import {
  AssistantReply,
  CustomerMessage,
  MayBubble,
  QuestionChips,
} from './assistant-message';
import type { AssistantPage } from './assistant-pages';
import { AssistantWelcome } from './assistant-welcome';
import type { AssistantChat } from './use-assistant-chat';
import { QUESTION_MAX_LENGTH, type AnswerSource } from './types';

export type CloseOptions = { restoreFocus: boolean };

type AssistantPanelProps = {
  id: string;
  open: boolean;
  floating: boolean;
  chat: AssistantChat;
  page: AssistantPage;
  viewKey: string;
  onClose: (options: CloseOptions) => void;
};

const QUESTION_GAP_PX = 16;
const HEADER_BUTTON =
  'inline-flex size-11 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10';
const MENU_ITEM =
  'flex min-h-11 w-full items-center gap-2.5 rounded-control px-3 text-left text-sm font-semibold hover:bg-accent disabled:pointer-events-none disabled:opacity-50';

function hasSourceBefore(
  entries: AssistantChat['entries'],
  index: number,
  source: AnswerSource,
) {
  const previous = entries
    .slice(0, index)
    .flatMap((entry) =>
      entry.role === 'assistant' && entry.answer.source
        ? [entry.answer.source]
        : [],
    )
    .at(-1);
  return previous === source;
}

export function AssistantPanel({
  id,
  open,
  floating,
  chat,
  page,
  viewKey,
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
  const [aboutOpen, setAboutOpen] = useState(false);
  const [askedView, setAskedView] = useState(viewKey);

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
    if (!open || !area || chat.entries.length === 0) return;
    const question = [
      ...area.querySelectorAll<HTMLElement>('[data-question]'),
    ].at(-1);
    const top = question
      ? question.getBoundingClientRect().top -
        area.getBoundingClientRect().top +
        area.scrollTop -
        QUESTION_GAP_PX
      : area.scrollHeight;
    area.scrollTo({
      top,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [open, reduced, chat.entries.length, chat.status]);

  const keepFocus = () => {
    if (floating) inputRef.current?.focus();
    else scrollRef.current?.focus({ preventScroll: true });
  };

  const isEmpty = chat.entries.length === 0 && chat.status === 'idle';
  const isNewView =
    !isEmpty &&
    chat.status === 'idle' &&
    askedView !== viewKey &&
    page.starters.length > 0;

  useEffect(() => {
    const area = scrollRef.current;
    if (!open || !isNewView || !area) return;
    area.scrollTo({
      top: area.scrollHeight,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [open, isNewView, viewKey, reduced]);

  const ask = (question: string) => {
    const isSent = chat.send(question);
    if (isSent) setAskedView(viewKey);
    return isSent;
  };

  const pick = (question: string) => {
    if (!ask(question)) setDraft(question);
    keepFocus();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (ask(draft)) setDraft('');
  };

  const navigateAway = () => {
    if (!floating) onClose({ restoreFocus: false });
  };

  const hasOpenMenu = () =>
    dialogRef.current?.querySelector('[aria-expanded="true"]') !== null;
  const canSend = draft.trim().length > 0 && chat.status !== 'pending';

  return (
    <dialog
      ref={dialogRef}
      id={id}
      aria-labelledby={titleId}
      aria-describedby={noteId}
      onCancel={(event) => {
        event.preventDefault();
        if (!hasOpenMenu()) onClose({ restoreFocus: true });
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        if (!hasOpenMenu()) onClose({ restoreFocus: true });
      }}
      onClose={(event) => {
        if (open && !event.currentTarget.open) onClose({ restoreFocus: true });
      }}
      className={cn(
        'ui-overlay ui-assistant overflow-hidden bg-card p-0 text-foreground',
        floating
          ? 'fixed top-auto right-4 bottom-4 left-auto z-40 m-0 h-[min(44rem,calc(100dvh-6.5rem))] w-[min(420px,calc(100vw-2rem))] rounded-[28px] border border-gold/70 shadow-float sm:right-6 sm:bottom-6'
          : 'fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none border-0',
      )}
    >
      <div className="flex h-full flex-col">
        <div className="surface-dark relative z-10 flex items-center gap-3 bg-navy py-2.5 pr-2 pl-4 text-white">
          <MayBalloon className="h-14 w-[42px] shrink-0" />
          <span aria-hidden="true" className="h-9 w-px bg-white/45" />
          <div className="mr-auto grid gap-0.5">
            <h2
              id={titleId}
              className="font-display text-2xl leading-7 font-bold"
            >
              Mây
            </h2>
            <p className="text-[13px] leading-4">Trợ lý AI của SkyCinema</p>
          </div>
          <Popover
            panelClassName="min-w-52"
            renderTrigger={(props) => (
              <button
                {...props}
                type="button"
                aria-label="Tùy chọn hội thoại"
                className={HEADER_BUTTON}
              >
                <MoreHorizontal aria-hidden="true" className="size-6" />
              </button>
            )}
          >
            {(close) => (
              <ul>
                <li>
                  <button
                    type="button"
                    className={MENU_ITEM}
                    onClick={() => {
                      setAboutOpen(true);
                      close();
                    }}
                  >
                    <Info aria-hidden="true" className="size-4" />
                    Giới thiệu về Mây
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    disabled={isEmpty}
                    className={MENU_ITEM}
                    onClick={() => {
                      chat.clear();
                      close({ returnFocus: false });
                      inputRef.current?.focus();
                    }}
                  >
                    <Trash2 aria-hidden="true" className="size-4" />
                    Xóa hội thoại
                  </button>
                </li>
              </ul>
            )}
          </Popover>
          <button
            type="button"
            onClick={() => onClose({ restoreFocus: true })}
            aria-label="Thu nhỏ trợ lý Mây"
            title="Thu nhỏ"
            className={HEADER_BUTTON}
          >
            <Minus aria-hidden="true" className="size-6" />
          </button>
        </div>

        {aboutOpen && (
          <div className="flex items-start gap-2 border-b border-border bg-muted py-2 pr-2 pl-4">
            <p role="status" className="py-2 text-sm leading-5">
              Mây là trợ lý AI, dùng Gemini của Google để hiểu câu hỏi. Phim,
              giờ chiếu và giá vé lấy trực tiếp từ hệ thống SkyCinema. Mây không
              đặt vé, thanh toán hay xem vé thay bạn.
            </p>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Đóng giới thiệu"
              onClick={() => {
                setAboutOpen(false);
                inputRef.current?.focus();
              }}
              className="shrink-0"
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        )}

        <div
          ref={scrollRef}
          tabIndex={-1}
          className="flex-1 overflow-y-auto overscroll-contain focus:outline-none"
        >
          {isEmpty && <AssistantWelcome page={page} onPick={pick} />}
          <div
            role="log"
            aria-label="Hội thoại với Mây"
            className={cn('grid gap-4', !isEmpty && 'px-4 py-4')}
          >
            {chat.entries.map((entry, index) => {
              if (entry.role === 'user') {
                return (
                  <CustomerMessage key={entry.id}>{entry.text}</CustomerMessage>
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
                  sourceNoted={hasSourceBefore(
                    chat.entries,
                    index,
                    entry.answer.source,
                  )}
                  onNavigate={navigateAway}
                  onPick={pick}
                />
              );
            })}
            {chat.status === 'pending' && (
              <div className="flex items-center justify-between gap-3">
                <MayBubble>
                  <p role="status" className="flex items-center gap-2">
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
                </MayBubble>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    chat.cancel();
                    keepFocus();
                  }}
                >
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
                  onClick={() => {
                    chat.retry();
                    keepFocus();
                  }}
                  className="justify-self-start"
                >
                  Thử lại
                </Button>
              </div>
            )}
          </div>
          {isNewView && (
            <div className="grid gap-2 border-t border-border px-4 py-4">
              <p className="text-sm font-semibold text-foreground">
                {page.greeting}
              </p>
              <QuestionChips
                label="Gợi ý câu hỏi cho trang này"
                questions={page.starters}
                onPick={pick}
              />
            </div>
          )}
        </div>

        <div className="px-4 pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          <form onSubmit={submit} className="flex items-center gap-2.5">
            <label htmlFor={inputId} className="sr-only">
              Câu hỏi cho Mây
            </label>
            <Input
              ref={inputRef}
              id={inputId}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Nhắn cho Mây…"
              maxLength={QUESTION_MAX_LENGTH}
              autoComplete="off"
              enterKeyHint="send"
              className="min-h-12 rounded-full px-5"
            />
            <Button
              type="submit"
              size="icon"
              aria-disabled={!canSend}
              aria-label="Gửi câu hỏi"
              className="size-12 shrink-0 rounded-full aria-disabled:opacity-60"
            >
              <Send aria-hidden="true" className="size-5!" />
            </Button>
          </form>
          <p
            id={noteId}
            className="mt-1.5 text-center text-xs leading-4 text-muted-foreground"
          >
            Mây dùng AI của Google. Đừng nhập thông tin cá nhân.
          </p>
        </div>
      </div>
    </dialog>
  );
}
