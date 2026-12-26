import { z } from 'zod';
import {
  SHOWTIME_FORMATS,
  TIME_SLOT_HOURS,
  type TimeSlotValue,
} from './movies';

export const ASSISTANT_QUESTION_MAX = 200;
export const ASSISTANT_HISTORY_MAX = 3;
export const ASSISTANT_PICKS_MAX = 3;
export const ASSISTANT_TURN_REPLY_MAX = 400;
export const ASSISTANT_REPLY_MAX = 240;
export const ASSISTANT_SUGGESTION_MAX = 60;
export const ASSISTANT_SUGGESTIONS_MAX = 3;
export const ASSISTANT_AGE_MAX = 120;
export const ASSISTANT_LANGUAGES = ['vi', 'en'] as const;
export const ASSISTANT_KINDS = [
  'greeting',
  'now-showing',
  'coming-soon',
  'recommend',
  'movie',
  'schedule',
  'cinemas',
  'price',
  'action',
  'personal',
  'support',
  'unknown',
] as const;
export const TIME_SLOT_VALUES = Object.keys(TIME_SLOT_HOURS) as [TimeSlotValue];

const questionText = z.string().trim().min(1).max(ASSISTANT_QUESTION_MAX);

export const assistantTurnSchema = z.strictObject({
  question: questionText,
  reply: z.string().trim().max(ASSISTANT_TURN_REPLY_MAX),
});

export const assistantQuestionSchema = z.strictObject({
  question: questionText,
  conversation: z
    .array(assistantTurnSchema)
    .max(ASSISTANT_HISTORY_MAX)
    .default([]),
  currentMovieId: z.uuid().nullable().default(null),
});

export const assistantIntentSchema = z.object({
  kind: z.enum(ASSISTANT_KINDS),
  movieId: z.uuid().nullable(),
  cinemaId: z.uuid().nullable(),
  date: z.iso.date().nullable(),
  timeSlot: z.enum(TIME_SLOT_VALUES).nullable(),
  format: z.enum(SHOWTIME_FORMATS).nullable(),
  movieIds: z.array(z.uuid()).max(ASSISTANT_PICKS_MAX),
  age: z.number().int().min(0).max(ASSISTANT_AGE_MAX).nullable().default(null),
  language: z.enum(ASSISTANT_LANGUAGES).default('vi'),
  reply: z.string().max(ASSISTANT_REPLY_MAX).nullable().default(null),
  suggestions: z
    .array(z.string().max(ASSISTANT_SUGGESTION_MAX))
    .max(ASSISTANT_SUGGESTIONS_MAX)
    .default([]),
});
export const assistantIntentResponseSchema = z.object({
  data: assistantIntentSchema,
});

export type AssistantKind = (typeof ASSISTANT_KINDS)[number];
export type AssistantLanguage = (typeof ASSISTANT_LANGUAGES)[number];
export type AssistantTurn = z.infer<typeof assistantTurnSchema>;
export type AssistantQuestion = z.infer<typeof assistantQuestionSchema>;
export type AssistantIntent = z.infer<typeof assistantIntentSchema>;
