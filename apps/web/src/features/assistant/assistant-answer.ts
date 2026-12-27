import type { AssistantIntent } from '@skycinema/contracts';
import { AGE_RATINGS } from '../../components/ui/age-rating-badge';
import { formatTime, fromDateKey, toDateKey } from '../../lib/format';
import { showtimesApi } from '../movies/api/showtimes-api';
import type { TimeSlot } from '../movies/movie-filters';
import { applyShowtimeChanges, isBookable } from '../movies/showtime-filters';
import type { Cinema, MovieDetail, ShowtimeWithMovie } from '../movies/types';
import {
  CHILD_AGE,
  isAgeAllowed,
  type ParsedQuestion,
} from './assistant-intent';
import type {
  AnswerMovie,
  AnswerSegment,
  AnswerTime,
  AssistantAnswer,
} from './types';
import type { Voice } from './assistant-voice';

export const MAX_CARDS = 3;

export const MAX_TIMES_PER_CARD = 3;

export const ANY_TIME: ShowtimeScope = {
  cinemaId: null,
  date: null,
  timeSlot: null,
  format: null,
};

const SLOT_WORDS: Record<TimeSlot, [string, string]> = {
  morning: ['sáng', 'morning'],
  afternoon: ['chiều', 'afternoon'],
  evening: ['tối', 'evening'],
  late: ['khuya', 'late night'],
};

type CatalogMovie = MovieDetail & { localTitle?: string };

export type Catalog = {
  movies: CatalogMovie[];
  cinemas: Cinema[];
  dates: string[];
  voice: Voice;
};

export type AnswerDraft = Omit<AssistantAnswer, 'source' | 'language'> & {
  keepsLead: boolean;
};

export type ShowtimeScope = Pick<
  AssistantIntent,
  'cinemaId' | 'date' | 'timeSlot' | 'format'
> & { fromTime?: string | null; toTime?: string | null };

export const text = (value: string): AnswerSegment => ({ text: value });

export const strong = (value: string): AnswerSegment => ({
  text: value,
  strong: true,
});

export function reply(
  segments: AnswerSegment[],
  extra: Partial<Omit<AnswerDraft, 'segments'>> = {},
): AnswerDraft {
  return {
    keepsLead: false,
    lead: [],
    segments,
    movies: [],
    links: [],
    suggestions: [],
    ...extra,
  };
}

export function joinStrong(values: string[]) {
  return values.flatMap((value, index) =>
    index === 0 ? [strong(value)] : [text(', '), strong(value)],
  );
}

export function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function byFeatured(a: MovieDetail, b: MovieDetail) {
  return (
    (a.featuredRank ?? Number.POSITIVE_INFINITY) -
      (b.featuredRank ?? Number.POSITIVE_INFINITY) ||
    a.title.localeCompare(b.title, 'vi')
  );
}

export function scopeSearch(scope: ShowtimeScope) {
  return applyShowtimeChanges(new URLSearchParams(), {
    cinemaId: scope.cinemaId,
    date: scope.date,
    timeSlot: scope.timeSlot,
    format: scope.format,
  }).toString();
}

export function showtimesPath(scope: ShowtimeScope) {
  const search = scopeSearch(scope);
  return search ? `/showtimes?${search}` : '/showtimes';
}

export function movieShowtimesPath(movieId: string, scope: ShowtimeScope) {
  const search = scopeSearch(scope);
  return `/movies/${movieId}${search ? `?${search}` : ''}#showtimes`;
}

export type CardOptions = Partial<
  Pick<AnswerMovie, 'note' | 'to' | 'genres' | 'times'>
>;

export function card(
  movie: CatalogMovie,
  {
    note = null,
    to = `/movies/${movie.id}`,
    genres = null,
    times = [],
  }: CardOptions = {},
): AnswerMovie {
  return {
    id: movie.id,
    title: movie.title,
    localTitle: movie.localTitle ?? null,
    ageRating: movie.ageRating,
    durationMinutes: movie.durationMinutes,
    posterUrl: movie.posterUrl,
    note,
    genres,
    to,
    times,
  };
}

export function dayNote(dateKey: string, { day, say }: Voice) {
  const date = day(fromDateKey(dateKey));
  return say(`Ngày ${date}`, date);
}

