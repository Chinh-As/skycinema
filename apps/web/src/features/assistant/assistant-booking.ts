import { formatTime, toDateKey } from '../../lib/format';
import { MAX_SEAT_UNITS, type SeatType } from '../bookings/seat-map-logic';
import { isBookable } from '../movies/showtime-filters';
import type { ShowtimeWithMovie } from '../movies/types';
import {
  ANY_TIME,
  MAX_CARDS,
  bookableShowtimes,
  capitalize,
  cinemaName,
  describeNeeds,
  describeScope,
  groupByMovie,
  movieCards,
  movieTitle,
  pickCandidates,
  reply,
  strong,
  text,
  type AnswerDraft,
  type Catalog,
} from './assistant-answer';
import { fetchCombos, fetchSeats } from './assistant-booking-api';
import {
  combosByCount,
  combosForPeople,
  hasStudentPrice,
  sheetOf,
  sumLines,
  ticketCost,
  ticketLines,
  type Combo,
  type CostLine,
  type TicketGroup,
} from './assistant-budget';
import {
  groupOf,
  type BookingPlan,
  type ParsedQuestion,
} from './assistant-intent';
import {
  countFreePlaces,
  pickSeats,
  ticketTotal,
  type SeatPick,
} from './assistant-seats';
import type { AnswerSegment, SeatPreview } from './types';
import type { Voice } from './assistant-voice';

export type BookingContext = {
  question: ParsedQuestion;
  catalog: Catalog;
  viewed: ShowtimeWithMovie | null;
  signal?: AbortSignal;
};

type SeatMap = Awaited<ReturnType<typeof fetchSeats>>;

const DEFAULT_PEOPLE = 2;
const MAX_SHOWTIMES_CHECKED = 4;
const MAX_ROOMS_CHECKED = 8;
const SEAT_TYPES: SeatType[] = ['standard', 'vip', 'couple'];

const SEAT_WORDS = {
  standard: 'ghế thường',
  vip: 'ghế VIP',
  couple: 'ghế đôi',
};
const ENGLISH_SEAT_WORDS = {
  standard: 'standard seats',
  vip: 'VIP seats',
  couple: 'couple seats',
};

function minutesOf(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
}

function dayOf(showtime: ShowtimeWithMovie) {
  return toDateKey(showtime.startsAt);
}

function hasOwnScope(question: ParsedQuestion) {
  return Boolean(
    question.date ||
    question.timeSlot ||
    question.cinemaId ||
    question.format ||
    question.fromTime ||
    question.toTime ||
    question.atTime,
  );
}

function isAboutViewed({ question, viewed }: BookingContext) {
  return (
    viewed !== null &&
    isBookable(viewed) &&
    !hasOwnScope(question) &&
    (question.movieId === null || question.movieId === viewed.movieId)
  );
}

async function showtimesInScope({ question, catalog }: BookingContext) {
  const { movies } = pickCandidates({ ...question, movieIds: [] }, catalog);
  const wanted = new Set(
    question.movieId ? [question.movieId] : movies.map((movie) => movie.id),
  );
  const showtimes = await bookableShowtimes({
    ...question,
    timeSlot: question.atTime ? null : question.timeSlot,
  });
  return showtimes.filter((showtime) => wanted.has(showtime.movieId));
}

function byDistance(target: ShowtimeWithMovie) {
  const minutes = minutesOf(formatTime(target.startsAt));
  const distance = (showtime: ShowtimeWithMovie) =>
    Math.abs(minutesOf(formatTime(showtime.startsAt)) - minutes) +
    (showtime.cinemaId === target.cinemaId ? 0 : 24 * 60);
  return (a: ShowtimeWithMovie, b: ShowtimeWithMovie) =>
    distance(a) - distance(b);
}

function closestTo(showtimes: ShowtimeWithMovie[], time: string | null) {
  if (!time) return showtimes[0];
  const minutes = minutesOf(time);
  const day = showtimes[0] && dayOf(showtimes[0]);
  const distance = (showtime: ShowtimeWithMovie) =>
    Math.abs(minutesOf(formatTime(showtime.startsAt)) - minutes);
  return showtimes
    .filter((showtime) => dayOf(showtime) === day)
    .sort((a, b) => distance(a) - distance(b))[0];
}

