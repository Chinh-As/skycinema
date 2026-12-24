import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistantIntent } from '@skycinema/contracts';
import { assistantApi } from '../../apps/web/src/features/assistant/assistant-api';
import { parseQuestion } from '../../apps/web/src/features/assistant/assistant-intent';
import type { AssistantAnswer } from '../../apps/web/src/features/assistant/types';

const NOW = '2026-12-22T03:00:00Z';
const ids = {
  showing: '00000000-0000-4000-8000-000000000301',
  presale: '00000000-0000-4000-8000-000000000309',
  upcoming: '00000000-0000-4000-8000-000000000310',
  cinemaA: '00000000-0000-4000-8000-000000000402',
  cinemaB: '00000000-0000-4000-8000-000000000403',
  room: '00000000-0000-4000-8000-000000000501',
};

function movie(id: string, title: string, releaseDate: string) {
  return {
    id,
    title,
    originalTitle: null,
    description: 'Mô tả phim. Câu hai.',
    durationMinutes: 100,
    releaseDate,
    ageRating: 'P',
    status: 'active',
    releaseState: releaseDate <= '2026-12-22' ? 'now-showing' : 'coming-soon',
    posterUrl: null,
    backdropUrl: null,
    trailerUrl: null,
    director: null,
    cast: null,
    featuredRank: null,
    genres: [],
  };
}

const movies = [
  movie(ids.showing, 'Mùa Hoa Đá', '2026-12-20'),
  movie(ids.presale, 'Sao Đỏ', '2026-12-27'),
  movie(ids.upcoming, 'Chuyến Tàu Xuân', '2027-01-10'),
];

let nextShowtime = 0;
function showtime(
  movieId: string,
  cinemaId: string,
  startsAtIso: string,
  onlineBookingClosed = false,
) {
  nextShowtime += 1;
  const source = movies.find((item) => item.id === movieId);
  return {
    id: `00000000-0000-4000-9000-${String(nextShowtime).padStart(12, '0')}`,
    movieId,
    movieTitle: source?.title,
    ageRating: 'P',
    durationMinutes: 100,
    posterUrl: null,
    roomId: ids.room,
    roomName: 'Phòng 1',
    cinemaId,
    cinemaName:
      cinemaId === ids.cinemaA ? 'SkyCinema Hải Châu' : 'SkyCinema Cầu Giấy',
    format: '2D',
    status: 'on_sale',
    capacityAtSale: 40,
    startsAtIso,
    endsAtIso: new Date(Date.parse(startsAtIso) + 6_000_000).toISOString(),
    minPriceVnd: 75000,
    onlineBookingClosed,
    prices: { standard: 75000 },
  };
}

let showtimes: ReturnType<typeof showtime>[] = [];
const calls: { url: URL; init?: RequestInit }[] = [];
let interpret: () => Response | Promise<Response>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function intent(changes: Partial<AssistantIntent>) {
  return () =>
    json({
      data: {
        kind: 'unknown',
        movieId: null,
        cinemaId: null,
        date: null,
        timeSlot: null,
        format: null,
        movieIds: [],
        ...changes,
      },
    });
}

function fakeFetch(input: string, init?: RequestInit) {
  const url = new URL(input, 'http://localhost');
  calls.push({ url, init });
  const query = url.searchParams;
  if (url.pathname.endsWith('/assistant/intents')) return interpret();
  const page = (data: unknown[]) =>
    json({
      data,
      pagination: { page: 1, pageSize: 100, total: data.length },
    });
  if (url.pathname.endsWith('/movies')) {
    return page(
      movies.filter((item) => item.releaseState === query.get('releaseState')),
    );
  }
  const vietnam = (iso: string) =>
    new Date(Date.parse(iso) + 7 * 3_600_000).toISOString();
  return page(
    showtimes.filter((row) => {
      const local = vietnam(row.startsAtIso);
      const time = local.slice(11, 16);
      return (
        (!query.get('movieId') || row.movieId === query.get('movieId')) &&
        (!query.get('cinemaId') || row.cinemaId === query.get('cinemaId')) &&
        (!query.get('format') || row.format === query.get('format')) &&
        (!query.get('date') || local.startsWith(query.get('date') ?? '')) &&
        time >= (query.get('fromTime') ?? '00:00') &&
        time < (query.get('toTime') ?? '24:00')
      );
    }),
  );
}

