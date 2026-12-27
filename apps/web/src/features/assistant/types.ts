export { ASSISTANT_QUESTION_MAX as QUESTION_MAX_LENGTH } from '@skycinema/contracts';
import type { AssistantLanguage } from '@skycinema/contracts';
import type { AgeRating } from '../../components/ui/age-rating-badge';

export type AnswerSegment = { text: string; strong?: boolean };

export type AnswerTime = {
  id: string;
  label: string;
  time: string;
  format: string;
  cinema: string;
  hint: string;
  to: string;
};

export type AnswerMovie = {
  id: string;
  title: string;
  localTitle: string | null;
  ageRating: AgeRating;
  durationMinutes: number;
  posterUrl: string | null;
  note: string | null;
  genres: string | null;
  times: AnswerTime[];
  to: string;
};

export type SeatPreview = {
  movieTitle: string;
  time: string;
  day: string;
  place: string;
  format: string;
  rows: {
    label: string;
    seats: {
      code: string;
      col: number;
      isPair: boolean;
      state: 'free' | 'taken' | 'picked';
    }[];
  }[];
  picked: string | null;
  total: string | null;
  kind: string | null;
  to: string;
  isOpen: boolean;
};

export type CostQuote = {
  title: string;
  subtitle: string;
  lines: { label: string; amount: string }[];
  total: string;
  to: string;
  isOpen: boolean;
};

export type MovieComparison = {
  movies: {
    id: string;
    title: string;
    posterUrl: string | null;
    to: string;
  }[];
  rows: { label: string; values: string[] }[];
};

export type AnswerLink = { label: string; to: string };

export type AnswerSource = 'ai' | 'keywords' | null;

export type AssistantAnswer = {
  source: AnswerSource;
  language: AssistantLanguage;
  lead: AnswerSegment[];
  segments: AnswerSegment[];
  movies: AnswerMovie[];
  seats?: SeatPreview;
  quote?: CostQuote;
  comparison?: MovieComparison;
  links: AnswerLink[];
  suggestions: string[];
};

export type Viewing = { movieId: string | null; showtimeId: string | null };

export type ChatMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; answer: AssistantAnswer }
  | { role: 'notice'; text: string };

export type ChatEntry = ChatMessage & { id: number };

export type ChatStatus = 'idle' | 'pending' | 'error';

export const STARTER_QUESTIONS = [
  'Tối nay có phim gì?',
  'Gợi ý phim hoạt hình',
  'Có những rạp nào?',
] as const;

export const ENGLISH_STARTERS = [
  "What's showing tonight?",
  'Recommend an animated movie',
  'Which cinemas do you have?',
] as const;