async function showtimesToCheck(context: BookingContext) {
  const { question, viewed } = context;
  if (viewed && isAboutViewed(context)) {
    const sameDay = await bookableShowtimes({
      cinemaId: null,
      date: dayOf(viewed),
      format: null,
      timeSlot: null,
    });
    const others = sameDay.filter(
      ({ id, movieId }) => id !== viewed.id && movieId === viewed.movieId,
    );
    return [viewed, ...others.sort(byDistance(viewed))];
  }
  const showtimes = await showtimesInScope(context);
  const first = closestTo(showtimes, question.atTime);
  if (!first) return [];
  const others = showtimes.filter(
    (showtime) => showtime.id !== first.id && dayOf(showtime) === dayOf(first),
  );
  return [first, ...others.sort(byDistance(first))];
}

async function nothingFound({ question, catalog }: BookingContext) {
  const { voice } = catalog;
  const { say } = voice;
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  const when = describeScope(question, catalog);
  const open = movie
    ? (await bookableShowtimes(ANY_TIME)).filter(
        (showtime) => showtime.movieId === movie.id,
      )
    : [];
  const nearest =
    open.find((showtime) => dayOf(showtime) >= (question.date ?? '')) ??
    open[0];
  return reply(
    nearest
      ? [
          text(say('Suất gần nhất: ', 'The nearest one is ')),
          strong(
            `${formatTime(nearest.startsAt)} ${say('ngày', 'on')} ${voice.day(nearest.startsAt)}`,
          ),
          text(
            ` ${say('tại', 'at')} ${cinemaName(catalog, nearest.cinemaId)}.`,
          ),
        ]
      : [],
    {
      keepsLead: true,
      lead: [
        text(
          say(
            'Mây chưa tìm thấy suất nào đang mở bán',
            "I couldn't find any showtimes on sale",
          ),
        ),
        ...(movie ? [text(say(' của ', ' for ')), strong(movie.title)] : []),
        text(when ? ` ${when}.` : '.'),
      ],
      movies: nearest
        ? movieCards(groupByMovie([nearest], catalog), catalog)
        : [],
      links: [
        movie
          ? {
              label: say(
                'Xem lịch chiếu phim này',
                'See showtimes for this movie',
              ),
              to: `/movies/${movie.id}#showtimes`,
            }
          : { label: say('Xem lịch chiếu', 'See showtimes'), to: '/showtimes' },
      ],
    },
  );
}

function askForMovie({ catalog }: BookingContext, people: number) {
  const { say } = catalog.voice;
  const movies = catalog.movies
    .filter((movie) => movie.releaseState === 'now-showing')
    .sort((a, b) => (a.featuredRank ?? 999) - (b.featuredRank ?? 999))
    .slice(0, MAX_CARDS);
  return reply([], {
    keepsLead: true,
    lead: [
      text(
        say(
          'Bạn muốn xem phim nào, để Mây tìm ghế trong suất của phim đó nhé?',
          'Which movie would you like to see? I will look for seats there.',
        ),
      ),
    ],
    suggestions: movies.map(({ title }) =>
      say(
        `${people} ghế cạnh nhau phim ${title}`,
        `${people} seats together for ${title}`,
      ),
    ),
  });
}

function toPreview(
  showtime: ShowtimeWithMovie,
  map: SeatMap,
  pick: SeatPick | null,
  { question, catalog, viewed }: BookingContext,
): SeatPreview {
  const { voice } = catalog;
  const group = groupOf(question, DEFAULT_PEOPLE);
  const hasDiscount =
    group.students > 0 &&
    pick?.seats.some((seat) => seat.studentPriceVnd !== undefined);
  const picked = new Set(pick?.seats.map((seat) => seat.code));
  return {
    movieTitle: movieTitle(catalog, showtime),
    time: formatTime(showtime.startsAt),
    day: voice.day(showtime.startsAt),
    place: `${voice.say(showtime.roomName, showtime.roomName.replace(/^Phòng/, 'Room'))}, ${cinemaName(catalog, showtime.cinemaId)}`,
    format: showtime.format,
    rows: map.rows.map((label) => ({
      label,
      seats: map.seats
        .filter((seat) => seat.row === label)
        .map((seat) => ({
          code: seat.code,
          col: seat.col,
          isPair: seat.type === 'couple',
          state: picked.has(seat.code)
            ? ('picked' as const)
            : seat.status === 'available'
              ? ('free' as const)
              : ('taken' as const),
        })),
    })),
    picked: pick ? voice.join(pick.seats.map((seat) => seat.code)) : null,
    total: pick ? voice.price(ticketTotal(pick.seats, group)) : null,
    kind: pick
      ? [
          ...new Set(
            pick.seats.map((seat) => voice.item(SEAT_WORDS[seat.type])),
          ),
          ...(hasDiscount
            ? [voice.say('có vé HSSV-U22', 'student price')]
            : []),
        ].join(', ')
      : null,
    to: `/showtimes/${showtime.id}/seats`,
    isOpen: showtime.id === viewed?.id,
  };
}