const textOf = (answer: AssistantAnswer) =>
  answer.segments.map((segment) => segment.text).join('');
const interpretCalls = () =>
  calls.filter(({ url }) => url.pathname.endsWith('/assistant/intents'));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] });
  calls.length = 0;
  showtimes = [
    showtime(ids.showing, ids.cinemaA, '2026-12-22T03:10:00Z', true),
    showtime(ids.showing, ids.cinemaA, '2026-12-22T12:30:00Z'),
    showtime(ids.showing, ids.cinemaB, '2026-12-24T07:00:00Z'),
    showtime(ids.presale, ids.cinemaB, '2026-12-27T12:00:00Z'),
  ];
  interpret = intent({});
  vi.stubGlobal(
    'fetch',
    vi.fn(async (...args) => fakeFetch(...(args as [string]))),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('assistant answers from live data', () => {
  it('uses the AI intent and skips showtimes closed for online booking', async () => {
    interpret = intent({
      kind: 'schedule',
      movieId: ids.showing,
      date: '2026-12-22',
    });
    const answer = await assistantApi.ask('mua hoa da hom nay', {
      history: ['Phim nào đang chiếu?'],
    });
    expect(answer.source).toBe('ai');
    expect(textOf(answer)).toContain(
      'còn 1 suất: SkyCinema Hải Châu lúc 19:30',
    );
    expect(answer.movies[0]?.to).toBe(
      `/movies/${ids.showing}?date=2026-12-22#showtimes`,
    );
    expect(JSON.parse(String(interpretCalls()[0]?.init?.body))).toEqual({
      question: 'mua hoa da hom nay',
      history: ['Phim nào đang chiếu?'],
    });
  });

  it('offers the nearest showtime when nothing matches', async () => {
    interpret = intent({
      kind: 'schedule',
      movieId: ids.showing,
      cinemaId: ids.cinemaB,
      date: '2026-12-22',
      timeSlot: 'evening',
    });
    const answer = await assistantApi.ask('Mùa Hoa Đá tối nay ở Cầu Giấy');
    expect(textOf(answer)).toContain('không còn suất vào tối 22/12');
    expect(textOf(answer)).toContain(
      'Suất gần nhất: 14:00 ngày 24/12 tại SkyCinema Cầu Giấy',
    );
    expect(answer.movies[0]?.to).toBe(
      `/movies/${ids.showing}?cinema=${ids.cinemaB}&date=2026-12-24#showtimes`,
    );
  });

  it('says so when no showtime exists for the format', async () => {
    interpret = intent({
      kind: 'schedule',
      date: '2026-12-22',
      format: 'IMAX',
    });
    const answer = await assistantApi.ask('Suất IMAX hôm nay');
    expect(textOf(answer)).toContain('Không còn suất nào');
    expect(textOf(answer)).not.toContain('Suất gần nhất');
    expect(answer.links[0]?.to).toBe('/showtimes');
  });

  it('handles an empty schedule', async () => {
    showtimes = [];
    interpret = intent({ kind: 'schedule' });
    expect(textOf(await assistantApi.ask('Lịch chiếu'))).toContain(
      'chưa có suất chiếu nào',
    );
  });

  it('sells early showtimes of a coming-soon movie', async () => {
    interpret = intent({ kind: 'schedule', movieId: ids.presale });
    expect(textOf(await assistantApi.ask('Lịch chiếu Sao Đỏ'))).toContain(
      'Sao Đỏ còn 1 suất',
    );
    interpret = intent({ kind: 'movie', movieId: ids.upcoming });
    expect(textOf(await assistantApi.ask('Chuyến Tàu Xuân'))).toContain(
      'chưa mở bán vé',
    );
  });

  it('fills conditions the AI left out from keywords', async () => {
    interpret = intent({
      kind: 'schedule',
      movieId: ids.showing,
      date: '2026-12-22',
    });
    expect(textOf(await assistantApi.ask('mua hoa da toi nay'))).toContain(
      'Tối 22/12, Mùa Hoa Đá còn 1 suất',
    );
    interpret = intent({ kind: 'schedule' });
    expect(textOf(await assistantApi.ask('Lịch chiếu ngày 15/1'))).toContain(
      'Lịch chiếu hiện có từ',
    );
  });

  it('keeps the AI conditions over keywords', async () => {
    interpret = intent({
      kind: 'schedule',
      cinemaId: ids.cinemaB,
      date: '2026-12-24',
    });
    const answer = await assistantApi.ask('Lịch chiếu ngày mai');
    expect(answer.movies[0]?.to).toContain('date=2026-12-24');
  });

  it('looks up the schedule when now-showing comes with a time', async () => {
    interpret = intent({
      kind: 'now-showing',
      date: '2026-12-22',
      timeSlot: 'evening',
    });
    const answer = await assistantApi.ask('what movies are showing tonight?');
    expect(textOf(answer)).toContain('Bạn có thể xem Mùa Hoa Đá lúc 19:30');
    interpret = intent({ kind: 'now-showing' });
    expect(textOf(await assistantApi.ask('Phim nào đang chiếu?'))).toContain(
      'Hiện có 1 phim đang chiếu',
    );
  });

  it('says so when the movie is not in the catalogue', async () => {
    interpret = intent({ kind: 'movie' });
    const answer = await assistantApi.ask('Lịch chiếu Lối Về Cao Nguyên');
    expect(textOf(answer)).toContain('không tìm thấy phim này');
    expect(answer.movies).toEqual([]);
  });

  it('shows recommended movies and ignores unknown ids', async () => {
    interpret = intent({
      kind: 'recommend',
      movieIds: [ids.room, ids.showing],
    });
    const answer = await assistantApi.ask('phim cho bé 5 tuổi');
    expect(answer.movies.map((item) => item.id)).toEqual([ids.showing]);
  });
});

describe('assistant when the AI service fails', () => {
  it.each([
    [
      '503',
      () => json({ error: { code: 'X', message: 'x' }, requestId: '1' }, 503),
    ],
    [
      '429',
      () => json({ error: { code: 'X', message: 'x' }, requestId: '1' }, 429),
    ],
    ['bad data', () => json({ data: { kind: 'hack' } })],
    ['network', () => Promise.reject(new TypeError('offline'))],
  ])('answers from keywords on %s', async (_name, response) => {
    interpret = response;
    const answer = await assistantApi.ask('Lịch chiếu Mùa Hoa Đá tối nay');
    expect(answer.source).toBe('keywords');
    expect(textOf(answer)).toContain('Tối 22/12, Mùa Hoa Đá còn 1 suất');
  });

  it('does not answer after the customer cancels', async () => {
    const controller = new AbortController();
    interpret = () => {
      controller.abort();
      return Promise.reject(controller.signal.reason);
    };
    await expect(
      assistantApi.ask('Phim gì hay', { signal: controller.signal }),
    ).rejects.toBeDefined();
  });
});

describe('questions that never reach the AI', () => {
  it.each([
    ['Đặt vé giúp tôi', 'không đặt, giữ chỗ'],
    ['Vé của tôi đâu, email an@example.com', 'không xem được vé'],
    ['Xin chào', 'Chào bạn'],
  ])('%s', async (question, expected) => {
    const answer = await assistantApi.ask(question);
    expect(textOf(answer)).toContain(expected);
    expect(answer.source).toBeNull();
    expect(interpretCalls()).toHaveLength(0);
  });
});

it('reads a past day and month as next year', () => {
  const context = { today: '2026-12-22', movies: [], cinemas: [] };
  const dateOf = (question: string) => parseQuestion(question, context).date;
  expect(dateOf('Lịch chiếu ngày 15/1')).toBe('2027-01-15');
  expect(dateOf('Lịch chiếu 22/12')).toBe('2026-12-22');
  expect(dateOf('Lịch chiếu 15/1/2026')).toBe('2026-01-15');
});

it('recognises a cinema list question by keywords', () => {
  const context = { today: '2026-12-22', movies: [], cinemas: [] };
  expect(parseQuestion('Có những rạp nào?', context).kind).toBe('cinemas');
  expect(parseQuestion('Rạp nào chiếu tối nay?', context).kind).toBe(
    'schedule',
  );
});
