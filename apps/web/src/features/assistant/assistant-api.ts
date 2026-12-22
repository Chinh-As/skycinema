import {
  formatDate,
  formatDayMonth,
  formatDuration,
  formatPrice,
  formatTime,
  fromDateKey,
} from '../../lib/format';
function todayInVietnam(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(new Date());
}
import { moviesApi } from '../movies/api/movies-api';
import { showtimesApi } from '../movies/api/showtimes-api';
import { SHOWTIME_FORMATS, type TimeSlot } from '../movies/movie-filters';
import { applyShowtimeChanges } from '../movies/showtime-filters';
import type { Cinema, MovieListItem, ShowtimeWithMovie } from '../movies/types';
import { parseQuestion, type ParsedQuestion } from './assistant-intent';
import {
  STARTER_QUESTIONS,
  type AnswerMovie,
  type AnswerSegment,
  type AssistantAnswer,
} from './types';

const THINKING_MS = 650;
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
  ParsedQuestion,
  'cinemaId' | 'date' | 'timeSlot' | 'format'
>;

const text = (value: string): AnswerSegment => ({ text: value });
const strong = (value: string): AnswerSegment => ({
  text: value,
  strong: true,
});

function reply(
  segments: AnswerSegment[],
  extra: Partial<Omit<AssistantAnswer, 'segments'>> = {},
): AssistantAnswer {
  return { segments, movies: [], links: [], suggestions: [], ...extra };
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
      a.showtimes[0]!.startsAt.localeCompare(b.showtimes[0]!.startsAt),
  );
}

async function scheduleAnswer(question: ParsedQuestion, catalog: Catalog) {
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  if (movie?.releaseState === 'coming-soon') return comingSoonMovie(movie);

  const firstDate = catalog.dates[0] ?? '';
  const lastDate = catalog.dates[catalog.dates.length - 1] ?? firstDate;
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
    upcoming.find((showtime) => !showtime.soldOut)?.startsAt.slice(0, 10) ??
    firstDate;
  const scope = { ...question, date };
  const dayShowtimes = upcoming.filter(
    (showtime) => showtime.startsAt.slice(0, 10) === date,
  );
  const open = dayShowtimes.filter((showtime) => !showtime.soldOut);
  const when = describeScope(scope, catalog);

  if (open.length === 0) {
    return reply(
      [
        ...(movie
          ? [strong(movie.title), text(` không còn suất vào ${when}.`)]
          : [text(`Không còn suất nào vào ${when}.`)]),
        text(' Bạn thử ngày khác hoặc rạp khác nhé.'),
      ],
      {
        movies: movie
          ? [card(movie, null, movieShowtimesPath(movie.id, scope))]
          : [],
        links: movie ? [] : [{ label: 'Xem lịch chiếu', to: '/showtimes' }],
        suggestions: ['Lịch chiếu ngày mai'],
      },
    );
  }

  const soldOutCount = dayShowtimes.length - open.length;
  const soldOutNote =
    soldOutCount > 0 ? [text(` ${soldOutCount} suất khác đã hết chỗ.`)] : [];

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
        ...soldOutNote,
      ],
      { movies: [card(movie, null, movieShowtimesPath(movie.id, scope))] },
    );
  }

  const groups = groupByMovie(open, catalog);
  const [top] = groups;
  const first = top?.showtimes[0];
  if (!top || !first) return unknownAnswer();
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

function movieAnswer(question: ParsedQuestion, catalog: Catalog) {
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  if (!movie) return unknownAnswer();
  if (movie.releaseState === 'coming-soon') return comingSoonMovie(movie);
  return reply(
    [
      strong(movie.title),
      text(
        ` · ${movie.ageRating} · ${formatDuration(movie.durationMinutes)}, đang chiếu từ ${formatDate(fromDateKey(movie.releaseDate))}. ${firstSentence(movie.description)}`,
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
      suggestions: [`Lịch chiếu ${movie.title} tối nay`],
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

async function priceAnswer(question: ParsedQuestion, catalog: Catalog) {
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  if (movie?.releaseState === 'coming-soon') return comingSoonMovie(movie);
  const showtimes = await showtimesApi.list({
    movieId: movie?.id,
    cinemaId: question.cinemaId,
    date: question.date,
  });
  const prices = SHOWTIME_FORMATS.flatMap((format) => {
    const values = showtimes
      .filter((showtime) => showtime.format === format)
      .map((showtime) => showtime.priceFrom);
    return values.length > 0 ? [{ format, min: Math.min(...values) }] : [];
  });
  if (prices.length === 0) {
    return reply([text('Chưa có suất chiếu nào để báo giá.')]);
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

function actionAnswer(question: ParsedQuestion, catalog: Catalog) {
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
  question: ParsedQuestion,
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
    case 'coming-soon':
      return comingSoonAnswer(catalog);
    case 'now-showing':
      return nowShowingAnswer(catalog);
    default:
      return unknownAnswer();
  }
}

function wait(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = globalThis.setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        globalThis.clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

async function ask(
  question: string,
  { signal }: { signal?: AbortSignal } = {},
): Promise<AssistantAnswer> {
  const [nowShowing, comingSoon, cinemas, dates] = await Promise.all([
    moviesApi.list({ releaseState: 'now-showing', pageSize: 100 }),
    moviesApi.list({ releaseState: 'coming-soon', pageSize: 100 }),
    showtimesApi.listCinemas(),
    showtimesApi.listDates(),
  ]);
  if (signal?.aborted) throw signal.reason;

  const catalog = {
    movies: [...nowShowing.items, ...comingSoon.items],
    cinemas,
    dates,
  };
  const parsed = parseQuestion(question, {
    today: todayInVietnam(),
    movies: catalog.movies,
    cinemas,
  });
  const answer = await buildAnswer(parsed, catalog);
  await wait(THINKING_MS, signal);
  return answer;
}

export const assistantApi = { ask };