function describePick(
  pick: SeatPick,
  people: number,
  { join, say }: Voice,
): AnswerSegment[] {
  const [first = [], second] = pick.groups;
  const codes = (seats: typeof first) => join(seats.map(({ code }) => code));
  if (second) {
    return [
      text(
        say(
          `không có ${people} ghế liền một dãy, nhưng có hai nhóm gần nhau: `,
          `does not have ${people} seats in one row, but has two groups close together: `,
        ),
      ),
      strong(codes(first)),
      text(say(' cùng ', ' plus ')),
      strong(codes(second)),
      text('.'),
    ];
  }
  if (first[0]?.type === 'couple') {
    return [
      text(
        say(
          `còn ghế đôi cho ${people} người: `,
          `has couple seats for ${people} people: `,
        ),
      ),
      strong(codes(first)),
      text('.'),
    ];
  }
  return people === 1
    ? [
        text(say('còn ghế đẹp: ', 'has a good seat: ')),
        strong(codes(first)),
        text('.'),
      ]
    : [
        text(
          say(
            `còn ${people} ghế cạnh nhau: `,
            `has ${people} seats together: `,
          ),
        ),
        strong(codes(first)),
        text('.'),
      ];
}

function seatNoun(
  { seatType }: ParsedQuestion,
  people: number,
  { say }: Voice,
) {
  if (seatType === 'couple')
    return say('ghế đôi còn trống', 'free couple seats');
  const type = seatType === 'vip' ? ' VIP' : '';
  return people === 1
    ? say(`ghế${type} trống`, `free${type} seats`)
    : say(`${people} ghế${type} cạnh nhau`, `${people}${type} seats together`);
}

