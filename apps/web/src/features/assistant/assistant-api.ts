import {
  assistantIntentResponseSchema,
  type AssistantIntent,
} from '@skycinema/contracts';
import { apiRequest } from '../../lib/api';
import {
  formatDate,
  formatDayMonth,
  formatDuration,
  formatPrice,
  formatTime,
  fromDateKey,
  toDateKey,
} from '../../lib/format';
import { moviesApi } from '../movies/api/movies-api';
import { showtimesApi } from '../movies/api/showtimes-api';
import { SHOWTIME_FORMATS, type TimeSlot } from '../movies/movie-filters';
import { applyShowtimeChanges, isBookable } from '../movies/showtime-filters';
import type { Cinema, MovieListItem, ShowtimeWithMovie } from '../movies/types';
import { completeIntent, parseQuestion } from './assistant-intent';
import {
  STARTER_QUESTIONS,
  type AnswerMovie,
  type AnswerSegment,
  type AnswerSource,
  type AssistantAnswer,
} from './types';

const LOCAL_KINDS = new Set(['greeting', 'action', 'personal']);
const MAX_CARDS = 3;
const MAX_TIMES_PER_CARD = 3;

const SLOT_WORDS: Record<TimeSlot, string> = {
  morning: 'sáng',
  afternoon: 'chiều',
  evening: 'tối',
  late: 'khuya',
};

type Catalog = {
  movies: MovieListItem[];
  cinemas: Cinema[];
  dates: string[];
};

type ShowtimeScope = Pick<
  AssistantIntent,
  'cinemaId' | 'date' | 'timeSlot' | 'format'
>;

const text = (value: string): AnswerSegment => ({ text: value });
const strong = (value: string): AnswerSegment => ({
  text: value,
  strong: true,
});

function reply(
  segments: AnswerSegment[],
  extra: Partial<Omit<AssistantAnswer, 'segments' | 'source'>> = {},
): AssistantAnswer {
  return {
    source: null,
    segments,
    movies: [],
    links: [],
    suggestions: [],
    ...extra,
  };
}

