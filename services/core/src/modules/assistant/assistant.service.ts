import type { Knex } from 'knex';
import { z } from 'zod';
import {
  ASSISTANT_AGE_MAX,
  ASSISTANT_KINDS,
  ASSISTANT_LANGUAGES,
  ASSISTANT_PICKS_MAX,
  ASSISTANT_SUGGESTIONS_MAX,
  assistantIntentSchema,
  SHOWTIME_FORMATS,
  TIME_SLOT_VALUES,
  type AssistantIntent,
  type AssistantQuestion,
  type MovieDto,
} from '@skycinema/contracts';
import { createMoviesRepository } from '../movies/movies.repository';
import { VN_TIME_ZONE } from '../movies/movies.helpers';
import { AssistantModelError, type AssistantModel } from './assistant.model';
import { PERSONA } from './assistant.persona';
import {
  questionLanguage,
  safeReply,
  safeSuggestions,
} from './assistant.reply';

const NONE = 'none';
const DAY_MS = 86_400_000;
const CALENDAR_DAYS = 14;
const DESCRIPTION_MAX = 160;
const NO_AGE = -1;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const PHONE = /(?:\+84|\b0)(?:[\s.-]?\d){8,10}\b/g;
const BOOKING_CODE = /\bSKC-[\w-]+/gi;

const dateKey = new Intl.DateTimeFormat('en-CA', { timeZone: VN_TIME_ZONE });
const weekday = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  timeZone: VN_TIME_ZONE,
});

export interface AssistantCatalog {
  movies: Pick<
    MovieDto,
    | 'id'
    | 'title'
    | 'originalTitle'
    | 'ageRating'
    | 'releaseState'
    | 'description'
    | 'genres'
  >[];
  cinemas: { id: string; name: string }[];
  bookableMovieIds: string[];
}

const modelAnswerSchema = z.object({
  kind: z.enum(ASSISTANT_KINDS),
  movie: z.string(),
  cinema: z.string(),
  date: z.string(),
  timeSlot: z.enum([NONE, ...TIME_SLOT_VALUES]),
  format: z.enum([NONE, ...SHOWTIME_FORMATS]),
  picks: z.array(z.string()),
  age: z.number().int().min(0).max(ASSISTANT_AGE_MAX).nullable().catch(null),
  language: z.enum(ASSISTANT_LANGUAGES).catch('vi'),
  reply: z.string().catch(''),
  suggestions: z.array(z.string()).catch([]),
});

export function redactPersonalData(text: string) {
  return text
    .replace(EMAIL, '[email]')
    .replace(BOOKING_CODE, '[mã vé]')
    .replace(PHONE, '[số điện thoại]');
}

function describeCatalog(
  { movies, cinemas, bookableMovieIds }: AssistantCatalog,
  now: Date,
) {
  const bookable = new Set(bookableMovieIds);
  return {
    today: dateKey.format(now),
    calendar: Array.from({ length: CALENDAR_DAYS }, (_, index) => {
      const day = new Date(now.getTime() + index * DAY_MS);
      return `${dateKey.format(day)} ${weekday.format(day)}`;
    }),
    cinemas: cinemas.map((cinema, index) => ({
      ref: `C${index + 1}`,
      name: cinema.name,
    })),
    movies: movies.map((movie, index) => ({
      ref: `M${index + 1}`,
      title: movie.title,
      original: movie.originalTitle ?? undefined,
      state: movie.releaseState,
      bookable: bookable.has(movie.id),
      age: movie.ageRating,
      genres: movie.genres.map((genre) => genre.name),
      about: movie.description.slice(0, DESCRIPTION_MAX),
    })),
  };
}