async function seatsAnswer(context: BookingContext): Promise<AnswerDraft> {
  const { question, catalog, signal } = context;
  const { voice } = catalog;
  const { say } = voice;
  const group = groupOf(question, DEFAULT_PEOPLE);
  const { people } = group;
  if (people > MAX_SEAT_UNITS) {
    return reply([], {
      keepsLead: true,
      lead: [
        text(
          say(
            `Mỗi lượt đặt được tối đa ${MAX_SEAT_UNITS} chỗ, nên nhóm ${people} người cần chia thành nhiều lượt. Bạn muốn Mây tìm chỗ cho từng nhóm nhỏ không?`,
            `Each booking can have up to ${MAX_SEAT_UNITS} seats, so ${people} people need more than one booking. Shall I look for smaller groups?`,
          ),
        ),
      ],
      suggestions: [
        say('4 ghế cạnh nhau', '4 seats together'),
        say('6 ghế cạnh nhau', '6 seats together'),
      ],
    });
  }
  if (!question.movieId && !hasOwnScope(question) && !isAboutViewed(context)) {
    return askForMovie(context, people);
  }

  const showtimes = await showtimesToCheck(context);
  const [asked, ...others] = showtimes.slice(0, MAX_SHOWTIMES_CHECKED);
  if (!asked) return nothingFound(context);

  const wish = { count: people, type: question.seatType };
  const check = async (showtime: ShowtimeWithMovie) => {
    const map = await fetchSeats(showtime.id, signal);
    return { showtime, map, pick: pickSeats(map.rows, map.seats, wish) };
  };
  const first = await check(asked);
  const found = first.pick
    ? first
    : (await Promise.all(others.map(check))).find(({ pick }) => pick !== null);
  const shown = found ?? first;
  const { showtime } = shown;
  const isViewed = asked.id === context.viewed?.id;
  const time = (item: ShowtimeWithMovie) =>
    strong(
      say(
        `Suất ${formatTime(item.startsAt)}`,
        `The ${formatTime(item.startsAt)} showtime`,
      ),
    );
  const where = (item: ShowtimeWithMovie) =>
    text(
      say(
        ` ngày ${voice.day(item.startsAt)} tại ${cinemaName(catalog, item.cinemaId)} `,
        ` on ${voice.day(item.startsAt)} at ${cinemaName(catalog, item.cinemaId)} `,
      ),
    );
  const freePlaces = countFreePlaces(first.map.seats);
  const isCounting = question.asksSeats && !question.wantsSeats;
  const missedTime =
    question.atTime && question.atTime !== formatTime(asked.startsAt)
      ? [
          text(
            say(
              `Không có suất ${question.atTime}, gần nhất là suất ${formatTime(asked.startsAt)}. `,
              `There is no ${question.atTime} showtime. The nearest is ${formatTime(asked.startsAt)}. `,
            ),
          ),
        ]
      : [];
  const title = movieTitle(catalog, showtime);
  const about = isViewed ? '' : say(` phim ${title}`, ` for ${title}`);

  const seatsTogether = (count: number) =>
    say(`${count} ghế cạnh nhau${about}`, `${count} seats together${about}`);

  return reply([], {
    keepsLead: true,
    lead: [
      ...(question.asksAction
        ? [
            text(
              say(
                'Mây không đặt hay giữ ghế thay bạn, nhưng tìm được chỗ để bạn tự chọn. ',
                "I can't book or hold seats for you, but I can find some for you to choose. ",
              ),
            ),
          ]
        : []),
      ...missedTime,
      ...(isCounting
        ? [
            time(asked),
            where(asked),
            text(say('còn ', 'has ')),
            strong(say(`${freePlaces} chỗ trống`, `${freePlaces} free seats`)),
            text('. '),
          ]
        : []),
      ...(shown.pick === first.pick && first.pick
        ? isCounting
          ? [
              text(say('Trong đó ', 'It ')),
              ...describePick(first.pick, people, voice),
            ]
          : [
              time(asked),
              where(asked),
              ...describePick(first.pick, people, voice),
            ]
        : [
            ...(isCounting ? [] : [time(asked), where(asked)]),
            text(
              say(
                `${isCounting ? 'Suất này ' : ''}không còn ${seatNoun(question, people, voice)}. `,
                `${isCounting ? 'It ' : ''}has no ${seatNoun(question, people, voice)}. `,
              ),
            ),
            ...(shown.pick
              ? [
                  time(showtime),
                  where(showtime),
                  ...describePick(shown.pick, people, voice),
                ]
              : others.length > 0
                ? [
                    text(
                      say(
                        'Các suất gần đó cũng vậy, bạn thử ngày khác nhé.',
                        'Nearby showtimes are the same. Please try another day.',
                      ),
                    ),
                  ]
                : [
                    text(
                      say(
                        'Bạn thử suất hoặc ngày khác nhé.',
                        'Please try another showtime or day.',
                      ),
                    ),
                  ]),
          ]),
    ],
    seats: toPreview(showtime, shown.map, shown.pick, context),
    suggestions: [
      seatsTogether(people === 4 ? 2 : 4),
      question.seatType === 'couple'
        ? seatsTogether(2)
        : say(
            `Còn ghế đôi không${isViewed ? '' : `, phim ${title}`}?`,
            `Any couple seats left${about}?`,
          ),
      totalQuestion(group, question.seatType, isViewed ? '' : title, voice),
    ].filter((item, index, all) => all.indexOf(item) === index),
  });
}

function comboLines(question: ParsedQuestion, combos: Combo[], people: number) {
  return question.comboCount === null
    ? combosForPeople(combos, people)
    : combosByCount(combos, question.comboCount, people);
}

function groupWords({ people, students }: TicketGroup, { say }: Voice) {
  const adults = people - students;
  if (students === 0) {
    return say(
      `${people} người`,
      `${people} ${people === 1 ? 'person' : 'people'}`,
    );
  }
  const studentWords = say(
    `${students} HSSV-U22`,
    `${students} ${students === 1 ? 'student' : 'students'}`,
  );
  return adults === 0
    ? studentWords
    : say(
        `${adults} người lớn và ${studentWords}`,
        `${adults} ${adults === 1 ? 'adult' : 'adults'} and ${studentWords}`,
      );
}

function seatWord(type: SeatType, { say }: Voice) {
  return say(SEAT_WORDS[type], ENGLISH_SEAT_WORDS[type]);
}

function totalQuestion(
  group: TicketGroup,
  type: SeatType | null,
  title: string,
  voice: Voice,
) {
  const who = groupWords(group, voice);
  return voice.say(
    `${who} xem${title && ` ${title}`}${type ? ` ${SEAT_WORDS[type]}` : ''} hết bao nhiêu?`,
    `How much${title && ` for ${title}`} for ${who}${type ? ` with ${ENGLISH_SEAT_WORDS[type]}` : ''}?`,
  );
}

function byCost(group: TicketGroup, type: SeatType | null) {
  const costOf = (showtime: ShowtimeWithMovie) =>
    ticketCost(showtime, group, type) ?? Infinity;
  return (a: ShowtimeWithMovie, b: ShowtimeWithMovie) => costOf(a) - costOf(b);
}

