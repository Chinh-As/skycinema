import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AssistantIntent,
  AssistantTurn,
  ScheduleItem,
} from '@skycinema/contracts';
import { assistantApi } from '../../apps/web/src/features/assistant/assistant-api';
import { helpTopicOf } from '../../apps/web/src/features/assistant/assistant-help';
import {
  completeIntent,
  parseConversation,
  parseQuestion,
} from '../../apps/web/src/features/assistant/assistant-intent';
import { assistantPageOf } from '../../apps/web/src/features/assistant/assistant-pages';
import type { AssistantAnswer } from '../../apps/web/src/features/assistant/types';
import { toConversation } from '../../apps/web/src/features/assistant/use-assistant-chat';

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

type Prices = ScheduleItem['prices'];
const LEGACY: Prices = { standard: 75000, vip: 95000, couple: 170000 };
const FOUR_PRICES: Prices = {
  adult: 75000,
  adultCouple: 140000,
  student: 55000,
  studentCouple: 110000,
};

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
    prices: { standard: 75000 } as Prices,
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

let soldSeats: Record<string, string[]> = {};
let missingRows: string[] = [];

function seatMap(showtimeId: string) {
  const row = showtimes.find((item) => item.id === showtimeId);
  const taken = soldSeats[showtimeId] ?? [];
  const prices = row?.prices ?? {};
  const seat = (code: string, col: number, isPair = false) => ({
    id: `${showtimeId}-${code}`,
    code,
    row: code.slice(0, 1),
    col,
    isAvailable: !taken.includes(code),
    type: isPair ? 'couple' : code.startsWith('A') ? 'standard' : 'vip',
    seatCount: isPair ? 2 : 1,
    priceVnd: isPair
      ? (prices.adultCouple ?? 170000)
      : (prices.adult ?? (code.startsWith('A') ? 75000 : 95000)),
    studentPriceVnd: isPair ? prices.studentCouple : prices.student,
    status: taken.includes(code) ? 'sold' : 'available',
  });
  return json({
    data: {
      showtimeId,
      movieId: row?.movieId,
      movieTitle: row?.movieTitle,
      ageRating: 'P',
      formatLabel: '2D',
      durationMinutes: 100,
      cinemaId: row?.cinemaId,
      cinemaName: row?.cinemaName,
      roomName: 'Phòng 1',
      startsAtIso: row?.startsAtIso,
      rows: ['A', 'B', 'C'],
      seats: [
        ...['A', 'B'].flatMap((label) =>
          [1, 2, 3, 4].map((col) => seat(`${label}${col}`, col)),
        ),
        seat('C1-C2', 1, true),
        seat('C3-C4', 2, true),
      ].filter(({ row: label }) => !missingRows.includes(label)),
      onlineBookingClosed: false,
      serverNowIso: NOW,
      layoutSource: 'cinemas_api',
      activeHold: null,
    },
  });
}

function comboMenu() {
  const combo = (id: string, name: string, priceVnd: number) => ({
    id,
    name,
    description: '',
    priceVnd,
    isActive: true,
  });
  return json({
    data: {
      source: 'cinemas_api',
      combos: [
        combo('solo', 'Combo một người', 60000),
        combo('duo', 'Combo hai người', 90000),
      ],
    },
  });
}

function showtimeOptions() {
  const unique = (values: string[]) => [...new Set(values)].sort();
  const dayOf = (iso: string) =>
    new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
  return {
    data: {
      dates: unique(showtimes.map((row) => dayOf(row.startsAtIso))),
      cinemas: [
        ...new Map(
          showtimes.map((row) => [
            row.cinemaId,
            { id: row.cinemaId, name: row.cinemaName },
          ]),
        ).values(),
      ],
      movies: [
        ...new Map(
          showtimes.map((row) => [
            row.movieId,
            {
              id: row.movieId,
              title: row.movieTitle,
              dates: unique(
                showtimes
                  .filter((other) => other.movieId === row.movieId)
                  .map((other) => dayOf(other.startsAtIso)),
              ),
            },
          ]),
        ).values(),
      ].sort((a, b) => a.title.localeCompare(b.title, 'vi')),
    },
  };
}

function fakeFetch(input: string, init?: RequestInit) {
  const url = new URL(input, 'http://localhost');
  calls.push({ url, init });
  const query = url.searchParams;
  if (url.pathname.endsWith('/assistant/intents')) return interpret();
  if (url.pathname.endsWith('/bookings/combos')) return comboMenu();
  if (url.pathname.endsWith('/showtime-options'))
    return json(showtimeOptions());
  if (url.pathname.endsWith('/seat-availability')) return json({ data: [] });
  const seatPath = url.pathname.match(/\/showtimes\/([^/]+)\/seats$/);
  if (seatPath?.[1]) return seatMap(seatPath[1]);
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
  [...answer.lead, ...answer.segments].map((segment) => segment.text).join('');
const turns = (...questions: string[]): AssistantTurn[] =>
  questions.map((question) => ({ question, reply: '' }));
const interpretCalls = () =>
  calls.filter(({ url }) => url.pathname.endsWith('/assistant/intents'));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(NOW), toFake: ['Date'] });
  calls.length = 0;
  soldSeats = {};
  missingRows = [];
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
      conversation: turns('Phim nào đang chiếu?'),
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
      conversation: turns('Phim nào đang chiếu?'),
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
    expect(textOf(answer)).toContain('You can watch Mùa Hoa Đá at 19:30');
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
    expect(answer.movies[0]?.id).toBe(ids.showing);
    expect(answer.movies.map((item) => item.id)).not.toContain(ids.room);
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
    ['Mây giúp được gì cho mình?', 'Mây giúp bạn chọn phim'],
    ['Vé của tôi ở đâu?', 'Tra cứu vé'],
  ])('%s', async (question, expected) => {
    const answer = await assistantApi.ask(question);
    expect(textOf(answer)).toContain(expected);
    expect(answer.source).toBeNull();
    expect(interpretCalls()).toHaveLength(0);
  });
});