function answerSchema({ movies, cinemas }: AssistantCatalog) {
  const movieRefs = movies.map((_, index) => `M${index + 1}`);
  const cinemaRefs = cinemas.map((_, index) => `C${index + 1}`);
  return {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ASSISTANT_KINDS },
      movie: { type: 'string', enum: [NONE, ...movieRefs] },
      cinema: { type: 'string', enum: [NONE, ...cinemaRefs] },
      date: { type: 'string', description: 'YYYY-MM-DD hoặc none' },
      timeSlot: { type: 'string', enum: [NONE, ...TIME_SLOT_VALUES] },
      format: { type: 'string', enum: [NONE, ...SHOWTIME_FORMATS] },
      picks: {
        type: 'array',
        items: { type: 'string', enum: [NONE, ...movieRefs] },
        maxItems: ASSISTANT_PICKS_MAX,
      },
      age: { type: 'integer', minimum: NO_AGE, maximum: ASSISTANT_AGE_MAX },
      language: { type: 'string', enum: ASSISTANT_LANGUAGES },
      reply: { type: 'string' },
      suggestions: {
        type: 'array',
        items: { type: 'string' },
        maxItems: ASSISTANT_SUGGESTIONS_MAX,
      },
    },
    required: [
      'kind',
      'movie',
      'cinema',
      'date',
      'timeSlot',
      'format',
      'picks',
      'age',
      'language',
      'reply',
      'suggestions',
    ],
    additionalProperties: false,
  };
}

function resolveRef(prefix: string, ref: string, items: { id: string }[]) {
  if (!ref.startsWith(prefix)) return null;
  return items[Number(ref.slice(prefix.length)) - 1]?.id ?? null;
}

export async function interpretQuestion(
  model: AssistantModel,
  catalog: AssistantCatalog,
  { question, conversation, currentMovieId }: AssistantQuestion,
  now = new Date(),
): Promise<AssistantIntent> {
  const viewing = catalog.movies.findIndex(
    (movie) => movie.id === currentMovieId,
  );
  const titles = catalog.movies.flatMap((item) => [
    item.title,
    item.originalTitle ?? '',
  ]);
  const isVietnamese = questionLanguage(question, titles, 'en') === 'vi';
  const raw = await model.generateJson({
    instructions: `${PERSONA}\n\nDanh mục hiện tại:\n${JSON.stringify(describeCatalog(catalog, now))}`,
    input: JSON.stringify({
      conversation: conversation.map((turn) => ({
        customer: redactPersonalData(turn.question),
        may: redactPersonalData(turn.reply),
      })),
      viewing: viewing === -1 ? undefined : `M${viewing + 1}`,
      replyLanguage: isVietnamese ? 'tiếng Việt' : undefined,
      question: redactPersonalData(question),
    }),
    schema: answerSchema(catalog),
  });
  const answer = modelAnswerSchema.safeParse(raw);
  if (!answer.success) throw new AssistantModelError('schema_mismatch');

  const {
    kind,
    movie,
    cinema,
    date,
    timeSlot,
    format,
    picks,
    age,
    reply,
    suggestions,
  } = answer.data;
  const language = questionLanguage(question, titles, answer.data.language);
  const pickedIds = picks
    .map((ref) => resolveRef('M', ref, catalog.movies))
    .filter((id) => id !== null);
  return assistantIntentSchema.parse({
    kind,
    movieId: resolveRef('M', movie, catalog.movies),
    cinemaId: resolveRef('C', cinema, catalog.cinemas),
    date: z.iso.date().safeParse(date).data ?? null,
    timeSlot: timeSlot === NONE ? null : timeSlot,
    format: format === NONE ? null : format,
    movieIds: [...new Set(pickedIds)].slice(0, ASSISTANT_PICKS_MAX),
    age,
    language,
    reply: safeReply(reply, {
      language,
      titles,
      customerText: [
        question,
        ...conversation.map((turn) => turn.question),
      ].join(' '),
    }),
    suggestions: safeSuggestions(suggestions),
  });
}

export async function loadCatalog(db: Knex): Promise<AssistantCatalog> {
  const movies = createMoviesRepository(db);
  const [nowShowing, comingSoon, cinemas, bookableMovieIds] = await Promise.all(
    [
      movies.listPublic({
        releaseState: 'now-showing',
        page: 1,
        pageSize: 100,
      }),
      movies.listPublic({
        releaseState: 'coming-soon',
        page: 1,
        pageSize: 100,
      }),
      db('cinemas')
        .where({ is_active: true })
        .orderBy('name')
        .select<{ id: string; name: string }[]>('id', 'name'),
      db('showtimes')
        .where({ status: 'on_sale' })
        .where('starts_at', '>', db.fn.now())
        .distinct()
        .pluck<string[]>('movie_id'),
    ],
  );
  return {
    movies: [...nowShowing.data, ...comingSoon.data],
    cinemas,
    bookableMovieIds,
  };
}