async function seatTypesIn({ id }: ShowtimeWithMovie, signal?: AbortSignal) {
  try {
    const { seats } = await fetchSeats(id, signal);
    return new Set(
      seats
        .filter(({ status }) => status !== 'unavailable')
        .map(({ type }) => type),
    );
  } catch {
    signal?.throwIfAborted();
    return null;
  }
}

async function withSeatType(
  showtimes: ShowtimeWithMovie[],
  type: SeatType,
  group: TicketGroup,
  signal?: AbortSignal,
) {
  const roomOf = ({ cinemaId, roomName }: ShowtimeWithMovie) =>
    `${cinemaId} ${roomName}`;
  const priced = showtimes.filter(
    (showtime) => ticketCost(showtime, group, type) !== null,
  );
  const rooms = new Map<string, ShowtimeWithMovie>();
  for (const showtime of [...priced].sort(byCost(group, type))) {
    if (!rooms.has(roomOf(showtime))) rooms.set(roomOf(showtime), showtime);
  }
  const checked = await Promise.all(
    [...rooms].slice(0, MAX_ROOMS_CHECKED).map(async ([room, showtime]) => {
      const types = await seatTypesIn(showtime, signal);
      return types === null || types.has(type) ? room : null;
    }),
  );
  return priced.filter((showtime) => checked.includes(roomOf(showtime)));
}

async function chooseTickets(context: BookingContext, group: TicketGroup) {
  const { question, viewed, signal } = context;
  const asked = question.seatType;
  const inScope =
    isAboutViewed(context) && viewed
      ? [viewed]
      : await showtimesInScope(context);
  const exact = question.atTime ? closestTo(inScope, question.atTime) : null;
  const candidates = exact ? [exact] : inScope;
  if (asked) {
    const [match] = (await withSeatType(candidates, asked, group, signal)).sort(
      byCost(group, asked),
    );
    const tickets = match && ticketLines(sheetOf(match), group, asked);
    if (tickets) {
      return { showtime: match, type: asked, tickets, types: null };
    }
  }
  const [showtime] = [...candidates].sort(byCost(group, null));
  if (!showtime) return null;
  const types = await seatTypesIn(showtime, signal);
  const sheet = sheetOf(showtime);
  const type =
    SEAT_TYPES.find(
      (item) =>
        item !== asked &&
        (types === null || types.has(item)) &&
        ticketLines(sheet, group, item) !== null,
    ) ?? 'standard';
  const tickets =
    ticketLines(sheet, group, type) ??
    ticketLines({ standard: showtime.priceFrom }, group) ??
    [];
  return { showtime, type, tickets, types };
}