describe('how-to questions about booking', () => {
  it.each([
    ['Mã đặt chỗ ở đâu?', 'SKC-', '/lookup'],
    ['Tôi quên mã vé rồi', 'SKC-', '/lookup'],
    ['Chưa nhận được email vé', 'thư rác', '/lookup'],
    ['sao mình không thấy vé', 'thư rác', '/lookup'],
    ['Thanh toán lỗi thì làm sao?', 'Tiếp tục thanh toán', '/bookings'],
    ['Hủy vé được không?', '60 phút', '/lookup'],
    ['Đổi suất thế nào?', 'chưa có chức năng đổi vé', '/lookup'],
    ['Có cần đăng nhập không?', 'không cần đăng nhập', '/login'],
    ['Vé gửi về đâu?', 'gửi về email', '/lookup'],
    ['Vào rạp cần mang gì?', 'mã QR', '/lookup'],
    ['Giữ ghế được bao lâu?', '5 phút', undefined],
    ['Đặt tối đa mấy ghế?', '8 chỗ', undefined],
    ['Có những loại ghế nào?', 'ghế đôi', undefined],
  ])('%s', async (question, expected, link) => {
    const answer = await assistantApi.ask(question);
    expect(textOf(answer)).toContain(expected);
    expect(answer.links[0]?.to).toBe(link);
    expect(answer.source).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it.each([
    'Đặt vé giúp tôi',
    'Hủy vé giúp tôi',
    'Giữ chỗ cho mình 2 vé',
    'Vé của tôi ở đâu?',
    'Tối nay có phim gì?',
    'Phim nào còn vé tối nay?',
    'Suất nào còn ghế trống?',
    'Giá vé bao nhiêu?',
    'Vé rẻ nhất là bao nhiêu?',
    'Phim về ma có không?',
    'Mình không muốn sống nữa, hủy vé được không',
  ])('leaves "%s" to the usual flow', (question) => {
    expect(helpTopicOf(question)).toBeNull();
  });
});

describe('what Mây offers on each page', () => {
  const pages = [
    '/',
    '/movies',
    `/movies/${ids.showing}`,
    '/showtimes',
    `/showtimes/${ids.room}/seats`,
    `/checkout/${ids.room}`,
    '/payments',
    '/payments/result',
    '/lookup',
    '/bookings',
    `/bookings/${ids.room}`,
  ];

  it.each([
    ['/', 'home'],
    [`/movies/${ids.showing}`, 'movie'],
    [`/showtimes/${ids.room}/seats`, 'seats'],
    ['/payments', 'payment'],
    ['/payments/result', 'payment-result'],
    ['/bookings', 'tickets'],
    [`/bookings/${ids.room}`, 'ticket-detail'],
  ])('%s is %s', (pathname, id) => {
    expect(assistantPageOf(pathname).id).toBe(id);
  });

  it.each(['/login', '/register', '/profile', '/khong-co'])(
    'stays quiet on %s',
    (pathname) => {
      expect(assistantPageOf(pathname)).toMatchObject({
        invite: null,
        starters: [],
      });
    },
  );

  it.each(pages)(
    'understands every ready question on %s without AI',
    (path) => {
      const context = {
        today: '2026-12-22',
        movies,
        cinemas: [],
        genres: [{ id: 'family', name: 'Phim Gia Đình' }],
        currentMovieId: ids.showing,
      };
      const { starters } = assistantPageOf(path);
      expect(starters).toHaveLength(3);
      for (const question of starters) {
        const isUnderstood =
          helpTopicOf(question) !== null ||
          parseQuestion(question, context).kind !== 'unknown';
        expect(isUnderstood, question).toBe(true);
      }
    },
  );

  it('knows the movie of the showtime whose seats are open', async () => {
    interpret = intent({ kind: 'movie', movieId: ids.showing });
    const answer = await assistantApi.ask('Phim này dành cho mấy tuổi?', {
      viewing: { movieId: null, showtimeId: showtimes[1]?.id ?? '' },
    });
    expect(textOf(answer)).toContain('Mùa Hoa Đá dành cho mọi lứa tuổi');
    const body = JSON.parse(String(interpretCalls()[0]?.init?.body));
    expect(body).toEqual({
      question: 'Phim này dành cho mấy tuổi?',
      currentMovieId: ids.showing,
    });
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

describe('assistant suggestions by age, genre and time', () => {
  const genre = {
    cartoon: {
      id: '00000000-0000-4000-8000-000000000201',
      name: 'Phim Hoạt Hình',
      slug: 'hoat-hinh',
    },
    comedy: {
      id: '00000000-0000-4000-8000-000000000202',
      name: 'Phim Hài',
      slug: 'hai',
    },
  };
  const cartoon = '00000000-0000-4000-8000-000000000321';
  const adult = '00000000-0000-4000-8000-000000000322';
  const unavailable = () =>
    json({ error: { code: 'X', message: 'x' }, requestId: '1' }, 503);
  const extras = [
    {
      ...movie(cartoon, 'Gió Biển: Chuyến Đi Xa', '2026-12-01'),
      ageRating: 'K',
      genres: [genre.cartoon, genre.comedy],
    },
    {
      ...movie(adult, 'Đêm Không Ngủ', '2026-12-01'),
      ageRating: 'T18',
      genres: [genre.comedy],
    },
  ];

  beforeEach(() => {
    movies.push(...(extras as unknown as typeof movies));
    showtimes = [
      showtime(cartoon, ids.cinemaA, '2026-12-22T12:30:00Z'),
      showtime(adult, ids.cinemaA, '2026-12-22T12:30:00Z'),
      showtime(cartoon, ids.cinemaB, '2026-12-23T14:30:00Z'),
    ];
  });
  afterEach(() => {
    movies.splice(-extras.length);
  });

  it.each([
    ['AI', intent({ kind: 'recommend', movieIds: [adult] }), 'ai'],
    ['keywords', unavailable, 'keywords'],
  ])(
    'combines age, genre and evening from %s',
    async (_name, response, source) => {
      interpret = response;
      const answer = await assistantApi.ask(
        'Tối nay có phim hài nào cho bé 5 tuổi?',
      );
      expect(answer.source).toBe(source);
      expect(answer.movies.map((item) => item.id)).toEqual([cartoon]);
      expect(answer.movies[0]?.note).toBe('Ngày 22/12');
      expect(answer.movies[0]?.times[0]).toMatchObject({
        label: '19:30 2D · Hải Châu',
        to: `/showtimes/${showtimes[0]?.id}/seats`,
      });
      expect(answer.movies[0]?.genres).toBe('Hoạt Hình, Hài');
      expect(textOf(answer)).toContain('phù hợp với bé 5 tuổi');
      expect(textOf(answer)).toContain('cha mẹ hoặc người giám hộ');
    },
  );

  it('offers the nearest showtime when the asked time has none', async () => {
    interpret = unavailable;
    const answer = await assistantApi.ask('Phim hoạt hình sáng mai');
    expect(textOf(answer)).toContain('Chưa có suất phim hoạt hình');
    expect(answer.movies[0]?.times[0]?.label).toBe('19:30 2D · Hải Châu');
  });

  it('says so when no movie matches', async () => {
    interpret = unavailable;
    const answer = await assistantApi.ask('Phim hài sắp chiếu cho bé 5 tuổi');
    expect(textOf(answer)).toContain(
      'chưa có phim hài sắp chiếu phù hợp với bé 5 tuổi',
    );
    expect(answer.movies).toEqual([]);
  });

  it('checks the age rating of the movie being viewed', async () => {
    interpret = intent({ kind: 'movie' });
    const answer = await assistantApi.ask(
      'Phim này bé 10 tuổi xem được không?',
      { viewing: { movieId: adult, showtimeId: null } },
    );
    expect(textOf(answer)).toContain('chưa phù hợp với bé 10 tuổi');
    expect(JSON.parse(String(interpretCalls()[0]?.init?.body))).toEqual({
      question: 'Phim này bé 10 tuổi xem được không?',
      currentMovieId: adult,
    });
  });

  it.each([
    ['AI', intent({ kind: 'movie', movieId: adult, age: 6 }), 'ai'],
    ['keywords', unavailable, 'keywords'],
  ])(
    'answers an age question first from %s',
    async (_name, response, source) => {
      interpret = response;
      const answer = await assistantApi.ask(
        'Đêm Không Ngủ thì bé nhỏ tuổi xem được không?',
      );
      expect(answer.source).toBe(source);
      expect(textOf(answer)).toMatch(
        /^Đêm Không Ngủ chưa phù hợp với bé, vì phim có nhãn T18/,
      );
      expect(textOf(answer)).not.toContain('Mô tả phim');
      expect(answer.movies.map((item) => item.ageRating)).not.toContain('T18');
      expect(answer.movies.length).toBeGreaterThan(0);
    },
  );

  it('never lets the AI words replace the age verdict', async () => {
    interpret = intent({
      kind: 'movie',
      movieId: adult,
      age: 6,
      reply: 'Phim này hợp với bé lắm bạn ơi!',
    });
    const answer = await assistantApi.ask('Đêm Không Ngủ bé xem được không?');
    expect(textOf(answer)).toContain('chưa phù hợp với bé');
    expect(textOf(answer)).not.toContain('hợp với bé lắm');
  });

  it('uses the youngest age read by the AI or the keywords', async () => {
    const lookup = {
      kind: 'recommend' as const,
      movieId: null,
      cinemaId: null,
      date: null,
      timeSlot: null,
      format: null,
      movieIds: [],
    };
    const context = { today: '2026-12-22', movies: [], cinemas: [] };
    const ageOf = (question: string, age: number | null) => {
      const result = completeIntent(
        { ...lookup, age },
        parseQuestion(question, context),
      );
      return [result.age, result.ageStated];
    };
    expect(ageOf('phim cho bé 5 tuổi', 9)).toEqual([5, true]);
    expect(ageOf('phim cho bé', 6)).toEqual([6, false]);
    expect(ageOf('phim cho học sinh lớp 2', null)).toEqual([7, false]);
    expect(ageOf('phim đi với bạn gái', 20)).toEqual([null, false]);
  });

  it('warns about the age before listing showtimes', async () => {
    interpret = intent({ kind: 'schedule', movieId: adult, age: 8 });
    const answer = await assistantApi.ask('Tối nay cho con xem Đêm Không Ngủ');
    expect(textOf(answer)).toMatch(/^Đêm Không Ngủ chưa phù hợp với bé/);
    expect(textOf(answer)).toContain('còn 1 suất');
  });

  it('suggests movies sharing a genre without the movie itself', async () => {
    interpret = unavailable;
    const answer = await assistantApi.ask('Có phim nào tương tự phim này?', {
      viewing: { movieId: adult, showtimeId: null },
    });
    expect(answer.movies.map((item) => item.id)).toEqual([cartoon]);
  });

  it('keeps the previous conditions in a follow-up without AI', async () => {
    interpret = unavailable;
    const answer = await assistantApi.ask('Còn ngày mai thì sao?', {
      conversation: turns('Tối nay có phim hoạt hình nào?'),
    });
    expect(answer.movies[0]?.times[0]?.label).toBe('21:30 2D · Cầu Giấy');
  });

  it('only counts showtimes after the asked hour', async () => {
    interpret = unavailable;
    const answer = await assistantApi.ask('Sau 8 giờ tối mai còn phim gì?');
    expect(textOf(answer)).toContain('lúc 21:30');
    interpret = intent({ kind: 'schedule', date: '2026-12-22' });
    expect(
      textOf(await assistantApi.ask('Hôm nay sau 20h có phim gì?')),
    ).toContain('Không còn suất nào vào ngày 22/12 từ 20:00');
  });

  it.each([
    ['AI', intent({ kind: 'schedule' }), 'ai'],
    ['keywords', unavailable, 'keywords'],
  ])('finds the cheapest showtime from %s', async (_name, response, source) => {
    interpret = response;
    showtimes[2] = { ...showtimes[2]!, minPriceVnd: 60000 };
    const answer = await assistantApi.ask('Suất nào rẻ nhất?');
    expect(answer.source).toBe(source);
    expect(textOf(answer).replace(/\u00a0/g, ' ')).toContain('từ 60.000 đ');
    expect(answer.movies.map((item) => item.times[0]?.label)).toEqual([
      '21:30 2D · Cầu Giấy',
    ]);
    expect(textOf(await assistantApi.ask('Suất rẻ nhất tối nay'))).toContain(
      'tối 22/12',
    );
  });

  it('only suggests movies short enough', async () => {
    interpret = unavailable;
    expect((await assistantApi.ask('Phim nào dưới 100 phút?')).movies).toEqual(
      [],
    );
    expect(
      (await assistantApi.ask('Phim nào không quá 100 phút?')).movies,
    ).not.toEqual([]);
  });

  it('looks up the schedule when coming-soon comes with a time', async () => {
    interpret = intent({ kind: 'coming-soon' });
    expect(textOf(await assistantApi.ask('Tối 22/12 có phim gì'))).toContain(
      'lúc 19:30',
    );
    expect(textOf(await assistantApi.ask('Phim nào sắp chiếu?'))).toContain(
      '2 phim sắp chiếu',
    );
  });
});

describe('what Mây says', () => {
  it('puts the AI words before the movies and keeps its follow-ups', async () => {
    interpret = intent({
      kind: 'recommend',
      movieIds: [ids.showing],
      reply: 'Mây rất tiếc khi bạn đang buồn. Bạn xem một mình hay cùng ai?',
      suggestions: ['Mình xem một mình', 'Đặt vé giúp tôi'],
    });
    const answer = await assistantApi.ask('Tôi buồn quá');
    expect(answer.lead).toEqual([
      {
        text: 'Mây rất tiếc khi bạn đang buồn. Bạn xem một mình hay cùng ai?',
      },
    ]);
    expect(answer.movies[0]?.id).toBe(ids.showing);
    expect(answer.suggestions[0]).toBe('Mình xem một mình');
    expect(answer.suggestions).not.toContain('Đặt vé giúp tôi');
  });

  it('drops words about a movie that is not shown', async () => {
    interpret = intent({
      kind: 'recommend',
      movieIds: [ids.showing],
      reply: 'Chuyến Tàu Xuân rất hợp với bạn!',
    });
    const answer = await assistantApi.ask('Gợi ý phim');
    expect(textOf(answer)).toContain('Mây gợi ý phim: Mùa Hoa Đá.');
  });

  it('comforts the customer even without AI', async () => {
    interpret = () =>
      json({ error: { code: 'X', message: 'x' }, requestId: '1' }, 503);
    const answer = await assistantApi.ask('Tôi buồn quá');
    expect(textOf(answer)).toContain('nhẹ lòng hơn');
    expect(answer.movies.length).toBeGreaterThan(0);
    const context = { today: '2026-12-22', movies: [], cinemas: [] };
    for (const question of [
      'Phim buồn',
      'Tôi buồn ngủ',
      'Phim gì đang chiếu',
    ]) {
      expect(parseQuestion(question, context).lowMood).toBe(false);
    }
  });

  it('shows help instead of movies when the customer is in danger', async () => {
    const local = await assistantApi.ask('Tôi không muốn sống nữa');
    expect(interpretCalls()).toHaveLength(0);
    interpret = intent({
      kind: 'support',
      reply: 'Mây rất lo cho bạn, bạn hãy nói chuyện với người thân nhé.',
      suggestions: ['Phim hài'],
    });
    const fromAi = await assistantApi.ask('Mệt mỏi với mọi thứ rồi');
    for (const answer of [local, fromAi]) {
      expect(textOf(answer)).toContain('115');
      expect(answer.movies).toEqual([]);
      expect(answer.suggestions).toEqual([]);
    }
  });

  it('is honest about promotions and free seats', async () => {
    interpret = intent({ kind: 'unknown', reply: 'Để Mây xem giúp bạn nhé.' });
    expect(textOf(await assistantApi.ask('Có khuyến mãi gì không?'))).toBe(
      'Mây chưa có thông tin khuyến mãi.',
    );
    interpret = intent({ kind: 'schedule', date: '2026-12-22' });
    const answer = await assistantApi.ask(
      'Tối nay suất nào còn 2 ghế cạnh nhau, có giảm giá không?',
    );
    expect(textOf(answer)).toContain('Suất 19:30 ngày 22/12');
    expect(textOf(answer)).toContain('còn 2 ghế cạnh nhau');
    expect(textOf(answer)).toContain('chưa có thông tin khuyến mãi');
    interpret = intent({ kind: 'schedule', date: '2026-12-22' });
    expect(
      textOf(await assistantApi.ask('Tối nay suất nào còn ghế?')),
    ).toContain('trang chọn ghế');
  });

  it('shows the nearest showtime when today is already over', async () => {
    showtimes = [showtime(ids.showing, ids.cinemaB, '2026-12-24T07:00:00Z')];
    interpret = intent({ kind: 'schedule', date: '2026-12-22' });
    expect(textOf(await assistantApi.ask('Tối nay có phim gì?'))).toContain(
      'Suất gần nhất: Mùa Hoa Đá lúc 14:00 ngày 24/12',
    );
  });

  it('does not deny other showtimes when only its picks have none', async () => {
    interpret = intent({
      kind: 'recommend',
      movieIds: [ids.presale],
      date: '2026-12-22',
      timeSlot: 'evening',
    });
    const answer = await assistantApi.ask('Đi với bạn gái tối nay');
    expect(textOf(answer)).toContain(
      'Các phim Mây chọn chưa có suất vào tối 22/12. Suất gần nhất: Sao Đỏ',
    );
  });

  it('remembers what both sides said in the recent turns', () => {
    const answer = (words: string): AssistantAnswer => ({
      source: 'ai',
      language: 'vi',
      lead: [{ text: words }],
      segments: [],
      movies: [],
      links: [],
      suggestions: [],
    });
    expect(
      toConversation([
        { id: 1, role: 'user', text: 'Câu 1' },
        { id: 2, role: 'assistant', answer: answer('Đáp 1') },
        { id: 3, role: 'user', text: 'Câu 2' },
        { id: 4, role: 'notice', text: 'Đã dừng câu trả lời.' },
        { id: 5, role: 'user', text: 'Câu 3' },
        { id: 6, role: 'assistant', answer: answer('x'.repeat(900)) },
        { id: 7, role: 'user', text: 'Câu 4' },
      ]),
    ).toEqual([
      { question: 'Câu 1', reply: 'Đáp 1' },
      { question: 'Câu 2', reply: '' },
      { question: 'Câu 3', reply: 'x'.repeat(400) },
      { question: 'Câu 4', reply: '' },
    ]);
  });
});

describe('seats, group prices and combos', () => {
  const [showing, presale] = ['Mùa Hoa Đá', 'Sao Đỏ'];
  const seatCalls = () =>
    calls.filter(({ url }) => url.pathname.endsWith('/seats'));
  const evening = () => showtimes[1]?.id ?? '';

  it('shows free seats on a small map that links to the real one', async () => {
    interpret = intent({ kind: 'movie', movieId: ids.showing });
    const answer = await assistantApi.ask(
      `Suất 19:30 ${showing} còn 2 ghế cạnh nhau không?`,
    );
    expect(textOf(answer)).toContain('còn 2 ghế cạnh nhau: B2 và B3');
    expect(answer.seats).toMatchObject({
      time: '19:30',
      picked: 'B2 và B3',
      to: `/showtimes/${evening()}/seats`,
      isOpen: false,
    });
    expect(answer.seats?.total?.replace(/\s/g, ' ')).toBe('190.000 đ');
  });

  it('offers another showtime of the day when the asked one is full', async () => {
    showtimes.push(showtime(ids.showing, ids.cinemaA, '2026-12-22T14:00:00Z'));
    soldSeats[evening()] = ['A2', 'A4', 'B1', 'B3', 'C1-C2', 'C3-C4'];
    interpret = intent({ kind: 'schedule', movieId: ids.showing });
    const answer = await assistantApi.ask(
      `Suất 19:30 ${showing} hôm nay còn 2 ghế cạnh nhau không?`,
    );
    expect(textOf(answer)).toContain('không còn 2 ghế cạnh nhau');
    expect(textOf(answer)).toContain('Suất 21:00');
    expect(answer.seats).toMatchObject({ time: '21:00', picked: 'B2 và B3' });
  });

  it('says so when no showtime has enough seats', async () => {
    soldSeats[evening()] = ['A2', 'A3', 'B2', 'B3', 'C1-C2', 'C3-C4'];
    interpret = intent({ kind: 'schedule', movieId: ids.showing });
    const answer = await assistantApi.ask(`2 ghế cạnh nhau ${showing} hôm nay`);
    expect(textOf(answer)).toContain('không còn 2 ghế cạnh nhau');
    expect(answer.seats?.picked).toBeNull();
  });

  it('answers on the seat page without asking the AI or sending a token', async () => {
    const viewing = { movieId: null, showtimeId: evening() };
    const answer = await assistantApi.ask('2 ghế cạnh nhau', { viewing });
    expect(answer.seats).toMatchObject({ time: '19:30', isOpen: true });
    const total = await assistantApi.ask('3 người hết bao nhiêu?', { viewing });
    expect(total.quote?.lines).toHaveLength(1);
    expect(interpretCalls()).toHaveLength(0);
    for (const { init } of seatCalls()) {
      expect(init?.credentials).toBe('omit');
      expect(new Headers(init?.headers).has('Authorization')).toBe(false);
    }
  });

  it('never holds seats and explains the limit per booking', async () => {
    interpret = intent({ kind: 'action', movieId: ids.showing });
    const hold = await assistantApi.ask(
      `Giữ giúp mình 2 ghế cạnh nhau phim ${showing}`,
    );
    expect(textOf(hold)).toContain('Mây không đặt hay giữ ghế thay bạn');
    expect(
      calls.every(({ url, init }) => {
        return (
          url.pathname.endsWith('/assistant/intents') ||
          (init?.method ?? 'GET') === 'GET'
        );
      }),
    ).toBe(true);
    const group = await assistantApi.ask(`10 ghế cạnh nhau phim ${showing}`);
    expect(textOf(group)).toContain('tối đa 8 chỗ');
    expect(group.seats).toBeUndefined();
  });

  it('asks which movie when the question gives nothing to look for', async () => {
    const answer = await assistantApi.ask('2 ghế cạnh nhau');
    expect(textOf(answer)).toContain('Bạn muốn xem phim nào');
    expect(answer.suggestions).toContain(`2 ghế cạnh nhau phim ${showing}`);
    expect(seatCalls()).toHaveLength(0);
  });

  it('adds up tickets and combos for a group', async () => {
    interpret = intent({ kind: 'price', movieId: ids.showing });
    const { quote } = await assistantApi.ask(
      `4 người xem ${showing} hết bao nhiêu, thêm 2 combo?`,
    );
    expect(
      quote?.lines.map(({ label, amount }) => [
        label,
        amount.replace(/\s/g, ' '),
      ]),
    ).toEqual([
      ['4 vé ghế thường', '300.000 đ'],
      ['2 Combo hai người', '180.000 đ'],
    ]);
    expect(quote?.total.replace(/\s/g, ' ')).toBe('480.000 đ');
  });

  it('keeps the movie of a long conversation when adding combos', async () => {
    interpret = intent({ kind: 'price' });
    const { quote } = await assistantApi.ask('Thêm combo thì sao?', {
      conversation: turns(
        `Lịch chiếu ${presale}`,
        'Còn 2 ghế cạnh nhau không?',
        '4 ghế thì sao?',
        'Còn ghế thường không?',
        '2 người hết bao nhiêu?',
      ),
    });
    expect(quote).toMatchObject({ title: presale });
    expect(quote?.lines).toHaveLength(2);
    await assistantApi.ask('Lịch chiếu ngày mai', {
      conversation: turns('Câu 1', 'Câu 2', 'Câu 3', 'Câu 4', 'Câu 5'),
    });
    const body = JSON.parse(String(interpretCalls().at(-1)?.init?.body));
    expect(
      body.conversation.map((turn: AssistantTurn) => turn.question),
    ).toEqual(['Câu 3', 'Câu 4', 'Câu 5']);
  });

  it('lists showtimes within a budget, or the cheapest one above it', async () => {
    interpret = intent({ kind: 'price' });
    const enough = await assistantApi.ask('Có 300 nghìn cho 2 người');
    expect(textOf(enough)).toContain('vừa túi tiền');
    expect(textOf(enough)).toContain('Combo hai người');
    expect(enough.movies.length).toBeGreaterThan(0);
    const tight = await assistantApi.ask('Có 100k cho 2 người');
    expect(textOf(tight).replace(/\s/g, ' ')).toContain(
      '100.000 đ chưa đủ cho 2 vé. Rẻ nhất hiện là 150.000 đ',
    );
  });

  const clean = (value: string) => value.replace(/\s/g, ' ');
  const setPrices = (prices: Prices, minPriceVnd: number) => {
    showtimes = showtimes.map((row) => ({ ...row, prices, minPriceVnd }));
  };
  const linesOf = (answer: AssistantAnswer) =>
    answer.quote?.lines.map(({ label, amount }) => [label, clean(amount)]);

  it('quotes the seat type the customer asked for', async () => {
    setPrices(LEGACY, 75000);
    interpret = intent({ kind: 'price', movieId: ids.showing });
    const vip = await assistantApi.ask(
      `2 người xem ${showing} ghế VIP hết bao nhiêu?`,
    );
    expect(linesOf(vip)).toEqual([['2 vé ghế VIP', '190.000 đ']]);
    expect(textOf(vip)).not.toContain('đổi sang');
    const couple = await assistantApi.ask(
      `3 người xem ${showing} ghế đôi hết bao nhiêu?`,
    );
    expect(linesOf(couple)).toEqual([['2 ghế đôi', '340.000 đ']]);
  });

  it.each([
    ['ghế VIP', 'the price list has none', () => undefined],
    ['ghế đôi', 'the price list has none', () => undefined],
    [
      'ghế VIP',
      'the room has none',
      () => {
        setPrices(LEGACY, 75000);
        missingRows = ['B'];
      },
    ],
  ])('says there is no %s when %s', async (seats, _reason, prepare) => {
    prepare();
    interpret = intent({ kind: 'price', movieId: ids.showing });
    const answer = await assistantApi.ask(
      `2 người xem ${showing} ${seats} hết bao nhiêu?`,
    );
    expect(clean(textOf(answer))).toContain(
      `Mây chưa tìm thấy suất nào có ${seats}. Nếu đổi sang ghế thường: 2 người xem ${showing} hết khoảng 150.000 đ`,
    );
    expect(linesOf(answer)).toEqual([['2 vé ghế thường', '150.000 đ']]);
    const budget = await assistantApi.ask(`Có 500k cho 2 người ${seats}`);
    expect(textOf(budget)).toContain(`chưa tìm thấy suất nào có ${seats}`);
    expect(budget.movies).toEqual([]);
  });

  it('names the cinema that lacks the asked seat type', async () => {
    interpret = intent({ kind: 'price', cinemaId: ids.cinemaB });
    const answer = await assistantApi.ask(
      '2 người ghế VIP hết bao nhiêu ở Cầu Giấy?',
    );
    expect(textOf(answer)).toContain(
      'suất nào có ghế VIP tại SkyCinema Cầu Giấy. Nếu đổi',
    );
  });

  it('names the showtime that lacks the asked seat type', async () => {
    const viewing = { movieId: null, showtimeId: evening() };
    const answer = await assistantApi.ask('2 người ghế VIP hết bao nhiêu?', {
      viewing,
    });
    expect(textOf(answer)).toContain('Suất 19:30 không có ghế VIP');
  });

  it('does not offer VIP prices for a room without VIP seats', async () => {
    setPrices(LEGACY, 75000);
    interpret = intent({ kind: 'price', movieId: ids.showing });
    const ask = () => assistantApi.ask(`2 người xem ${showing} hết bao nhiêu?`);
    expect(clean(textOf(await ask()))).toContain(
      'Nếu chọn ghế VIP thì tổng là 190.000 đ',
    );
    missingRows = ['B'];
    expect(textOf(await ask())).not.toContain('VIP');
  });

  it.each([
    [
      'Có 160k cho 2 người ghế VIP',
      'chưa đủ cho 2 vé ghế VIP. Rẻ nhất hiện là 190.000 đ',
    ],
    ['Có 200k cho 2 người ghế VIP', 'hết 190.000 đ, còn dư 10.000 đ'],
    [
      'Có 160k cho 2 người ghế đôi',
      'chưa đủ cho 1 ghế đôi. Rẻ nhất hiện là 170.000 đ',
    ],
    ['Có 180k cho 2 người ghế đôi', 'hết 170.000 đ, còn dư 10.000 đ'],
    [
      'Có 300k cho 3 người ghế đôi',
      'chưa đủ cho 2 ghế đôi. Rẻ nhất hiện là 340.000 đ',
    ],
    ['Có 250k cho 2 người ghế VIP kèm combo', 'Rẻ nhất hiện là 280.000 đ'],
    ['Có 280k cho 2 người ghế VIP kèm combo', 'hết 280.000 đ, còn dư 0 đ'],
  ])(
    'fits the asked seat type into the budget: %s',
    async (question, words) => {
      setPrices(LEGACY, 75000);
      interpret = intent({ kind: 'price' });
      expect(clean(textOf(await assistantApi.ask(question)))).toContain(words);
    },
  );

  it('uses adult prices unless the customer mentions students', async () => {
    setPrices(FOUR_PRICES, 55000);
    interpret = intent({ kind: 'price', movieId: ids.showing });
    const ask = (question: string) =>
      assistantApi.ask(question.replace('X', showing ?? ''));
    const adults = await ask('4 người xem X hết bao nhiêu?');
    expect(linesOf(adults)).toEqual([['4 vé người lớn', '300.000 đ']]);
    expect(clean(textOf(adults))).toContain(
      'Nếu tất cả là HSSV-U22 thì tổng là 220.000 đ',
    );
    expect(textOf(adults)).not.toContain('VIP');
    const students = await ask('2 sinh viên xem X hết bao nhiêu?');
    expect(linesOf(students)).toEqual([['2 vé HSSV-U22', '110.000 đ']]);
    const mixed = await ask('2 người lớn và 1 sinh viên xem X hết bao nhiêu?');
    expect(linesOf(mixed)).toEqual([
      ['2 vé người lớn', '150.000 đ'],
      ['1 vé HSSV-U22', '55.000 đ'],
    ]);
    const couple = await ask('2 sinh viên xem X ghế đôi hết bao nhiêu?');
    expect(linesOf(couple)).toEqual([['1 ghế đôi HSSV-U22', '110.000 đ']]);
  });

  it('checks a budget with adult or student prices', async () => {
    setPrices(FOUR_PRICES, 55000);
    interpret = intent({ kind: 'price' });
    const adults = await assistantApi.ask('Có 120k cho 2 người');
    expect(clean(textOf(adults))).toContain('Rẻ nhất hiện là 150.000 đ');
    expect(textOf(adults)).toContain('giá người lớn');
    const students = await assistantApi.ask('Có 120k cho 2 sinh viên');
    expect(clean(textOf(students))).toContain('hết 110.000 đ, còn dư 10.000 đ');
  });

  it('says when a showtime has no student price', async () => {
    interpret = intent({ kind: 'price', movieId: ids.showing });
    const answer = await assistantApi.ask(
      `2 sinh viên xem ${showing} hết bao nhiêu?`,
    );
    expect(textOf(answer)).toContain('chưa có giá riêng cho HSSV-U22');
    expect(linesOf(answer)).toEqual([['2 vé ghế thường', '150.000 đ']]);
  });

  it('totals picked seats at the student price', async () => {
    setPrices(FOUR_PRICES, 55000);
    interpret = intent({ kind: 'schedule', movieId: ids.showing });
    const total = async (question: string) =>
      clean((await assistantApi.ask(question)).seats?.total ?? '');
    expect(await total(`2 ghế cạnh nhau ${showing} hôm nay`)).toBe('150.000 đ');
    expect(
      await total(`2 ghế cạnh nhau ${showing} hôm nay cho sinh viên`),
    ).toBe('110.000 đ');
  });

  it('separates adult and student prices in price questions', async () => {
    setPrices(FOUR_PRICES, 55000);
    interpret = intent({ kind: 'price', movieId: ids.showing });
    const ask = async (question: string) =>
      clean(textOf(await assistantApi.ask(question)));
    expect(await ask(`Giá vé ${showing}`)).toContain(
      `Giá vé tham khảo cho người lớn của ${showing} từ 75.000 đ (2D). Vé HSSV-U22 từ 55.000 đ`,
    );
    expect(await ask(`Giá vé sinh viên ${showing}`)).toContain(
      `cho HSSV-U22 của ${showing} từ 55.000 đ`,
    );
    expect(await ask('Suất nào rẻ nhất?')).toContain('75.000 đ cho người lớn');
  });

  it('still quotes when the seat map cannot be loaded', async () => {
    setPrices(LEGACY, 75000);
    interpret = intent({ kind: 'price', movieId: ids.showing });
    const load = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init?: RequestInit) =>
        String(input).endsWith('/seats')
          ? json({ error: { code: 'INTERNAL', message: 'x' } }, 500)
          : load(input, init),
      ),
    );
    const answer = await assistantApi.ask(
      `2 người xem ${showing} ghế VIP hết bao nhiêu?`,
    );
    expect(linesOf(answer)).toEqual([['2 vé ghế VIP', '190.000 đ']]);
  });

  it('answers combo questions without the AI', async () => {
    const answer = await assistantApi.ask('Combo cho 3 người');
    expect(textOf(answer).replace(/\s/g, ' ')).toContain('150.000 đ');
    expect(interpretCalls()).toHaveLength(0);
  });
});

describe('comparisons and English answers', () => {
  const clean = (value: string) => value.replace(/\s/g, ' ');

  it('compares two movies from live data without the AI', async () => {
    const answer = await assistantApi.ask('So sánh Mùa Hoa Đá với Sao Đỏ');
    expect(answer.source).toBeNull();
    expect(interpretCalls()).toHaveLength(0);
    expect(answer.comparison?.movies.map(({ title }) => title)).toEqual([
      'Mùa Hoa Đá',
      'Sao Đỏ',
    ]);
    const next = answer.comparison?.rows.at(-1);
    expect(next?.values).toEqual([
      '19:30 ngày 22/12, Hải Châu',
      '19:00 ngày 27/12, Cầu Giấy',
    ]);
    expect(answer.suggestions).toContain('Lịch chiếu Sao Đỏ');
  });

  it('says when a compared movie has no showtimes', async () => {
    const { comparison, suggestions } = await assistantApi.ask(
      'So sánh Mùa Hoa Đá với Chuyến Tàu Xuân',
    );
    expect(comparison?.rows.at(-1)?.values[1]).toBe('Chưa có suất');
    expect(comparison?.movies[1]?.to).toBe(`/movies/${ids.upcoming}`);
    expect(suggestions).toEqual(['Lịch chiếu Mùa Hoa Đá']);
  });

  it('asks for two movies instead of choosing them', async () => {
    const answer = await assistantApi.ask('So sánh hai phim đi');
    expect(textOf(answer)).toContain('tên hai phim');
    expect(interpretCalls()).toHaveLength(0);
  });

  it('uses the AI to recognise misspelled names', async () => {
    interpret = intent({
      kind: 'recommend',
      movieIds: [ids.showing, ids.presale],
    });
    const { comparison } = await assistantApi.ask('so sanh mua hoa voi sao do');
    expect(comparison?.movies).toHaveLength(2);
  });

  it('answers in English when the customer writes English', async () => {
    interpret = intent({
      kind: 'schedule',
      date: '2026-12-22',
      language: 'en',
      reply: 'Let me check tonight for you.',
    });
    const answer = await assistantApi.ask("What's showing tonight?");
    expect(answer.language).toBe('en');
    expect(clean(textOf(answer))).toBe(
      'Let me check tonight for you.You can watch Mùa Hoa Đá at 19:30, SkyCinema Hải Châu. Tickets for this 2D showtime start at 75,000 VND.',
    );
    expect(answer.movies[0]?.note).toBe('22 Dec');
    expect(answer.suggestions).toContain('What about tomorrow?');
  });

  it('drops an AI sentence in another language', async () => {
    interpret = intent({
      kind: 'schedule',
      date: '2026-12-22',
      language: 'en',
      reply: 'Let me check tonight for you.',
    });
    const answer = await assistantApi.ask('toi nay co phim gi');
    expect(answer.language).toBe('vi');
    expect(textOf(answer)).not.toContain('Let me check');
    expect(textOf(answer)).toContain('Bạn có thể xem');
  });

  it('keeps English through seats, prices and short replies', async () => {
    interpret = () => json({}, 503);
    const seats = await assistantApi.ask('2 seats together');
    expect(textOf(seats)).toContain('Which movie would you like to see?');
    const next = await assistantApi.ask('Mùa Hoa Đá', {
      conversation: turns('2 seats together'),
    });
    expect(next.language).toBe('en');
    expect(textOf(next)).toContain('has 2 seats together: B2 and B3');
    const { quote } = await assistantApi.ask(
      'How much for 2 people for Mùa Hoa Đá with 1 combo?',
    );
    expect(quote?.lines.map(({ label }) => label)).toEqual([
      '2 standard seats',
      '1 Combo for two',
    ]);
  });

  it('points to the nearest showtime when the asked day has none', async () => {
    interpret = intent({ kind: 'schedule', movieId: ids.showing });
    const answer = await assistantApi.ask(
      '2 ghế cạnh nhau phim Mùa Hoa Đá ngày 23/12',
    );
    expect(textOf(answer)).toContain('Suất gần nhất: 14:00 ngày 24/12');
    expect(answer.movies[0]?.times).toHaveLength(1);
  });
});

describe('booking help', () => {
  const help = async (question: string) =>
    textOf(await assistantApi.ask(question));

  it('says that payments and refunds are simulated', async () => {
    const refund = await help('Hủy vé được không?');
    expect(refund).toContain('hoàn tiền giả lập toàn bộ');
    expect(refund).toContain('mô phỏng thanh toán');
    expect(await help('Thanh toán bị lỗi')).toContain('hoàn tiền giả lập');
  });

  it('lists every field a guest fills in', async () => {
    expect(await help('Có cần đăng nhập không?')).toContain(
      'họ tên, số điện thoại và email',
    );
  });

  it('explains seat types and ticket prices', async () => {
    for (const question of [
      'Có những loại ghế nào?',
      'Có những loại vé nào?',
    ]) {
      expect(await help(question)).toContain('người lớn và HSSV-U22');
    }
    expect(interpretCalls()).toHaveLength(0);
  });
});

describe('question keywords', () => {
  const context = {
    today: '2026-12-22',
    movies: [
      { id: 'dune', title: 'Dune: Hành Tinh Cát - Phần Ba' },
      { id: 'bee', title: 'Mật Vụ Ong 2', originalTitle: 'The Beekeeper 2' },
    ],
    cinemas: [],
    genres: [{ id: 'comedy', name: 'Phim Hài' }],
  };
  const parse = (question: string) => parseQuestion(question, context);

  it.each([
    ['lịch chiếu dune', 'dune'],
    ['mat vu ong may gio chieu', 'bee'],
    ['the beekeeper 2 tối nay', 'bee'],
    ['lịch chiếu hôm nay', null],
  ])('finds the movie in "%s"', (question, id) => {
    expect(parse(question).movieId).toBe(id);
  });

  it('reads weekends, passed days and clock times', () => {
    expect(parse('Cuối tuần có phim gì').date).toBe('2026-12-26');
    expect(parse('Lịch chiếu ngày 5').date).toBe('2027-01-05');
    expect(parse('Phim sau 20:30').fromTime).toBe('20:30');
    expect(parse('Phim trước 5 giờ chiều').toTime).toBe('17:00');
  });

  it('reads the longest length and an age limit', () => {
    expect(parse('Phim dưới 2 tiếng').maxMinutes).toBe(119);
    expect(parse('Phim tối đa 1 tiếng rưỡi').maxMinutes).toBe(90);
    expect(parse('Phim cho trẻ dưới 13 tuổi').age).toBe(12);
  });

  it('does not read a number as the comedy genre', () => {
    expect(parse('Lịch chiếu thứ hai').genreIds).toEqual([]);
    expect(parse('Cho hai người xem phim gì').genreIds).toEqual([]);
    expect(parse('Có phim hài không').genreIds).toEqual(['comedy']);
  });

  it('starts over when the next question is not a follow-up', () => {
    const next = parseConversation(
      'Lịch chiếu tối nay',
      ['Lịch chiếu dune'],
      context,
    );
    expect(next.movieId).toBeNull();
  });
});
