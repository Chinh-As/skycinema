import { X } from 'lucide-react';

type AssistantInviteProps = {
  text: string;
  onOpen: () => void;
  onDismiss: () => void;
};

export function AssistantInvite({
  text,
  onOpen,
  onDismiss,
}: AssistantInviteProps) {
  return (
    <div
      role="group"
      aria-label="Lời mời từ Mây"
      className="assistant-invite pointer-events-auto absolute right-full bottom-[22%] mr-1.5 flex w-max max-w-[min(17rem,calc(100vw-7rem))] items-start rounded-[26px] py-2 pr-1 pl-5 text-foreground motion-safe:animate-[invite-in_260ms_ease-out]"
    >
      <button
        type="button"
        onClick={onOpen}
        className="grid min-h-11 content-center gap-0.5 rounded-control text-left"
      >
        <span className="font-display text-[17px] leading-6 font-bold">
          Mây · Trợ lý AI
        </span>
        <span className="text-sm leading-5">{text}</span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Đóng lời mời"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-accent"
      >
        <X aria-hidden="true" className="size-4" strokeWidth={2.6} />
      </button>
    </div>
  );
}
