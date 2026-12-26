import {
  CalendarDays,
  ChevronRight,
  Clapperboard,
  MapPin,
  Ticket,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { QuestionChips } from './assistant-message';
import type { AssistantPage } from './assistant-pages';

const TASKS: { label: string; question: string; icon: LucideIcon }[] = [
  { label: 'Gợi ý phim', question: 'Gợi ý phim cho mình', icon: Clapperboard },
  {
    label: 'Tìm suất chiếu',
    question: 'Hôm nay có phim gì?',
    icon: CalendarDays,
  },
  { label: 'Tra cứu vé', question: 'Vé của tôi ở đâu?', icon: Ticket },
  { label: 'Tìm rạp', question: 'Có những rạp nào?', icon: MapPin },
];
const OTHER_HELP = 'Mây giúp được gì cho mình?';

type AssistantWelcomeProps = {
  page: AssistantPage;
  onPick: (question: string) => void;
};

export function AssistantWelcome({ page, onPick }: AssistantWelcomeProps) {
  const starters = page.starters.length > 0 && (
    <QuestionChips
      label="Gợi ý câu hỏi cho trang này"
      questions={page.starters}
      onPick={onPick}
      centered
    />
  );
  return (
    <div>
      <div className="assistant-sky relative overflow-hidden">
        <img
          src="/images/assistant/may-welcome.webp"
          alt=""
          width={729}
          height={720}
          decoding="async"
          className={cn(
            'mx-auto w-auto',
            starters
              ? 'h-[clamp(120px,22dvh,200px)]'
              : 'h-[clamp(150px,32dvh,250px)]',
          )}
        />
      </div>
      <div className="relative -mt-3 grid gap-4 px-4 pb-4 sm:px-5">
        <div className="text-center">
          <h3 className="font-display text-[26px] leading-8 font-bold text-foreground">
            Chào bạn, mình là Mây!
          </h3>
          <p className="text-[17px] leading-7 text-foreground">
            {page.greeting}
          </p>
        </div>
        {page.isBooking && starters}
        <ul aria-label="Mây giúp bạn" className="grid grid-cols-2 gap-2.5">
          {TASKS.map(({ label, question, icon: Icon }) => (
            <li key={label}>
              <button
                type="button"
                onClick={() => onPick(question)}
                className="flex min-h-14 w-full items-center gap-2.5 rounded-2xl border border-border bg-accent px-3 text-left text-[15px] leading-5 font-semibold text-foreground transition-colors hover:border-field sm:px-4"
              >
                <Icon aria-hidden="true" className="size-6 shrink-0" />
                {label}
              </button>
            </li>
          ))}
        </ul>
        {!page.isBooking && starters}
        <button
          type="button"
          onClick={() => onPick(OTHER_HELP)}
          className="inline-flex min-h-11 items-center gap-1 justify-self-center rounded-control px-3 text-[15px] font-semibold text-foreground underline-offset-4 hover:underline"
        >
          Mình cần hỗ trợ khác
          <ChevronRight aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  );
}
