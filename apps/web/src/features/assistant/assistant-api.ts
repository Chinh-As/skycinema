import {
  ASSISTANT_HISTORY_MAX,
  ASSISTANT_SUGGESTIONS_MAX,
  assistantIntentResponseSchema,
  type AssistantTurn,
} from '@skycinema/contracts';
import { apiRequest } from '../../lib/api';
import { toDateKey } from '../../lib/format';
import { moviesApi } from '../movies/api/movies-api';
import { showtimesApi } from '../movies/api/showtimes-api';
import type { MovieDetail } from '../movies/types';
import { text, type AnswerDraft } from './assistant-answer';
import { helpAnswer } from './assistant-help';
import {
  MAX_COMPARED,
  bookingPlan,
  completeIntent,
  mentionsOtherMovie,
  namesTwoMovies,
  parseConversation,
  parseQuestion,
  type AssistantSpeech,
  type ParsedQuestion,
  type QuestionContext,
} from './assistant-intent';
import { LOCAL_KINDS, buildAnswer } from './assistant-lookup';
import type { AnswerSource, AssistantAnswer, Viewing } from './types';
import {
  conversationLanguage,
  englishTitle,
  voiceOf,
  type Voice,
} from './assistant-voice';

type AssistantRequest = {
  question: string;
  conversation: AssistantTurn[];
  currentMovieId: string | null;
  isViewingShowtime: boolean;
  signal?: AbortSignal;
};

type AskOptions = Partial<
  Pick<AssistantRequest, 'conversation' | 'signal'> & { viewing: Viewing }
>;

function withNotes(
  answer: AnswerDraft,
  question: ParsedQuestion,
  { say }: Voice,
): AnswerDraft {
  if (question.kind === 'support') return answer;
  const notes = [
    question.asksPromotion &&
      say(
        'Mây chưa có thông tin khuyến mãi.',
        "I don't have any information about promotions.",
      ),
    question.asksSeats &&
      !bookingPlan(question) &&
      say(
        'Ghế còn trống hiện ở trang chọn ghế của từng suất.',
        'Free seats are shown on the seat page of each showtime.',
      ),
  ].filter((note) => note !== false);
  if (notes.length === 0) return answer;
  if (question.kind === 'unknown') {
    return { ...answer, keepsLead: true, lead: [text(notes.join(' '))] };
  }
  return {
    ...answer,
    segments: [...answer.segments, text(` ${notes.join(' ')}`)],
  };
}

async function interpret({
  question,
  conversation,
  currentMovieId,
  signal,
}: AssistantRequest) {
  const recent = conversation.slice(-ASSISTANT_HISTORY_MAX);
  const { data } = assistantIntentResponseSchema.parse(
    await apiRequest('/assistant/intents', {
      method: 'POST',
      body: JSON.stringify({
        question,
        ...(recent.length > 0 && { conversation: recent }),
        ...(currentMovieId && { currentMovieId }),
      }),
      signal,
    }),
  );
  return data;
}

type Understanding = {
  intent: ParsedQuestion;
  source: AnswerSource;
  speech: AssistantSpeech;
};

const NO_SPEECH: AssistantSpeech = {
  language: 'vi',
  reply: null,
  suggestions: [],
};

function isAnsweredHere(
  parsed: ParsedQuestion,
  { currentMovieId }: QuestionContext,
  isViewingShowtime: boolean,
) {
  const plan = bookingPlan(parsed);
  const isNarrowed = Boolean(
    parsed.date ||
    parsed.timeSlot ||
    parsed.cinemaId ||
    parsed.format ||
    parsed.fromTime ||
    parsed.toTime ||
    parsed.atTime,
  );
  return (
    isViewingShowtime &&
    (plan === 'seats' || plan === 'quote') &&
    parsed.movieId === currentMovieId &&
    !isNarrowed
  );
}