async function quoteAnswer(context: BookingContext): Promise<AnswerDraft> {
  const { question, catalog, signal } = context;
  const { voice } = catalog;
  const { say } = voice;
  const group = groupOf(question, 1);
  const { people } = group;
  const isViewed = isAboutViewed(context);
  const chosen = await chooseTickets(context, group);
  if (!chosen) return nothingFound(context);

  const { showtime, type, tickets, types } = chosen;
  const asked = question.seatType;
  const isSubstitute = asked !== null && asked !== type;
  const isOneShowtime = isViewed || question.atTime !== null;
  const sheet = sheetOf(showtime);
  const extras = question.wantsCombos
    ? comboLines(question, await fetchCombos(showtime.cinemaId, signal), people)
    : [];
  const lines = [...tickets, ...extras];
  const total = sumLines(lines);
  const totalWith = (seats: CostLine[] | null) =>
    seats && sumLines([...seats, ...extras]);
  const vipTotal =
    asked === null && (types === null || types.has('vip'))
      ? totalWith(ticketLines(sheet, group, 'vip'))
      : null;
  const studentTotal =
    question.students === null && hasStudentPrice(showtime)
      ? totalWith(ticketLines(sheet, { people, students: people }, type))
      : null;
  const title = movieTitle(catalog, showtime);
  const name = isViewed ? '' : ` ${title}`;
  const who = groupWords(group, voice);
  const when = describeScope(question, catalog);
  const scope = when ? ` ${when}` : '';

  return reply(
    [
      ...(question.wantsCombos && extras.length === 0
        ? [
            text(
              say(
                'Rạp này hiện chưa bán combo online. ',
                'This cinema does not sell combos online yet. ',
              ),
            ),
          ]
        : []),
      ...(group.students > 0 && !hasStudentPrice(showtime)
        ? [
            text(
              say(
                'Suất này chưa có giá riêng cho HSSV-U22 nên Mây tính theo giá chung. ',
                'This showtime has no student price, so I used the regular price. ',
              ),
            ),
          ]
        : []),
      ...(studentTotal !== null && studentTotal < total
        ? [
            text(
              say(
                `Đây là giá vé người lớn. Nếu tất cả là HSSV-U22 thì tổng là ${voice.price(studentTotal)}. `,
                `These are adult prices. If everyone is a student (HSSV-U22), the total is ${voice.price(studentTotal)}. `,
              ),
            ),
          ]
        : []),
      ...(vipTotal !== null && vipTotal !== total
        ? [
            text(
              say(
                `Nếu chọn ghế VIP thì tổng là ${voice.price(vipTotal)}. `,
                `With VIP seats the total is ${voice.price(vipTotal)}. `,
              ),
            ),
          ]
        : []),
      ...(people > MAX_SEAT_UNITS
        ? [
            text(
              say(
                `Mỗi lượt đặt tối đa ${MAX_SEAT_UNITS} chỗ, nhóm bạn cần chia thành nhiều lượt. `,
                `Each booking can have up to ${MAX_SEAT_UNITS} seats, so your group needs more than one. `,
              ),
            ),
          ]
        : []),
      text(
        say(
          'Đây là giá dự kiến, giá chính xác hiện khi bạn chọn ghế.',
          'This is an estimate. You will see the exact price when you choose seats.',
        ),
      ),
    ],
    {
      keepsLead: true,
      lead: [
        ...(isSubstitute
          ? [
              text(
                isOneShowtime
                  ? say(
                      `Suất ${formatTime(showtime.startsAt)} không có ${seatWord(asked, voice)}. `,
                      `The ${formatTime(showtime.startsAt)} showtime has no ${seatWord(asked, voice)}. `,
                    )
                  : say(
                      `Mây chưa tìm thấy suất nào có ${seatWord(asked, voice)}${scope}. `,
                      `I couldn't find a showtime with ${seatWord(asked, voice)}${scope}. `,
                    ),
              ),
              text(
                say(
                  `Nếu đổi sang ${seatWord(type, voice)}: `,
                  `With ${seatWord(type, voice)} instead: `,
                ),
              ),
            ]
          : []),
        ...say<AnswerSegment[]>(
          [text(`${who} xem `), strong(title), text(' hết khoảng ')],
          [strong(title), text(` for ${who} costs about `)],
        ),
        strong(voice.price(total)),
        text(
          isOneShowtime
            ? '.'
            : `${say(', tính theo suất rẻ nhất', ', based on the cheapest showtime')}${scope}.`,
        ),
      ],
      quote: {
        title,
        subtitle: `${formatTime(showtime.startsAt)} ${say('ngày', 'on')} ${voice.day(showtime.startsAt)}, ${showtime.format}, ${cinemaName(catalog, showtime.cinemaId)}`,
        lines: lines.map(({ label, amountVnd }) => ({
          label: voice.item(label),
          amount: voice.price(amountVnd),
        })),
        total: voice.price(total),
        to: `/showtimes/${showtime.id}/seats`,
        isOpen: isViewed,
      },
      suggestions: [
        ...(question.wantsCombos
          ? []
          : [say('Thêm combo thì sao?', 'What about combos?')]),
        ...(people > 1 && people <= MAX_SEAT_UNITS
          ? [
              say(
                `${people} ghế cạnh nhau${isViewed ? '' : ` phim${name}`}`,
                `${people} seats together${isViewed ? '' : ` for${name}`}`,
              ),
            ]
          : []),
      ],
    },
  );
}

function ticketWords(
  group: TicketGroup,
  type: SeatType | null,
  { say }: Voice,
) {
  const { people, students } = group;
  const count = type === 'couple' ? Math.ceil(people / 2) : people;
  const plural = count === 1 ? '' : 's';
  const seats = {
    standard: say('vé ghế thường', `standard seat${plural}`),
    vip: say('vé ghế VIP', `VIP seat${plural}`),
    couple: say('ghế đôi', `couple seat${plural}`),
  };
  const noun = type ? seats[type] : say('vé', `ticket${plural}`);
  const who =
    students === 0
      ? ''
      : students === people
        ? say(' HSSV-U22', ' at the student price')
        : say(
            ` (có ${students} HSSV-U22)`,
            ` (${students} at the student price)`,
          );
  return `${count} ${noun}${who}`;
}

