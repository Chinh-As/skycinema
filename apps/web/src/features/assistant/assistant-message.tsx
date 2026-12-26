import { ChevronRight } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';
import { ComparisonTable } from './assistant-comparison-table';
import { AssistantMovies } from './assistant-movie-card';
import { QuoteCard } from './assistant-quote';
import { SeatSuggestion } from './assistant-seat-preview';
import { voiceOf } from './assistant-voice';
import type { AnswerSegment, AnswerSource, AssistantAnswer } from './types';

type SourceLabels = Record<NonNullable<AnswerSource>, [string, string]>;

const SOURCE_LABELS: SourceLabels = {
  ai: ['AI tra cứu từ dữ liệu SkyCinema', 'AI lookup from SkyCinema data'],
  keywords: [
    'AI đang gián đoạn, Mây trả lời theo từ khóa nên có thể chưa đúng phim bạn hỏi',
    'AI is unavailable. This answer is based on keywords and may miss your movie',
  ],
};

const SHORT_SOURCE_LABELS: SourceLabels = {
  ai: ['AI tra cứu', 'AI lookup'],
  keywords: ['Trả lời theo từ khóa', 'Keyword answer'],
};

type ChipListProps = {
  label: string;
  questions: readonly string[];
  onPick: (question: string) => void;
  centered?: boolean;
};

export function QuestionChips({
  label,
  questions,
  onPick,
  centered = false,
}: ChipListProps) {
  return (
    <ul
      aria-label={label}
      className={cn('flex flex-wrap gap-2', centered && 'justify-center')}
    >
      {questions.map((question) => (
        <li key={question}>
          <button
            type="button"
            onClick={() => onPick(question)}
            className="min-h-11 rounded-3xl border border-field bg-card px-4 text-left text-sm leading-5 font-semibold text-foreground transition-colors hover:bg-accent"
          >
            {question}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Speech({ segments }: { segments: AnswerSegment[] }) {
  if (segments.length === 0) return null;
  return (
    <p>
      {segments.map((segment, index) =>
        segment.strong ? (
          <strong key={index} className="font-semibold">
            {segment.text}
          </strong>
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        ),
      )}
    </p>
  );
}

export function CustomerMessage({ children }: { children: ReactNode }) {
  return (
    <p
      data-question
      className="ml-auto max-w-[85%] rounded-[20px] rounded-br-md bg-[#2056ae] px-4 py-2.5 text-[15px] leading-6 break-words text-white"
    >
      <span className="sr-only">Bạn hỏi: </span>
      {children}
    </p>
  );
}

export function MayBubble({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2">
      <img
        src="/images/assistant/may-face.webp"
        alt=""
        width={143}
        height={128}
        className="mt-0.5 h-auto w-10 shrink-0"
      />
      <div className="grid min-w-0 gap-2 rounded-[20px] rounded-tl-md bg-accent px-4 py-2.5 text-[15px] leading-6 break-words text-foreground">
        {children}
      </div>
    </div>
  );
}

type AssistantReplyProps = {
  answer: AssistantAnswer;
  sourceNoted: boolean;
  onNavigate: () => void;
  onPick: (question: string) => void;
};

export function AssistantReply({
  answer,
  sourceNoted,
  onNavigate,
  onPick,
}: AssistantReplyProps) {
  const { language } = answer;
  const { say } = voiceOf(language);
  return (
    <div
      lang={language === 'vi' ? undefined : language}
      className="grid gap-2.5"
    >
      <MayBubble>
        <Speech segments={answer.lead} />
        <Speech segments={answer.segments} />
      </MayBubble>
      {answer.source && (
        <p className="-mt-1 pl-12 text-xs text-muted-foreground">
          {say(
            ...(sourceNoted ? SHORT_SOURCE_LABELS : SOURCE_LABELS)[
              answer.source
            ],
          )}
        </p>
      )}
      {answer.seats && (
        <SeatSuggestion
          preview={answer.seats}
          language={language}
          onNavigate={onNavigate}
        />
      )}
      {answer.quote && (
        <QuoteCard
          quote={answer.quote}
          language={language}
          onNavigate={onNavigate}
        />
      )}
      {answer.comparison && (
        <ComparisonTable
          comparison={answer.comparison}
          language={language}
          onNavigate={onNavigate}
        />
      )}
      {answer.movies.length > 0 && (
        <AssistantMovies
          movies={answer.movies}
          language={language}
          onNavigate={onNavigate}
        />
      )}
      {answer.links.length > 0 && (
        <ul className="flex flex-wrap gap-x-4">
          {answer.links.map((link) => (
            <li key={link.to}>
              <Link
                to={link.to}
                onClick={onNavigate}
                className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-accent-foreground underline-offset-4 hover:underline"
              >
                {link.label}
                <ChevronRight aria-hidden="true" className="size-4" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {answer.suggestions.length > 0 && (
        <QuestionChips
          label={say('Câu hỏi tiếp theo', 'Next questions')}
          questions={answer.suggestions}
          onPick={onPick}
        />
      )}
    </div>
  );
}