async function understand(
  request: AssistantRequest,
  context: QuestionContext,
): Promise<Understanding> {
  const { question, conversation, signal } = request;
  const parsed = parseQuestion(question, context);
  if (LOCAL_KINDS.has(parsed.kind)) {
    return { intent: parsed, source: null, speech: NO_SPEECH };
  }
  const inContext = parseConversation(
    question,
    conversation.map((turn) => turn.question),
    context,
  );
  const isComparing =
    inContext.asksCompare &&
    (inContext.compareIds.length === MAX_COMPARED || !namesTwoMovies(question));
  if (isComparing) {
    return { intent: inContext, source: null, speech: NO_SPEECH };
  }
  if (bookingPlan(parsed) === 'combos') {
    return { intent: inContext, source: null, speech: NO_SPEECH };
  }
  if (isAnsweredHere(parsed, context, request.isViewingShowtime)) {
    return { intent: parsed, source: null, speech: NO_SPEECH };
  }
  try {
    const { language, reply, suggestions, ...intent } =
      await interpret(request);
    const { age, ageStated, genreIds, maxMinutes, cheapest } = inContext;
    return {
      intent: completeIntent(
        intent,
        bookingPlan(inContext)
          ? inContext
          : { ...parsed, age, ageStated, genreIds, maxMinutes, cheapest },
      ),
      source: 'ai',
      speech: {
        language,
        reply,
        suggestions: intent.kind === 'support' ? [] : suggestions,
      },
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { intent: inContext, source: 'keywords', speech: NO_SPEECH };
  }
}

function withSpeech(
  { keepsLead, ...answer }: AnswerDraft,
  { language, reply: spoken, suggestions }: AssistantSpeech,
  question: string,
  context: QuestionContext,
  voice: Voice,
): Omit<AssistantAnswer, 'source'> {
  const usesSpoken =
    spoken !== null &&
    language === voice.language &&
    !keepsLead &&
    !mentionsOtherMovie(spoken, context.movies, answer.movies);
  const askable = suggestions.filter(
    (suggestion) =>
      suggestion !== question &&
      !LOCAL_KINDS.has(parseQuestion(suggestion, context).kind),
  );
  return {
    ...answer,
    language: voice.language,
    lead: usesSpoken ? [text(spoken)] : answer.lead,
    suggestions: [
      ...new Set([...(usesSpoken ? askable : []), ...answer.suggestions]),
    ].slice(0, ASSISTANT_SUGGESTIONS_MAX),
  };
}

function withEnglishTitle(movie: MovieDetail) {
  const title = englishTitle(movie);
  return title === movie.title
    ? movie
    : { ...movie, title, localTitle: movie.title };
}

async function findViewedShowtime({ showtimeId }: Viewing) {
  if (!showtimeId) return null;
  const showtimes = await showtimesApi.list({});
  return showtimes.find(({ id }) => id === showtimeId) ?? null;
}

async function ask(
  question: string,
  {
    conversation = [],
    viewing = { movieId: null, showtimeId: null },
    signal,
  }: AskOptions = {},
): Promise<AssistantAnswer> {
  const history = conversation.map((turn) => turn.question);
  const help = helpAnswer(
    question,
    voiceOf(conversationLanguage(question, history) ?? 'vi'),
  );
  if (help) return help;

  const [nowShowing, comingSoon, cinemas, dates] = await Promise.all([
    moviesApi.list({ releaseState: 'now-showing', pageSize: 100 }),
    moviesApi.list({ releaseState: 'coming-soon', pageSize: 100 }),
    showtimesApi.listCinemas(),
    showtimesApi.listDates(),
  ]);
  const viewed = await findViewedShowtime(viewing);
  const viewedMovieId = viewing.movieId ?? viewed?.movieId;
  signal?.throwIfAborted();

  const movies = [...nowShowing.items, ...comingSoon.items];
  const context = {
    today: toDateKey(new Date()),
    movies,
    cinemas,
    genres: [
      ...new Map(
        movies
          .flatMap((movie) => movie.genres)
          .map((genre) => [genre.id, genre]),
      ).values(),
    ],
    currentMovieId: movies.find(({ id }) => id === viewedMovieId)?.id ?? null,
  };
  const { intent, source, speech } = await understand(
    {
      question,
      conversation,
      currentMovieId: context.currentMovieId,
      isViewingShowtime: viewed !== null,
      signal,
    },
    context,
  );
  const names = [
    ...movies.flatMap(({ title, originalTitle }) =>
      [title, originalTitle ?? ''].flatMap((name) => [
        name,
        name.split(':')[0] ?? '',
      ]),
    ),
    ...cinemas.map((cinema) => cinema.name.replace(/^SkyCinema /, '')),
  ].filter(Boolean);
  const voice = voiceOf(
    conversationLanguage(question, history, names) ?? speech.language,
  );
  const catalog = {
    movies: voice.language === 'en' ? movies.map(withEnglishTitle) : movies,
    cinemas,
    dates,
    voice,
  };
  const answer = withNotes(
    await buildAnswer({ question: intent, catalog, viewed, signal }),
    intent,
    voice,
  );
  return { ...withSpeech(answer, speech, question, context, voice), source };
}

export const assistantApi = { ask };