async function budgetAnswer(context: BookingContext): Promise<AnswerDraft> {
  const { question, catalog, signal } = context;
  const { voice } = catalog;
  const { say } = voice;
  const { seatType } = question;
  const group = groupOf(question, 1);
  const { people } = group;
  const budget = question.budget ?? 0;
  const inScope = await showtimesInScope(context);
  const showtimes = seatType
    ? await withSeatType(inScope, seatType, group, signal)
    : inScope;
  const when = describeScope(question, catalog);
  if (seatType && inScope.length > 0 && showtimes.length === 0) {
    const word = seatWord(seatType, voice);
    return reply([], {
      keepsLead: true,
      lead: [
        text(
          say(
            `Mây chưa tìm thấy suất nào có ${word}${when ? ` ${when}` : ''}. Bạn thử loại ghế khác nhé.`,
            `I couldn't find a showtime with ${word}${when ? ` ${when}` : ''}. Please try another seat type.`,
          ),
        ),
      ],
      suggestions: [
        say(
          `Có ${voice.price(budget)} cho ${groupWords(group, voice)}`,
          `${voice.price(budget)} for ${groupWords(group, voice)}`,
        ),
      ],
    });
  }
  const cinemaIds = [...new Set(showtimes.map(({ cinemaId }) => cinemaId))];
  const menus = new Map(
    await Promise.all(
      cinemaIds.map(async (id) => [id, await fetchCombos(id, signal)] as const),
    ),
  );
  const extrasAt = (cinemaId: string) =>
    comboLines(question, menus.get(cinemaId) ?? [], people);
  const costOf = (showtime: ShowtimeWithMovie) =>
    (ticketCost(showtime, group, seatType) ?? Infinity) +
    (question.wantsCombos ? sumLines(extrasAt(showtime.cinemaId)) : 0);
  const { genreIds } = pickCandidates({ ...question, movieIds: [] }, catalog);
  const needs = describeNeeds(question, genreIds, catalog);
  const tickets = ticketWords(group, seatType, voice);
  const purpose = say(
    `${tickets}${needs ? ` phim${needs}` : ''}${question.wantsCombos ? ' kèm combo' : ''}`,
    `${tickets}${needs ? ` to ${needs}` : ''}${question.wantsCombos ? ' with combos' : ''}`,
  );
  const priceNote = (showtime: ShowtimeWithMovie) => {
    if (group.students > 0) {
      return hasStudentPrice(showtime)
        ? ''
        : say(
            ' Suất này chưa có giá riêng cho HSSV-U22 nên Mây tính theo giá chung.',
            ' This showtime has no student price, so I used the regular price.',
          );
    }
    return question.students === null && hasStudentPrice(showtime)
      ? say(
          ' Mây tính theo giá người lớn, vé HSSV-U22 có giá riêng.',
          ' I used adult prices. Student (HSSV-U22) tickets have their own price.',
        )
      : '';
  };

  const [cheapest] = [...showtimes].sort((a, b) => costOf(a) - costOf(b));
  if (!cheapest) return nothingFound(context);
  const affordable = showtimes.filter((showtime) => costOf(showtime) <= budget);
  if (affordable.length === 0) {
    return reply([], {
      keepsLead: true,
      lead: [
        text(
          say(
            `${voice.price(budget)} chưa đủ cho ${purpose}${when ? ` ${when}` : ''}. Rẻ nhất hiện là `,
            `${voice.price(budget)} is not enough for ${purpose}${when ? ` ${when}` : ''}. The cheapest is `,
          ),
        ),
        strong(voice.price(costOf(cheapest))),
        text(
          `${say(' ở suất dưới đây.', ', shown below.')}${priceNote(cheapest)}`,
        ),
      ],
      movies: movieCards(groupByMovie([cheapest], catalog), catalog),
      suggestions: question.wantsCombos
        ? [
            say(
              `Có ${voice.price(budget)} cho ${groupWords(group, voice)}`,
              `${voice.price(budget)} for ${groupWords(group, voice)}`,
            ),
          ]
        : [say('Suất nào rẻ nhất?', 'Which showtime is the cheapest?')],
    });
  }

  const groups = groupByMovie(affordable, catalog);
  const [top] = groups;
  const example = top?.showtimes[0] ?? cheapest;
  const left = budget - costOf(example);
  const exampleTitle = movieTitle(catalog, example);
  const extras = extrasAt(example.cinemaId);
  const canAddCombo =
    !question.wantsCombos && extras.length > 0 && sumLines(extras) <= left;

  return reply(
    [
      text(
        say(
          `Ví dụ ${exampleTitle} lúc ${formatTime(example.startsAt)} hết ${voice.price(costOf(example))}, còn dư ${voice.price(left)}`,
          `For example, ${exampleTitle} at ${formatTime(example.startsAt)} costs ${voice.price(costOf(example))}, leaving ${voice.price(left)}`,
        ),
      ),
      text(
        canAddCombo
          ? `${say(', đủ thêm', ', enough to add')} ${voice.join(extras.map(({ label }) => voice.item(label)))} (${voice.price(sumLines(extras))}).`
          : '.',
      ),
      text(priceNote(example)),
    ],
    {
      keepsLead: true,
      lead: [
        text(
          say(
            `Với ${voice.price(budget)} cho ${purpose}, Mây tìm thấy `,
            `With ${voice.price(budget)} for ${purpose}, I found `,
          ),
        ),
        strong(
          say(
            `${affordable.length} suất`,
            `${affordable.length} ${affordable.length === 1 ? 'showtime' : 'showtimes'}`,
          ),
        ),
        text(
          `${say(' vừa túi tiền', ' within your budget')}${when ? ` ${when}` : ''}.`,
        ),
      ],
      movies: movieCards(groups.slice(0, MAX_CARDS), catalog),
      suggestions: [totalQuestion(group, seatType, exampleTitle, voice)],
    },
  );
}

