import type { AgeRating } from '../../components/ui/age-rating-badge';

export type AnswerSegment = { text: string; strong?: boolean };

export type AnswerMovie = {
  id: string;
  title: string;
  ageRating: AgeRating;
  durationMinutes: number;
  posterUrl: string | null;
  note: string | null;
  to: string;
};

export type AnswerLink = { label: string; to: string };

export type AssistantAnswer = {
  segments: AnswerSegment[];
  movies: AnswerMovie[];
  links: AnswerLink[];
  suggestions: string[];
};

export type ChatMessage =
  | { role: 'user'; text: string }
  | { role: 'assistant'; answer: AssistantAnswer }
  | { role: 'notice'; text: string };

export type ChatEntry = ChatMessage & { id: number };

export type ChatStatus = 'idle' | 'pending' | 'error';

export const QUESTION_MAX_LENGTH = 200;

export const STARTER_QUESTIONS = [
  'Phim nào đang chiếu?',
  'Lịch chiếu tối nay',
  'Chiều nay ở Quận 1 có phim gì?',
] as const;
