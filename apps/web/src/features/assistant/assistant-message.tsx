import { ChevronRight } from 'lucide-react';
import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { formatDuration } from '../../lib/format';
import { Poster } from '../movies/components/poster';
import type { AnswerSource, AssistantAnswer } from './types';

const SOURCE_LABELS: Record<NonNullable<AnswerSource>, string> = {
  ai: 'AI tra cứu từ dữ liệu SkyCinema',
  keywords:
    'AI đang gián đoạn, Mây trả lời theo từ khóa nên có thể chưa đúng phim bạn hỏi',
};

type ChipListProps = {
  label: string;
  questions: readonly string[];
  onPick: (question: string) => void;
};

export function QuestionChips({ label, questions, onPick }: ChipListProps) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {questions.map((question) => (
        <li key={question}>
          <button
            type="button"
            onClick={() => onPick(question)}
            className="min-h-11 rounded-control border border-border bg-card px-3 text-left text-sm font-semibold text-accent-foreground transition-colors hover:border-field hover:bg-accent"
          >
            {question}
          </button>
        </li>
      ))}
    </ul>
  );
}

type AssistantReplyProps = {
  answer: AssistantAnswer;
  onNavigate: () => void;
  onPick: (question: string) => void;
};

export function AssistantReply({
  answer,
  onNavigate,
  onPick,
}: AssistantReplyProps) {
  return (
    <div className="grid gap-3">
      {answer.source && (
        <p className="text-xs text-muted-foreground">
          {SOURCE_LABELS[answer.source]}
        </p>
      )}
      <p className="text-[15px] leading-6 text-foreground">
        {answer.segments.map((segment, index) =>
          segment.strong ? (
            <strong key={index} className="font-semibold">
              {segment.text}
            </strong>
          ) : (
            <Fragment key={index}>{segment.text}</Fragment>
          ),
        )}
      </p>
      {answer.movies.length > 0 && (
        <ul className="grid gap-2">
          {answer.movies.map((movie) => (
            <li key={movie.id}>
              <Link
                to={movie.to}
                onClick={onNavigate}
                className="flex items-center gap-3 rounded-control border border-border bg-card p-2 pr-3 transition-colors hover:border-field hover:bg-accent"
              >
                <Poster
                  movie={movie}
                  className="w-10 shrink-0 rounded-[4px] [&_span]:hidden"
                />
                <span className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {movie.title}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {movie.ageRating} · {formatDuration(movie.durationMinutes)}{' '}
                    · {movie.note ?? 'Xem chi tiết'}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 shrink-0 text-foreground"
                />
              </Link>
            </li>
          ))}
        </ul>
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
          label="Câu hỏi tiếp theo"
          questions={answer.suggestions}
          onPick={onPick}
        />
      )}
    </div>
  );
}