function joinStrong(values: string[]) {
  return values.flatMap((value, index) =>
    index === 0 ? [strong(value)] : [text(', '), strong(value)],
  );
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function firstSentence(description: string) {
  return description.split(/(?<=\.)\s/)[0] ?? description;
}

function byFeatured(a: MovieListItem, b: MovieListItem) {
  return (
    (a.featuredRank ?? Number.POSITIVE_INFINITY) -
      (b.featuredRank ?? Number.POSITIVE_INFINITY) ||
    a.title.localeCompare(b.title, 'vi')
  );
}

function scopeSearch(scope: ShowtimeScope) {
  return applyShowtimeChanges(new URLSearchParams(), {
    cinemaId: scope.cinemaId,
    date: scope.date,
    timeSlot: scope.timeSlot,
    format: scope.format,
  }).toString();
}

function showtimesPath(scope: ShowtimeScope) {
  const search = scopeSearch(scope);
  return search ? `/showtimes?${search}` : '/showtimes';
}

function movieShowtimesPath(movieId: string, scope: ShowtimeScope) {
  const search = scopeSearch(scope);
  return `/movies/${movieId}${search ? `?${search}` : ''}#showtimes`;
}

function card(
  movie: MovieListItem,
  note: string | null = null,
  to = `/movies/${movie.id}`,
): AnswerMovie {
  return {
    id: movie.id,
    title: movie.title,
    ageRating: movie.ageRating,
    durationMinutes: movie.durationMinutes,
    posterUrl: movie.posterUrl,
    note,
    to,
  };
}

function cinemaName(catalog: Catalog, cinemaId: string) {
  return catalog.cinemas.find((cinema) => cinema.id === cinemaId)?.name ?? '';
}

function describeScope(
  scope: ShowtimeScope & { date: string },
  catalog: Catalog,
) {
  const slot = scope.timeSlot ? SLOT_WORDS[scope.timeSlot] : 'ngày';
  const parts = [`${slot} ${formatDayMonth(fromDateKey(scope.date))}`];
  if (scope.cinemaId) parts.push(`tại ${cinemaName(catalog, scope.cinemaId)}`);
  if (scope.format) parts.push(`định dạng ${scope.format}`);
  return parts.join(' ');
}

function comingSoonMovie(movie: MovieListItem) {
  return reply(
    [
      strong(movie.title),
      text(
        ` khởi chiếu ngày ${formatDate(fromDateKey(movie.releaseDate))}, hiện chưa mở bán vé. ${firstSentence(movie.description)}`,
      ),
    ],
    { movies: [card(movie, 'Chưa mở bán')] },
  );
}

function groupByMovie(showtimes: ShowtimeWithMovie[], catalog: Catalog) {
  const groups = new Map<
    string,
    { movie: MovieListItem; showtimes: ShowtimeWithMovie[] }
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

async function nearestShowtime(scope: ShowtimeScope, movieId?: string) {
  const showtimes = await showtimesApi.list({
    movieId,
    cinemaId: scope.cinemaId,
    format: scope.format,
  });
  return showtimes.find(isBookable);
}

async function noShowtimesAnswer(
  scope: ShowtimeScope & { date: string },
  catalog: Catalog,
  movie?: MovieListItem,
) {
  const nearest = await nearestShowtime(scope, movie?.id);
  if (!nearest && movie?.releaseState === 'coming-soon') {
    return comingSoonMovie(movie);
  }
  const when = describeScope(scope, catalog);
  const intro = movie
    ? [strong(movie.title), text(` không còn suất vào ${when}.`)]
    : [text(`Không còn suất nào vào ${when}.`)];
  if (!nearest) {
    return reply([...intro, text(' Bạn thử rạp hoặc định dạng khác nhé.')], {
      links: [{ label: 'Xem lịch chiếu', to: '/showtimes' }],
      suggestions: ['Phim nào đang chiếu?'],
    });
  }
  const date = toDateKey(nearest.startsAt);
  const nearestMovie = catalog.movies.find(
    (item) => item.id === nearest.movieId,
  );
  const nearestScope = { ...scope, date, timeSlot: null };
  return reply(
    [
      ...intro,
      text(' Suất gần nhất: '),
      ...(movie ? [] : [strong(nearest.movie.title), text(' lúc ')]),
      strong(
        `${formatTime(nearest.startsAt)} ngày ${formatDayMonth(fromDateKey(date))}`,
      ),
      text(` tại ${cinemaName(catalog, nearest.cinemaId)}.`),
    ],
    {
      movies: nearestMovie
        ? [
            card(
              nearestMovie,
              `${formatTime(nearest.startsAt)} ${formatDayMonth(fromDateKey(date))}`,
              movieShowtimesPath(nearestMovie.id, nearestScope),
            ),
          ]
        : [],
      links: [
        {
          label: `Lịch chiếu ngày ${formatDayMonth(fromDateKey(date))}`,
          to: showtimesPath(nearestScope),
        },
      ],
    },
  );
}

async function scheduleAnswer(question: AssistantIntent, catalog: Catalog) {
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  const firstDate = catalog.dates[0];
  const lastDate = catalog.dates.at(-1);
  if (!firstDate || !lastDate) {
    return movie?.releaseState === 'coming-soon'
      ? comingSoonMovie(movie)
      : reply([text('Hiện chưa có suất chiếu nào đang mở bán.')], {
          links: [{ label: 'Xem phim đang chiếu', to: '/movies' }],
        });
  }
  if (question.date && !catalog.dates.includes(question.date)) {
    return reply(
      [
        text('Lịch chiếu hiện có từ '),
        strong(formatDate(fromDateKey(firstDate))),
        text(' đến '),
        strong(formatDate(fromDateKey(lastDate))),
        text('. Bạn hỏi một ngày trong khoảng này nhé.'),
      ],
      { suggestions: ['Lịch chiếu tối nay', 'Lịch chiếu ngày mai'] },
    );
  }

  const upcoming = await showtimesApi.list({
    movieId: movie?.id,
    cinemaId: question.cinemaId,
    date: question.date,
    format: question.format,
    timeSlot: question.timeSlot,
  });
  const date =
    question.date ??
    toDateKey(upcoming.find(isBookable)?.startsAt ?? fromDateKey(firstDate));
  const scope = { ...question, date };
  const dayShowtimes = upcoming.filter(
    (showtime) => toDateKey(showtime.startsAt) === date,
  );
  const open = dayShowtimes.filter(isBookable);
  const when = describeScope(scope, catalog);

  if (open.length === 0) return noShowtimesAnswer(scope, catalog, movie);

  const closedCount = dayShowtimes.length - open.length;
  const closedNote =
    closedCount > 0
      ? [text(` ${closedCount} suất khác đã ngừng bán online.`)]
      : [];

  if (movie) {
    const cinemaIds = [...new Set(open.map((showtime) => showtime.cinemaId))];
    return reply(
      [
        text(`${capitalize(when)}, `),
        strong(movie.title),
        text(` còn ${open.length} suất: `),
        ...cinemaIds.flatMap((cinemaId, index) => [
          text(`${index > 0 ? '; ' : ''}${cinemaName(catalog, cinemaId)} lúc `),
          ...joinStrong(
            open
              .filter((showtime) => showtime.cinemaId === cinemaId)
              .map((showtime) => formatTime(showtime.startsAt)),
          ),
        ]),
        text('.'),
        ...closedNote,
      ],
      { movies: [card(movie, null, movieShowtimesPath(movie.id, scope))] },
    );
  }

  const groups = groupByMovie(open, catalog);
  const top = groups[0];
  const first = top?.showtimes[0];
  if (!top || !first) return noShowtimesAnswer(scope, catalog);
  return reply(
    [
      text('Bạn có thể xem '),
      strong(top.movie.title),
      text(' lúc '),
      strong(formatTime(first.startsAt)),
      text(
        ` tại ${cinemaName(catalog, first.cinemaId)}. Suất ${first.format} ở ${first.roomName.toLowerCase()} có giá từ ${formatPrice(first.priceFrom)}.`,
      ),
      ...(groups.length > 1
        ? [
            text(
              ` ${capitalize(when)} còn ${groups.length - 1} phim khác có suất.`,
            ),
          ]
        : []),
    ],
    {
      movies: groups.slice(0, MAX_CARDS).map((group) =>
        card(
          group.movie,
          group.showtimes
            .slice(0, MAX_TIMES_PER_CARD)
            .map((showtime) => formatTime(showtime.startsAt))
            .join(', '),
          movieShowtimesPath(group.movie.id, scope),
        ),
      ),
      links: [{ label: 'Xem đủ lịch chiếu', to: showtimesPath(scope) }],
    },
  );
}

function movieNotFoundAnswer() {
  return reply(
    [text('Mây không tìm thấy phim này trong danh sách của SkyCinema.')],
    {
      links: [{ label: 'Xem tất cả phim', to: '/movies' }],
      suggestions: ['Phim nào đang chiếu?', 'Phim nào sắp chiếu?'],
    },
  );
}

async function movieAnswer(question: AssistantIntent, catalog: Catalog) {
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  if (!movie) return movieNotFoundAnswer();
  const comingSoon = movie.releaseState === 'coming-soon';
  if (comingSoon && !(await nearestShowtime(question, movie.id))) {
    return comingSoonMovie(movie);
  }
  return reply(
    [
      strong(movie.title),
      text(
        ` · ${movie.ageRating} · ${formatDuration(movie.durationMinutes)}, ${comingSoon ? 'mở bán sớm, khởi chiếu' : 'đang chiếu từ'} ${formatDate(fromDateKey(movie.releaseDate))}. ${firstSentence(movie.description)}`,
      ),
    ],
    {
      movies: [card(movie)],
      links: [
        {
          label: 'Xem lịch chiếu phim này',
          to: `/movies/${movie.id}#showtimes`,
        },
      ],
      suggestions: [`Lịch chiếu ${movie.title}`],
    },
  );
}

function nowShowingAnswer(catalog: Catalog) {
  const movies = catalog.movies
    .filter((movie) => movie.releaseState === 'now-showing')
    .sort(byFeatured);
  const top = movies.slice(0, MAX_CARDS);
  return reply(
    [
      text('Hiện có '),
      strong(`${movies.length} phim`),
      text(' đang chiếu. Nổi bật: '),
      ...joinStrong(top.map((movie) => movie.title)),
      text('.'),
    ],
    {
      movies: top.map((movie) => card(movie)),
      links: [{ label: 'Xem tất cả phim đang chiếu', to: '/movies' }],
      suggestions: ['Lịch chiếu tối nay', 'Phim nào sắp chiếu?'],
    },
  );
}

function comingSoonAnswer(catalog: Catalog) {
  const movies = catalog.movies
    .filter((movie) => movie.releaseState === 'coming-soon')
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  if (movies.length === 0) {
    return reply([text('Hiện chưa có phim sắp chiếu.')]);
  }
  return reply(
    [
      text('Có '),
      strong(`${movies.length} phim`),
      text(' sắp chiếu: '),
      ...movies.flatMap((movie, index) => [
        ...(index > 0 ? [text(', ')] : []),
        strong(movie.title),
        text(` (khởi chiếu ${formatDayMonth(fromDateKey(movie.releaseDate))})`),
      ]),
      text('.'),
    ],
    {
      movies: movies
        .slice(0, MAX_CARDS)
        .map((movie) =>
          card(
            movie,
            `Khởi chiếu ${formatDayMonth(fromDateKey(movie.releaseDate))}`,
          ),
        ),
      links: [{ label: 'Xem phim sắp chiếu', to: '/movies?tab=coming-soon' }],
    },
  );
}

async function priceAnswer(question: AssistantIntent, catalog: Catalog) {
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  const showtimes = await showtimesApi.list({
    movieId: movie?.id,
    cinemaId: question.cinemaId,
    date: question.date,
    format: question.format,
    timeSlot: question.timeSlot,
  });
  const prices = SHOWTIME_FORMATS.flatMap((format) => {
    const values = showtimes
      .filter((showtime) => showtime.format === format)
      .map((showtime) => showtime.priceFrom);
    return values.length > 0 ? [{ format, min: Math.min(...values) }] : [];
  });
  if (prices.length === 0) {
    return movie?.releaseState === 'coming-soon'
      ? comingSoonMovie(movie)
      : reply([text('Chưa có suất chiếu nào phù hợp để báo giá.')], {
          links: [{ label: 'Xem lịch chiếu', to: '/showtimes' }],
        });
  }
  return reply(
    [
      text('Giá vé tham khảo'),
      ...(movie ? [text(' của '), strong(movie.title)] : []),
      text(' từ '),
      ...prices.flatMap((price, index) => [
        ...(index > 0 ? [text(', ')] : []),
        strong(formatPrice(price.min)),
        text(` (${price.format})`),
      ]),
      text('. Giá chính xác hiện trên từng suất chiếu.'),
    ],
    {
      links: [
        movie
          ? {
              label: 'Xem suất của phim này',
              to: `/movies/${movie.id}#showtimes`,
            }
          : { label: 'Xem lịch chiếu', to: '/showtimes' },
      ],
    },
  );
}

function cinemasAnswer(catalog: Catalog) {
  if (catalog.cinemas.length === 0) {
    return reply([text('Hiện chưa có rạp nào mở bán suất chiếu.')]);
  }
  return reply(
    [
      text('Hiện có '),
      strong(`${catalog.cinemas.length} rạp`),
      text(' đang mở bán: '),
      ...joinStrong(catalog.cinemas.map((cinema) => cinema.name)),
      text('.'),
    ],
    {
      links: catalog.cinemas.map((cinema) => ({
        label: `Lịch chiếu ${cinema.name}`,
        to: `/showtimes?cinema=${cinema.id}`,
      })),
    },
  );
}

function recommendAnswer(question: AssistantIntent, catalog: Catalog) {
  const movies = question.movieIds.flatMap(
    (id) => catalog.movies.find((movie) => movie.id === id) ?? [],
  );
  const [first] = movies;
  if (!first) return nowShowingAnswer(catalog);
  return reply(
    [
      text('Theo yêu cầu của bạn, Mây gợi ý '),
      ...joinStrong(movies.map((movie) => movie.title)),
      text('.'),
    ],
    {
      movies: movies.map((movie) =>
        card(
          movie,
          movie.releaseState === 'coming-soon'
            ? `Khởi chiếu ${formatDayMonth(fromDateKey(movie.releaseDate))}`
            : null,
        ),
      ),
      suggestions: [`Lịch chiếu ${first.title}`],
    },
  );
}

function actionAnswer(question: AssistantIntent, catalog: Catalog) {
  const movie = catalog.movies.find(
    (item) =>
      item.id === question.movieId && item.releaseState === 'now-showing',
  );
  return reply(
    [
      text(
        'Mây chỉ tra cứu thông tin, không đặt, giữ chỗ, hủy hay thanh toán thay bạn. Để tự đặt vé: chọn phim, chọn suất, chọn ghế rồi thanh toán.',
      ),
    ],
    {
      links: [
        movie
          ? {
              label: `Chọn suất ${movie.title}`,
              to: `/movies/${movie.id}#showtimes`,
            }
          : { label: 'Xem lịch chiếu', to: '/showtimes' },
        { label: 'Tra cứu vé đã đặt', to: '/lookup' },
      ],
    },
  );
}

function personalAnswer() {
  return reply(
    [
      text(
        'Mây không xem được vé, đơn hàng hay thông tin tài khoản của bạn. Bạn có thể tra cứu vé bằng mã đặt chỗ ở trang ',
      ),
      strong('Tra cứu vé'),
      text('.'),
    ],
    { links: [{ label: 'Tra cứu vé', to: '/lookup' }] },
  );
}

function greetingAnswer() {
  return reply(
    [
      text(
        'Chào bạn! Mây giúp bạn tra phim đang chiếu, lịch chiếu theo ngày hoặc theo rạp, và giá vé.',
      ),
    ],
    { suggestions: [...STARTER_QUESTIONS] },
  );
}

function unknownAnswer() {
  return reply(
    [
      text(
        'Mây chưa hiểu câu hỏi này. Bạn thử hỏi về phim đang chiếu, lịch chiếu theo ngày, theo rạp hoặc giá vé nhé.',
      ),
    ],
    { suggestions: [...STARTER_QUESTIONS] },
  );
}

function buildAnswer(
  question: AssistantIntent,
  catalog: Catalog,
): AssistantAnswer | Promise<AssistantAnswer> {
  switch (question.kind) {
    case 'personal':
      return personalAnswer();
    case 'action':
      return actionAnswer(question, catalog);
    case 'greeting':
      return greetingAnswer();
    case 'price':
      return priceAnswer(question, catalog);
    case 'schedule':
      return scheduleAnswer(question, catalog);
    case 'movie':
      return movieAnswer(question, catalog);
    case 'cinemas':
      return cinemasAnswer(catalog);
    case 'recommend':
      return recommendAnswer(question, catalog);
    case 'coming-soon':
      return comingSoonAnswer(catalog);
    case 'now-showing':
      return nowShowingAnswer(catalog);
    default:
      return unknownAnswer();
  }
}

async function interpret(
  question: string,
  history: string[],
  signal?: AbortSignal,
) {
  const { data } = assistantIntentResponseSchema.parse(
    await apiRequest('/assistant/intents', {
      method: 'POST',
      body: JSON.stringify({ question, history }),
      signal,
    }),
  );
  return data;
}

async function understand(
  question: string,
  history: string[],
  catalog: Catalog,
  signal?: AbortSignal,
): Promise<{ intent: AssistantIntent; source: AnswerSource }> {
  const parsed = parseQuestion(question, {
    today: toDateKey(new Date()),
    movies: catalog.movies,
    cinemas: catalog.cinemas,
  });
  if (LOCAL_KINDS.has(parsed.kind)) return { intent: parsed, source: null };
  try {
    const intent = await interpret(question, history, signal);
    return { intent: completeIntent(intent, parsed), source: 'ai' };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { intent: parsed, source: 'keywords' };
  }
}

async function ask(
  question: string,
  { history = [], signal }: { history?: string[]; signal?: AbortSignal } = {},
): Promise<AssistantAnswer> {
  const [nowShowing, comingSoon, cinemas, dates] = await Promise.all([
    moviesApi.list({ releaseState: 'now-showing', pageSize: 100 }),
    moviesApi.list({ releaseState: 'coming-soon', pageSize: 100 }),
    showtimesApi.listCinemas(),
    showtimesApi.listDates(),
  ]);
  signal?.throwIfAborted();

  const catalog = {
    movies: [...nowShowing.items, ...comingSoon.items],
    cinemas,
    dates,
  };
  const { intent, source } = await understand(
    question,
    history,
    catalog,
    signal,
  );
  return { ...(await buildAnswer(intent, catalog)), source };
}

export const assistantApi = { ask };