export function toTimes(
  showtimes: ShowtimeWithMovie[],
  catalog: Catalog,
  limit = MAX_TIMES_PER_CARD,
): AnswerTime[] {
  const { day, say } = catalog.voice;
  const times = showtimes.map((showtime) => {
    const title = movieTitle(catalog, showtime);
    const cinema = cinemaName(catalog, showtime.cinemaId);
    return {
      id: showtime.id,
      time: formatTime(showtime.startsAt),
      format: showtime.format,
      cinema,
      label: `${formatTime(showtime.startsAt)} ${showtime.format} · ${cinema.replace(/^SkyCinema /, '')}`,
      hint: say(
        `, ngày ${day(showtime.startsAt)}, chọn ghế phim ${title}`,
        `, ${day(showtime.startsAt)}, choose seats for ${title}`,
      ),
      to: `/showtimes/${showtime.id}/seats`,
    };
  });
  return times
    .filter(
      (time, index) =>
        times.findIndex((item) => item.label === time.label) === index,
    )
    .slice(0, limit);
}

export function inTimeRange(showtime: ShowtimeWithMovie, scope: ShowtimeScope) {
  const time = formatTime(showtime.startsAt);
  return (
    (!scope.fromTime || time >= scope.fromTime) &&
    (!scope.toTime || time < scope.toTime)
  );
}

export async function bookableShowtimes(scope: ShowtimeScope) {
  const showtimes = await showtimesApi.list({
    cinemaId: scope.cinemaId,
    date: scope.date,
    format: scope.format,
    timeSlot: scope.timeSlot,
  });
  return showtimes.filter(
    (showtime) => isBookable(showtime) && inTimeRange(showtime, scope),
  );
}

export function cinemaName(catalog: Catalog, cinemaId: string) {
  return catalog.cinemas.find((cinema) => cinema.id === cinemaId)?.name ?? '';
}

export function movieTitle(
  catalog: Catalog,
  { movieId, movie }: Pick<ShowtimeWithMovie, 'movieId' | 'movie'>,
) {
  return (
    catalog.movies.find((item) => item.id === movieId)?.title ?? movie.title
  );
}

export function describeScope(scope: ShowtimeScope, catalog: Catalog) {
  const { day, say } = catalog.voice;
  const [slot, englishSlot] = scope.timeSlot ? SLOT_WORDS[scope.timeSlot] : [];
  const date = scope.date && day(fromDateKey(scope.date));
  const parts = date
    ? [
        say(
          `${slot ?? 'ngày'} ${date}`,
          `on ${date}${englishSlot ? ` (${englishSlot})` : ''}`,
        ),
      ]
    : slot
      ? [say(`buổi ${slot}`, `in the ${englishSlot}`)]
      : [];
  const { fromTime, toTime, format } = scope;
  if (fromTime) parts.push(say(`từ ${fromTime}`, `from ${fromTime}`));
  if (toTime) parts.push(say(`trước ${toTime}`, `before ${toTime}`));
  if (scope.cinemaId) {
    const cinema = cinemaName(catalog, scope.cinemaId);
    parts.push(say(`tại ${cinema}`, `at ${cinema}`));
  }
  if (format) parts.push(say(`định dạng ${format}`, `in ${format}`));
  return parts.join(' ');
}

export function groupByMovie(showtimes: ShowtimeWithMovie[], catalog: Catalog) {
  const groups = new Map<
    string,
    { movie: MovieDetail; showtimes: ShowtimeWithMovie[] }
  >();
  for (const showtime of showtimes) {
    const movie = catalog.movies.find((item) => item.id === showtime.movieId);
    if (!movie) continue;
    const group = groups.get(movie.id) ?? { movie, showtimes: [] };
    group.showtimes.push(showtime);
    groups.set(movie.id, group);
  }
  return [...groups.values()].sort(
    (a, b) =>
      byFeatured(a.movie, b.movie) ||
      (a.showtimes[0]?.startsAt ?? '').localeCompare(
        b.showtimes[0]?.startsAt ?? '',
      ),
  );
}