async function combosAnswer(context: BookingContext): Promise<AnswerDraft> {
  const { question, catalog, viewed, signal } = context;
  const { voice } = catalog;
  const { say } = voice;
  const cinemaId = question.cinemaId ?? viewed?.cinemaId;
  const cinemas = catalog.cinemas.filter(
    (cinema) => !cinemaId || cinema.id === cinemaId,
  );
  const menus = await Promise.all(
    cinemas.map(async (cinema) => ({
      cinema: cinema.name.replace(/^SkyCinema /, ''),
      combos: await fetchCombos(cinema.id, signal),
    })),
  );
  const { people } = question;
  const offers = menus.flatMap(({ cinema, combos }) => {
    if (people !== null) {
      const lines = comboLines(question, combos, people);
      return lines.length === 0
        ? []
        : [
            {
              cinema,
              label: voice.join(lines.map(({ label }) => voice.item(label))),
              description: '',
              amount: sumLines(lines),
            },
          ];
    }
    const sorted = [...combos].sort((a, b) => a.priceVnd - b.priceVnd);
    return (question.cheapest ? sorted.slice(0, 1) : sorted).map((combo) => ({
      cinema,
      label: voice.item(combo.name),
      description: voice.item(combo.description),
      amount: combo.priceVnd,
    }));
  });
  if (offers.length === 0) {
    return reply([], {
      keepsLead: true,
      lead: [
        text(
          say(
            'Hiện chưa có combo nào bán online.',
            'No combos are sold online right now.',
          ),
        ),
      ],
    });
  }

  const labels = [...new Set(offers.map(({ label }) => label))];
  const describe = (label: string): AnswerSegment[] => {
    const same = offers.filter((offer) => offer.label === label);
    const prices = [...new Set(same.map(({ amount }) => amount))].sort(
      (a, b) => a - b,
    );
    const description = same[0]?.description;
    return [
      strong(capitalize(label)),
      text(description ? ` (${description}): ` : ': '),
      text(
        prices
          .map(
            (price) =>
              `${voice.price(price)} ${say('ở', 'at')} ${voice.join(same.filter(({ amount }) => amount === price).map(({ cinema }) => cinema))}`,
          )
          .join('; '),
      ),
      text('. '),
    ];
  };
  return reply(
    [
      text(
        say(
          'Bạn thêm combo ở bước ngay sau khi chọn ghế.',
          'You can add combos right after choosing your seats.',
        ),
      ),
    ],
    {
      keepsLead: true,
      lead: [
        ...(people === null
          ? []
          : [
              text(
                say(
                  `Rẻ nhất cho ${people} người: `,
                  `Cheapest for ${people} people: `,
                ),
              ),
            ]),
        ...labels.flatMap(describe),
      ],
      suggestions: [2, 4]
        .filter((count) => count !== people)
        .map((count) =>
          say(`Combo cho ${count} người`, `Combos for ${count} people`),
        ),
    },
  );
}

export function bookingAnswer(
  plan: BookingPlan,
  context: BookingContext,
): Promise<AnswerDraft> {
  switch (plan) {
    case 'seats':
      return seatsAnswer(context);
    case 'quote':
      return quoteAnswer(context);
    case 'budget':
      return budgetAnswer(context);
    case 'combos':
      return combosAnswer(context);
  }
}
