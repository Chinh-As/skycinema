import { z } from 'zod';
import {
  SHOWTIME_FORMATS,
  TIME_SLOT_HOURS,
  type TimeSlotValue,
} from './movies';

export const ASSISTANT_QUESTION_MAX = 200;
export const ASSISTANT_HISTORY_MAX = 3;
export const ASSISTANT_PICKS_MAX = 3;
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
  'unknown',
] as const;
export const TIME_SLOT_VALUES = Object.keys(TIME_SLOT_HOURS) as [TimeSlotValue];

const questionText = z.string().trim().min(1).max(ASSISTANT_QUESTION_MAX);

export const assistantQuestionSchema = z.strictObject({
  question: questionText,
  history: z.array(questionText).max(ASSISTANT_HISTORY_MAX).default([]),
});

export const assistantIntentSchema = z.object({
  kind: z.enum(ASSISTANT_KINDS),
  movieId: z.uuid().nullable(),
  cinemaId: z.uuid().nullable(),
  date: z.iso.date().nullable(),
  timeSlot: z.enum(TIME_SLOT_VALUES).nullable(),
  format: z.enum(SHOWTIME_FORMATS).nullable(),
  movieIds: z.array(z.uuid()).max(ASSISTANT_PICKS_MAX),
});
export const assistantIntentResponseSchema = z.object({
  data: assistantIntentSchema,
});

export type AssistantKind = (typeof ASSISTANT_KINDS)[number];
export type AssistantQuestion = z.infer<typeof assistantQuestionSchema>;
export type AssistantIntent = z.infer<typeof assistantIntentSchema>;