export function describeAge(
  { age, ageStated }: Pick<ParsedQuestion, 'age' | 'ageStated'>,
  { say }: Voice,
) {
  if (age === null) return say('bạn', 'you');
  if (age > CHILD_AGE) return say(`người ${age} tuổi`, `someone aged ${age}`);
  return ageStated
    ? say(`bé ${age} tuổi`, `a child aged ${age}`)
    : say('bé', 'young children');
}

export function pickCandidates(question: ParsedQuestion, catalog: Catalog) {
  const source = question.similar
    ? catalog.movies.find((movie) => movie.id === question.movieId)
    : undefined;
  const genreIds = source ? source.genreIds : question.genreIds;
  const picks = question.movieIds.flatMap(
    (id) => catalog.movies.find((movie) => movie.id === id) ?? [],
  );
  const overlap = (movie: MovieDetail) =>
    movie.genreIds.filter((id) => genreIds.includes(id)).length;
  const needed = source ? 1 : genreIds.length;
  const isForChild = question.age !== null && question.age <= CHILD_AGE;
  const ratingRank = (movie: MovieDetail) =>
    AGE_RATINGS.indexOf(movie.ageRating);
  const allowed = (movie: MovieDetail) =>
    movie.id !== source?.id &&
    isAgeAllowed(movie.ageRating, question.age) &&
    movie.durationMinutes <= (question.maxMinutes ?? Infinity) &&
    (!question.comingSoon || movie.releaseState === 'coming-soon');
  const matches =
    picks.length > 0 &&
    question.age === null &&
    question.maxMinutes === null &&
    genreIds.length === 0
      ? []
      : catalog.movies
          .filter((movie) => allowed(movie) && overlap(movie) >= needed)
          .sort(
            (a, b) =>
              overlap(b) - overlap(a) ||
              (isForChild ? ratingRank(a) - ratingRank(b) : 0) ||
              byFeatured(a, b),
          );
  return {
    source,
    genreIds,
    movies: [...new Set([...picks.filter(allowed), ...matches])],
  };
}

export function describeNeeds(
  question: ParsedQuestion,
  genreIds: string[],
  catalog: Catalog,
  source?: MovieDetail,
) {
  const { voice } = catalog;
  const { say } = voice;
  if (source) {
    return say(` tương tự ${source.title}`, `movies like ${source.title}`);
  }
  const names = new Map(
    catalog.movies
      .flatMap((movie) => movie.genres)
      .map((genre) => [genre.id, voice.genre(genre.name).toLowerCase()]),
  );
  const genres = genreIds.map((id) => names.get(id)).join(', ');
  const viewer = question.age !== null && describeAge(question, voice);
  const length =
    question.maxMinutes !== null && voice.duration(question.maxMinutes);
  const conditions = [
    viewer && say(` phù hợp với ${viewer}`, ` suitable for ${viewer}`),
    length && say(` dài tối đa ${length}`, ` up to ${length} long`),
  ].filter((condition) => condition !== false);
  if (!genres && !question.comingSoon && conditions.length === 0) return '';
  return [
    say(
      `${genres && ` ${genres}`}${question.comingSoon ? ' sắp chiếu' : ''}`,
      `${question.comingSoon ? 'upcoming ' : ''}${genres && `${genres} `}movies`,
    ),
    ...conditions,
  ].join('');
}

export function movieCards(
  groups: ReturnType<typeof groupByMovie>,
  catalog: Catalog,
): AnswerMovie[] {
  return groups.flatMap((group) => {
    const [first] = group.showtimes;
    if (!first) return [];
    const date = toDateKey(first.startsAt);
    return card(group.movie, {
      note: dayNote(date, catalog.voice),
      to: movieShowtimesPath(group.movie.id, { ...ANY_TIME, date }),
      times: toTimes(
        group.showtimes.filter(
          (showtime) => toDateKey(showtime.startsAt) === date,
        ),
        catalog,
      ),
    });
  });
}

export function guardianNote(
  movies: MovieDetail[],
  age: number | null,
  { say }: Voice,
) {
  return age !== null &&
    age <= CHILD_AGE &&
    movies.some((movie) => movie.ageRating === 'K')
    ? [
        text(
          say(
            'Phim nhãn K cần có cha mẹ hoặc người giám hộ xem cùng khi trẻ dưới 13 tuổi.',
            'For movies rated K, children under 13 need a parent or guardian with them.',
          ),
        ),
      ]
    : [];
}
