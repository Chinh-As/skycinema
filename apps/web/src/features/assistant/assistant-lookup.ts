import type { AgeRating } from '../../components/ui/age-rating-badge';
import {
  formatTime,
  formatWeekday,
  fromDateKey,
  toDateKey,
} from '../../lib/format';
import { showtimesApi } from '../movies/api/showtimes-api';
import { SHOWTIME_FORMATS } from '../movies/movie-filters';
import { isBookable } from '../movies/showtime-filters';
import type { MovieDetail, ShowtimeWithMovie } from '../movies/types';
import {
  MAX_CARDS,
  ANY_TIME,
  bookableShowtimes,
  byFeatured,
  capitalize,
  card,
  cinemaName,
  dayNote,
  describeAge,
  describeNeeds,
  describeScope,
  groupByMovie,
  guardianNote,
  inTimeRange,
  joinStrong,
  movieCards,
  movieShowtimesPath,
  movieTitle,
  pickCandidates,
  reply,
  showtimesPath,
  strong,
  text,
  toTimes,
  type AnswerDraft,
  type Catalog,
  type ShowtimeScope,
} from './assistant-answer';
import { bookingAnswer, type BookingContext } from './assistant-booking';
import { hasStudentPrice, startingPrice } from './assistant-budget';
import { comparisonAnswer } from './assistant-comparison';
import {
  bookingPlan,
  groupOf,
  isAgeAllowed,
  type ParsedQuestion,
} from './assistant-intent';
import { ENGLISH_STARTERS, STARTER_QUESTIONS } from './types';
import type { Voice } from './assistant-voice';

export const LOCAL_KINDS = new Set([
  'greeting',
  'action',
  'personal',
  'support',
]);
const MAX_TIMES_ONE_MOVIE = 6;

function firstSentence(description: string) {
  return description.split(/(?<=\.)\s/)[0] ?? description;
}

function genreNames(movie: MovieDetail, { genre }: Voice) {
  return movie.genres.map(({ name }) => genre(name)).join(', ') || null;
}

function introduce(movie: MovieDetail, { say }: Voice) {
  return say(` ${firstSentence(movie.description)}`, '');
}

function comingSoonMovie(movie: MovieDetail, { voice }: Catalog) {
  const { say } = voice;
  const release = voice.date(fromDateKey(movie.releaseDate));
  return reply(
    [
      strong(movie.title),
      text(
        say(
          ` khởi chiếu ngày ${release}, hiện chưa mở bán vé.`,
          ` opens on ${release}. Tickets are not on sale yet.`,
        ) + introduce(movie, voice),
      ),
    ],
    { movies: [card(movie, { note: say('Chưa mở bán', 'Not on sale yet') })] },
  );
}

function scheduleLink({ voice: { say } }: Catalog) {
  return { label: say('Xem lịch chiếu', 'See showtimes'), to: '/showtimes' };
}

async function nearestShowtime(scope: ShowtimeScope, movieId?: string) {
  const showtimes = await showtimesApi.list({
    movieId,
    cinemaId: scope.cinemaId,
    format: scope.format,
  });
  const open = showtimes.filter(isBookable);
  const { date } = scope;
  return (
    (date && open.find((showtime) => toDateKey(showtime.startsAt) >= date)) ||
    open[0]
  );
}

async function noShowtimesAnswer(
  scope: ShowtimeScope & { date: string },
  catalog: Catalog,
  movie?: MovieDetail,
) {
  const nearest = await nearestShowtime(scope, movie?.id);
  if (!nearest && movie?.releaseState === 'coming-soon') {
    return comingSoonMovie(movie, catalog);
  }
  const { day, say } = catalog.voice;
  const when = describeScope(scope, catalog);
  const intro = movie
    ? [
        strong(movie.title),
        text(
          say(
            ` không còn suất vào ${when}.`,
            ` has no showtimes left ${when}.`,
          ),
        ),
      ]
    : [
        text(
          say(
            `Không còn suất nào vào ${when}.`,
            `There are no showtimes left ${when}.`,
          ),
        ),
      ];
  if (!nearest) {
    return reply(
      [
        ...intro,
        text(
          say(
            ' Bạn thử rạp hoặc định dạng khác nhé.',
            ' Try another cinema or format.',
          ),
        ),
      ],
      {
        links: [scheduleLink(catalog)],
        suggestions: [say('Phim nào đang chiếu?', 'What movies are showing?')],
      },
    );
  }
  const date = toDateKey(nearest.startsAt);
  const nearestDay = day(nearest.startsAt);
  const nearestMovie = catalog.movies.find(
    (item) => item.id === nearest.movieId,
  );
  const nearestScope = {
    ...scope,
    date,
    timeSlot: null,
    fromTime: null,
    toTime: null,
  };
  return reply(
    [
      ...intro,
      text(say(' Suất gần nhất: ', ' The nearest one is ')),
      ...(movie
        ? []
        : [strong(movieTitle(catalog, nearest)), text(say(' lúc ', ' at '))]),
      strong(
        `${formatTime(nearest.startsAt)} ${say('ngày', 'on')} ${nearestDay}`,
      ),
      text(` ${say('tại', 'at')} ${cinemaName(catalog, nearest.cinemaId)}.`),
    ],
    {
      movies: nearestMovie
        ? [
            card(nearestMovie, {
              note: dayNote(date, catalog.voice),
              to: movieShowtimesPath(nearestMovie.id, nearestScope),
              times: toTimes([nearest], catalog),
            }),
          ]
        : [],
      links: [
        {
          label: say(
            `Lịch chiếu ngày ${nearestDay}`,
            `Showtimes on ${nearestDay}`,
          ),
          to: showtimesPath(nearestScope),
        },
      ],
    },
  );
}

async function scheduleAnswer(question: ParsedQuestion, catalog: Catalog) {
  const { voice } = catalog;
  const { say } = voice;
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  const firstDate = catalog.dates[0];
  const lastDate = catalog.dates.at(-1);
  if (!firstDate || !lastDate) {
    return movie?.releaseState === 'coming-soon'
      ? comingSoonMovie(movie, catalog)
      : reply(
          [
            text(
              say(
                'Hiện chưa có suất chiếu nào đang mở bán.',
                'There are no showtimes on sale right now.',
              ),
            ),
          ],
          {
            links: [
              {
                label: say('Xem phim đang chiếu', 'See movies now showing'),
                to: '/movies',
              },
            ],
          },
        );
  }
  if (
    question.date &&
    question.date < firstDate &&
    question.date >= toDateKey(new Date())
  ) {
    return noShowtimesAnswer(
      { ...question, date: question.date },
      catalog,
      movie,
    );
  }
  if (
    question.date &&
    (question.date < firstDate || question.date > lastDate)
  ) {
    return reply(
      [
        text(say('Lịch chiếu hiện có từ ', 'Showtimes are available from ')),
        strong(voice.date(fromDateKey(firstDate))),
        text(say(' đến ', ' to ')),
        strong(voice.date(fromDateKey(lastDate))),
        text(
          say(
            '. Bạn hỏi một ngày trong khoảng này nhé.',
            '. Please ask about a day in that range.',
          ),
        ),
      ],
      {
        suggestions: [
          say('Lịch chiếu tối nay', 'Showtimes tonight'),
          say('Lịch chiếu ngày mai', 'Showtimes tomorrow'),
        ],
      },
    );
  }

  const upcoming = (
    await showtimesApi.list({
      movieId: movie?.id,
      cinemaId: question.cinemaId,
      date: question.date,
      format: question.format,
      timeSlot: question.timeSlot,
    })
  ).filter((showtime) => inTimeRange(showtime, question));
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
      ? [
          text(
            say(
              ` ${closedCount} suất khác đã ngừng bán online.`,
              ` Online sales have closed for ${closedCount} more.`,
            ),
          ),
        ]
      : [];

  if (movie) {
    const cinemaIds = [...new Set(open.map((showtime) => showtime.cinemaId))];
    return reply(
      [
        text(`${capitalize(when)}, `),
        strong(movie.title),
        text(
          say(
            ` còn ${open.length} suất: `,
            ` has ${open.length} ${open.length === 1 ? 'showtime' : 'showtimes'}: `,
          ),
        ),
        ...cinemaIds.flatMap((cinemaId, index) => [
          text(
            `${index > 0 ? '; ' : ''}${cinemaName(catalog, cinemaId)} ${say('lúc', 'at')} `,
          ),
          ...joinStrong(
            open
              .filter((showtime) => showtime.cinemaId === cinemaId)
              .map((showtime) => formatTime(showtime.startsAt)),
          ),
        ]),
        text('.'),
        ...closedNote,
      ],
      {
        movies: [
          card(movie, {
            note: dayNote(date, catalog.voice),
            to: movieShowtimesPath(movie.id, scope),
            times: toTimes(open, catalog, MAX_TIMES_ONE_MOVIE),
          }),
        ],
        suggestions: nextDaySuggestion(date, voice),
        ...(isAgeAllowed(movie.ageRating, question.age)
          ? {}
          : { keepsLead: true, lead: ageVerdict(movie, question, voice) }),
      },
    );
  }

  const groups = groupByMovie(open, catalog);
  const top = groups[0];
  const first = top?.showtimes[0];
  if (!top || !first) return noShowtimesAnswer(scope, catalog);
  const cinema = cinemaName(catalog, first.cinemaId);
  const price = voice.price(first.priceFrom);
  const otherCount = groups.length - 1;
  return reply(
    [
      text(say('Bạn có thể xem ', 'You can watch ')),
      strong(top.movie.title),
      text(say(' lúc ', ' at ')),
      strong(formatTime(first.startsAt)),
      text(
        say(
          ` tại ${cinema}. Suất ${first.format} ở ${first.roomName.toLowerCase()} có giá từ ${price}.`,
          `, ${cinema}. Tickets for this ${first.format} showtime start at ${price}.`,
        ),
      ),
      ...(groups.length > 1
        ? [
            text(
              say(
                ` ${capitalize(when)} còn ${otherCount} phim khác có suất.`,
                ` ${otherCount} more ${otherCount === 1 ? 'movie has' : 'movies have'} showtimes ${when}.`,
              ),
            ),
          ]
        : []),
    ],
    {
      movies: groups.slice(0, MAX_CARDS).map((group) =>
        card(group.movie, {
          note: dayNote(date, catalog.voice),
          to: movieShowtimesPath(group.movie.id, scope),
          times: toTimes(group.showtimes, catalog),
        }),
      ),
      links: [
        {
          label: say('Xem đủ lịch chiếu', 'See all showtimes'),
          to: showtimesPath(scope),
        },
      ],
      suggestions: nextDaySuggestion(date, voice),
    },
  );
}

function movieNotFoundAnswer({ voice: { say } }: Catalog) {
  return reply([], {
    keepsLead: true,
    lead: [
      text(
        say(
          'Mây không tìm thấy phim này trong danh sách của SkyCinema.',
          "I couldn't find that movie at SkyCinema.",
        ),
      ),
    ],
    links: [{ label: say('Xem tất cả phim', 'See all movies'), to: '/movies' }],
    suggestions: movieListQuestions(say),
  });
}

function movieListQuestions(say: Voice['say']) {
  return [
    say('Phim nào đang chiếu?', 'What movies are showing?'),
    say('Phim nào sắp chiếu?', 'Which movies are coming soon?'),
  ];
}

const RATING_AUDIENCES: Record<AgeRating, [string, string]> = {
  P: ['mọi lứa tuổi', 'all ages'],
  K: [
    'trẻ dưới 13 tuổi xem cùng cha mẹ, và người lớn hơn',
    'children under 13 with a parent, and anyone older',
  ],
  T13: ['khán giả từ đủ 13 tuổi', 'viewers aged 13 and over'],
  T16: ['khán giả từ đủ 16 tuổi', 'viewers aged 16 and over'],
  T18: ['khán giả từ đủ 18 tuổi', 'viewers aged 18 and over'],
};

function ageVerdict(
  movie: MovieDetail,
  viewer: Pick<ParsedQuestion, 'age' | 'ageStated'>,
  voice: Voice,
) {
  const { say } = voice;
  const { ageRating } = movie;
  const audience = say(...RATING_AUDIENCES[ageRating]);
  if (viewer.age === null) {
    return [
      strong(movie.title),
      text(say(` dành cho ${audience}`, ` is for ${audience}`)),
      text(say(` (nhãn ${ageRating}).`, ` (rated ${ageRating}).`)),
    ];
  }
  const isAllowed = isAgeAllowed(ageRating, viewer.age);
  const who = describeAge(viewer, voice);
  return [
    strong(movie.title),
    text(' '),
    strong(
      isAllowed
        ? say(`phù hợp với ${who}`, `is suitable for ${who}`)
        : say(`chưa phù hợp với ${who}`, `is not suitable for ${who}`),
    ),
    text(
      say(
        `, ${isAllowed ? '' : 'vì '}phim có nhãn ${ageRating} dành cho ${audience}.`,
        `: it is rated ${ageRating}, for ${audience}.`,
      ),
    ),
  ];
}

async function ratingAnswer(
  movie: MovieDetail,
  question: ParsedQuestion,
  catalog: Catalog,
) {
  const { voice } = catalog;
  const { say } = voice;
  const lead = ageVerdict(movie, question, voice);
  if (isAgeAllowed(movie.ageRating, question.age)) {
    return reply([], {
      keepsLead: true,
      lead,
      movies: [card(movie, { genres: genreNames(movie, voice) })],
      suggestions: [
        say(`Lịch chiếu ${movie.title}`, `Showtimes for ${movie.title}`),
        say(`Phim tương tự ${movie.title}`, `Movies similar to ${movie.title}`),
      ],
    });
  }
  const others = await recommendAnswer(
    { ...question, movieId: null, movieIds: [], genreIds: [], similar: false },
    catalog,
  );
  return {
    ...others,
    keepsLead: true,
    lead,
    segments:
      others.movies.length > 0 && others.lead.length > 0
        ? [
            text(
              say(
                `Mây tìm thấy phim khác hợp với ${describeAge(question, voice)}: `,
                `Other movies suitable for ${describeAge(question, voice)}: `,
              ),
            ),
            ...joinStrong(others.movies.map((item) => item.title)),
            text('.'),
            ...others.segments,
          ]
        : [...others.lead, ...others.segments],
  };
}

async function movieAnswer(question: ParsedQuestion, catalog: Catalog) {
  const { voice } = catalog;
  const { say } = voice;
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  if (!movie) return movieNotFoundAnswer(catalog);
  if (question.age !== null || question.asksRating) {
    return ratingAnswer(movie, question, catalog);
  }
  const comingSoon = movie.releaseState === 'coming-soon';
  if (comingSoon && !(await nearestShowtime(question, movie.id))) {
    return comingSoonMovie(movie, catalog);
  }
  return reply(
    [
      strong(movie.title),
      text(
        ` · ${movie.ageRating} · ${voice.duration(movie.durationMinutes)}, ${
          comingSoon
            ? say('mở bán sớm, khởi chiếu', 'on sale early, opening on')
            : say('đang chiếu từ', 'showing since')
        } ${voice.date(fromDateKey(movie.releaseDate))}.${introduce(movie, voice)}`,
      ),
    ],
    {
      movies: [card(movie, { genres: genreNames(movie, voice) })],
      links: [
        {
          label: say('Xem lịch chiếu phim này', 'See showtimes for this movie'),
          to: `/movies/${movie.id}#showtimes`,
        },
      ],
      suggestions: [
        say(`Lịch chiếu ${movie.title}`, `Showtimes for ${movie.title}`),
        say(`Phim tương tự ${movie.title}`, `Movies similar to ${movie.title}`),
      ],
    },
  );
}

async function nowShowingAnswer(catalog: Catalog) {
  const { say } = catalog.voice;
  const movies = catalog.movies.filter(
    (movie) => movie.releaseState === 'now-showing',
  );
  const showtimes = await bookableShowtimes(ANY_TIME);
  const onSale = new Set(showtimes.map((showtime) => showtime.movieId));
  const top = movies
    .sort(
      (a, b) =>
        Number(onSale.has(b.id)) - Number(onSale.has(a.id)) || byFeatured(a, b),
    )
    .slice(0, MAX_CARDS);
  return reply(
    [
      text(say('Hiện có ', 'There are ')),
      strong(say(`${movies.length} phim`, `${movies.length} movies`)),
      text(say(' đang chiếu. Nổi bật: ', ' showing now. Highlights: ')),
      ...joinStrong(top.map((movie) => movie.title)),
      text('.'),
    ],
    {
      movies: top.map((movie) =>
        card(movie, {
          note: onSale.has(movie.id)
            ? null
            : say('Chưa có suất', 'No showtimes yet'),
        }),
      ),
      links: [
        {
          label: say(
            'Xem tất cả phim đang chiếu',
            'See all movies now showing',
          ),
          to: '/movies',
        },
      ],
      suggestions: [
        say('Tối nay có phim gì?', "What's showing tonight?"),
        say('Phim nào sắp chiếu?', 'Which movies are coming soon?'),
      ],
    },
  );
}

function releaseNote(movie: MovieDetail, { day, say }: Voice) {
  const release = day(fromDateKey(movie.releaseDate));
  return say(`Khởi chiếu ${release}`, `Opens ${release}`);
}

function comingSoonAnswer(catalog: Catalog) {
  const { day, say } = catalog.voice;
  const movies = catalog.movies
    .filter((movie) => movie.releaseState === 'coming-soon')
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  const nearest = movies.slice(0, MAX_CARDS);
  if (movies.length === 0) {
    return reply([
      text(
        say(
          'Hiện chưa có phim sắp chiếu.',
          'There are no upcoming movies yet.',
        ),
      ),
    ]);
  }
  return reply(
    [
      text(say('Có ', 'Coming soon: ')),
      strong(say(`${movies.length} phim`, `${movies.length} movies`)),
      text(
        movies.length > nearest.length
          ? say(' sắp chiếu, sớm nhất là ', ', starting with ')
          : say(' sắp chiếu: ', ': '),
      ),
      ...nearest.flatMap((movie, index) => [
        ...(index > 0 ? [text(', ')] : []),
        strong(movie.title),
        text(
          say(
            ` (khởi chiếu ${day(fromDateKey(movie.releaseDate))})`,
            ` (${day(fromDateKey(movie.releaseDate))})`,
          ),
        ),
      ]),
      text('.'),
    ],
    {
      movies: nearest.map((movie) =>
        card(movie, {
          note: releaseNote(movie, catalog.voice),
        }),
      ),
      links: [
        {
          label: say('Xem phim sắp chiếu', 'See upcoming movies'),
          to: '/movies?tab=coming-soon',
        },
      ],
    },
  );
}

function ticketKind(isStudent: boolean, { say }: Voice) {
  return isStudent
    ? say(' cho HSSV-U22', ' for students (HSSV-U22)')
    : say(' cho người lớn', ' for adults');
}

async function cheapestAnswer(question: ParsedQuestion, catalog: Catalog) {
  const { voice } = catalog;
  const { say } = voice;
  const named = catalog.movies.find((item) => item.id === question.movieId);
  const { genreIds, movies } = pickCandidates(
    { ...question, movieIds: [] },
    catalog,
  );
  const wanted = new Set((named ? [named] : movies).map((movie) => movie.id));
  const showtimes = (await bookableShowtimes(question)).filter((showtime) =>
    wanted.has(showtime.movieId),
  );
  const when = describeScope(question, catalog);
  const needs = describeNeeds(question, genreIds, catalog);
  const subject = named
    ? [text(say(' của ', ' for ')), strong(named.title)]
    : needs
      ? [text(say(` của phim${needs}`, ` for ${needs}`))]
      : [];
  if (showtimes.length === 0) {
    return reply(
      [
        text(
          say('Mây chưa tìm thấy suất nào', "I couldn't find any showtimes"),
        ),
        ...subject,
        text(when ? ` ${when}.` : '.'),
      ],
      {
        links: [scheduleLink(catalog)],
        suggestions: [
          say('Suất nào rẻ nhất?', 'Which showtime is the cheapest?'),
        ],
      },
    );
  }
  const isStudent = groupOf(question, 1).students > 0;
  const priceOf = (showtime: ShowtimeWithMovie) =>
    startingPrice(showtime, isStudent);
  const price = Math.min(...showtimes.map(priceOf));
  const cheapest = showtimes.filter((showtime) => priceOf(showtime) === price);
  const groups = groupByMovie(cheapest, catalog);
  return reply(
    [
      text(say('Suất rẻ nhất', 'The cheapest showtimes')),
      ...subject,
      text(`${when ? ` ${when}` : ''} ${say('có giá từ', 'start at')} `),
      strong(voice.price(price)),
      text(cheapest.some(hasStudentPrice) ? ticketKind(isStudent, voice) : ''),
      text(
        say(
          `, hiện có ${cheapest.length} suất ở mức này.`,
          `. Showtimes at this price: ${cheapest.length}.`,
        ),
      ),
    ],
    {
      movies: movieCards(groups.slice(0, MAX_CARDS), catalog),
      suggestions: nextDaySuggestion(question.date, voice),
    },
  );
}

async function priceAnswer(question: ParsedQuestion, catalog: Catalog) {
  const { say, price: priceOf } = catalog.voice;
  if (question.cheapest) return cheapestAnswer(question, catalog);
  const movie = catalog.movies.find((item) => item.id === question.movieId);
  const showtimes = (
    await showtimesApi.list({
      movieId: movie?.id,
      cinemaId: question.cinemaId,
      date: question.date,
      format: question.format,
      timeSlot: question.timeSlot,
    })
  ).filter((showtime) => inTimeRange(showtime, question));
  const asksStudent = groupOf(question, 1).students > 0;
  const forStudents = showtimes.filter(hasStudentPrice);
  const isStudent = asksStudent && forStudents.length > 0;
  const prices = SHOWTIME_FORMATS.flatMap((format) => {
    const values = (isStudent ? forStudents : showtimes)
      .filter((showtime) => showtime.format === format)
      .map((showtime) => startingPrice(showtime, isStudent));
    return values.length > 0 ? [{ format, min: Math.min(...values) }] : [];
  });
  if (prices.length === 0) {
    return movie?.releaseState === 'coming-soon'
      ? comingSoonMovie(movie, catalog)
      : reply(
          [
            text(
              say(
                'Chưa có suất chiếu nào phù hợp để báo giá.',
                'There are no matching showtimes to quote a price for.',
              ),
            ),
          ],
          { links: [scheduleLink(catalog)] },
        );
  }
  return reply(
    [
      ...(asksStudent && !isStudent
        ? [
            text(
              say(
                'Các suất này chưa có giá riêng cho HSSV-U22. ',
                'These showtimes have no student price. ',
              ),
            ),
          ]
        : []),
      text(say('Giá vé tham khảo', 'Tickets')),
      text(forStudents.length > 0 ? ticketKind(isStudent, catalog.voice) : ''),
      ...(movie ? [text(say(' của ', ' for ')), strong(movie.title)] : []),
      text(say(' từ ', ' start at ')),
      ...prices.flatMap((price, index) => [
        ...(index > 0 ? [text(', ')] : []),
        strong(priceOf(price.min)),
        text(` (${price.format})`),
      ]),
      ...(!asksStudent && forStudents.length > 0
        ? [
            text(
              say('. Vé HSSV-U22 từ ', '. Student (HSSV-U22) tickets from '),
            ),
            strong(
              priceOf(
                Math.min(
                  ...forStudents.map((showtime) =>
                    startingPrice(showtime, true),
                  ),
                ),
              ),
            ),
          ]
        : []),
      text(
        say(
          '. Giá chính xác hiện trên từng suất chiếu.',
          '. The exact price is shown for each showtime.',
        ),
      ),
    ],
    {
      links: [
        movie
          ? {
              label: say(
                'Xem suất của phim này',
                'See showtimes for this movie',
              ),
              to: `/movies/${movie.id}#showtimes`,
            }
          : scheduleLink(catalog),
      ],
    },
  );
}

function cinemasAnswer(catalog: Catalog) {
  const { say } = catalog.voice;
  if (catalog.cinemas.length === 0) {
    return reply([
      text(
        say(
          'Hiện chưa có rạp nào mở bán suất chiếu.',
          'No cinema has showtimes on sale right now.',
        ),
      ),
    ]);
  }
  return reply(
    [
      text(say('Hiện có ', 'There are ')),
      strong(
        say(
          `${catalog.cinemas.length} rạp`,
          `${catalog.cinemas.length} cinemas`,
        ),
      ),
      text(say(' đang mở bán: ', ' selling tickets now: ')),
      ...joinStrong(catalog.cinemas.map((cinema) => cinema.name)),
      text('.'),
    ],
    {
      links: catalog.cinemas.map((cinema) => ({
        label: say(`Lịch chiếu ${cinema.name}`, `Showtimes at ${cinema.name}`),
        to: `/showtimes?cinema=${cinema.id}`,
      })),
    },
  );
}

function nextDaySuggestion(date: string | null, { say }: Voice) {
  if (!date) return [];
  if (date === toDateKey(new Date())) {
    return [say('Còn ngày mai thì sao?', 'What about tomorrow?')];
  }
  return formatWeekday(fromDateKey(date)) === 'Thứ 7'
    ? [say('Còn chủ nhật thì sao?', 'What about Sunday?')]
    : [];
}

async function recommendAnswer(question: ParsedQuestion, catalog: Catalog) {
  const { voice } = catalog;
  const { say } = voice;
  const { source, genreIds, movies } = pickCandidates(question, catalog);
  const needs = describeNeeds(question, genreIds, catalog, source);
  if (movies.length === 0) {
    return reply([], {
      keepsLead: true,
      lead: [
        text(
          say(
            `Hiện SkyCinema chưa có phim${needs}.`,
            `SkyCinema has no ${needs || 'matching movies'} right now.`,
          ),
        ),
      ],
      links: [
        { label: say('Xem tất cả phim', 'See all movies'), to: '/movies' },
      ],
      suggestions: movieListQuestions(say),
    });
  }

  const hasScope = Boolean(
    question.cinemaId ||
    question.date ||
    question.timeSlot ||
    question.format ||
    question.fromTime ||
    question.toTime,
  );
  const inScope = await bookableShowtimes(question);
  const sold = (showtimes: ShowtimeWithMovie[]) =>
    movies.filter((movie) =>
      showtimes.some((showtime) => showtime.movieId === movie.id),
    );
  const scoped = sold(inScope);
  const isFallback = hasScope && scoped.length === 0;
  const showtimes = isFallback ? await bookableShowtimes(ANY_TIME) : inScope;
  const available = isFallback ? sold(showtimes) : scoped;
  const top = [
    ...available,
    ...(hasScope && available.length > 0
      ? []
      : movies.filter((movie) => !available.includes(movie))),
  ].slice(0, MAX_CARDS);
  const when = question.date
    ? describeScope({ ...question, date: question.date }, catalog)
    : say('thời gian và rạp bạn chọn', 'for the time and cinema you chose');
  const titles = joinStrong(top.map((movie) => movie.title));
  const mood = question.lowMood
    ? [
        text(
          say(
            'Mây mong một bộ phim hay sẽ giúp bạn thấy nhẹ lòng hơn. ',
            'I hope a good movie lifts your spirits a little. ',
          ),
        ),
      ]
    : [];
  const fallback = isFallback
    ? [
        text(
          needs
            ? say(
                `Chưa có suất phim${needs} vào ${when}. `,
                `There are no showtimes for ${needs} ${when}. `,
              )
            : say(
                `Các phim Mây chọn chưa có suất vào ${when}. `,
                `My picks have no showtimes ${when}. `,
              ),
        ),
        text(
          available.length > 0
            ? say('Suất gần nhất: ', 'The nearest showtimes are for ')
            : say('Bạn có thể tham khảo ', 'You could look at '),
        ),
        ...titles,
        text('. '),
      ]
    : [];

  return reply(
    [
      ...fallback,
      ...(available.length === 0
        ? [
            text(
              say(
                'Các phim này hiện chưa mở bán suất nào. ',
                'These movies have no showtimes on sale yet. ',
              ),
            ),
          ]
        : []),
      ...guardianNote(top, question.age, voice),
    ],
    {
      lead: isFallback
        ? mood
        : [
            ...mood,
            text(
              say(
                `Mây gợi ý phim${needs}`,
                `My picks${needs && ` of ${needs}`}`,
              ),
            ),
            text(
              hasScope
                ? say(`, có suất ${when}: `, `, with showtimes ${when}: `)
                : ': ',
            ),
            ...titles,
            text('.'),
          ],
      movies: top.map((movie) => {
        const next = showtimes.find((item) => item.movieId === movie.id);
        const genres = genreNames(movie, voice);
        if (!next) {
          const note =
            movie.releaseState === 'coming-soon'
              ? releaseNote(movie, voice)
              : say('Chưa có suất', 'No showtimes yet');
          return card(movie, { note, genres });
        }
        const date = toDateKey(next.startsAt);
        return card(movie, {
          note: dayNote(date, catalog.voice),
          genres,
          to: movieShowtimesPath(movie.id, {
            cinemaId: isFallback ? null : question.cinemaId,
            format: isFallback ? null : question.format,
            timeSlot: null,
            date,
          }),
          times: toTimes(
            showtimes.filter(
              (item) =>
                item.movieId === movie.id && toDateKey(item.startsAt) === date,
            ),
            catalog,
          ),
        });
      }),
      suggestions: [
        ...(available[0]
          ? [
              say(
                `Lịch chiếu ${available[0].title}`,
                `Showtimes for ${available[0].title}`,
              ),
            ]
          : []),
        ...nextDaySuggestion(question.date, voice),
      ],
    },
  );
}

function actionAnswer(question: ParsedQuestion, catalog: Catalog) {
  const { say } = catalog.voice;
  const movie = catalog.movies.find(
    (item) =>
      item.id === question.movieId && item.releaseState === 'now-showing',
  );
  return reply([], {
    keepsLead: true,
    lead: [
      text(
        say(
          'Mây chỉ tra cứu thông tin, không đặt, giữ chỗ, hủy hay thanh toán thay bạn. Để tự đặt vé: chọn phim, chọn suất, chọn ghế rồi thanh toán.',
          "I can only look things up. I can't book, hold, cancel or pay for you. To book, choose a movie, a showtime and your seats, then pay.",
        ),
      ),
    ],
    links: [
      movie
        ? {
            label: say(
              `Chọn suất ${movie.title}`,
              `Choose a showtime for ${movie.title}`,
            ),
            to: `/movies/${movie.id}#showtimes`,
          }
        : scheduleLink(catalog),
      { label: say('Tra cứu vé đã đặt', 'Look up a booking'), to: '/lookup' },
    ],
  });
}

function supportAnswer({ voice: { say } }: Catalog) {
  return reply(
    [
      text(
        say(
          'Nếu bạn thấy mình không an toàn, hãy gọi ',
          'If you feel unsafe, please call ',
        ),
      ),
      strong('115'),
      text(
        say(
          ' hoặc tìm ngay một người thân ở bên cạnh bạn nhé.',
          ' (emergency services in Vietnam) or ask someone close to stay with you.',
        ),
      ),
    ],
    {
      lead: [
        text(
          say(
            'Mây rất tiếc khi bạn đang phải trải qua điều này. Bạn không cần chịu đựng một mình, hãy nói chuyện với một người bạn tin tưởng.',
            "I'm so sorry you're going through this. You don't have to face it alone. Please talk to someone you trust.",
          ),
        ),
      ],
    },
  );
}

function personalAnswer({ voice: { say } }: Catalog) {
  return reply([], {
    keepsLead: true,
    lead: [
      text(
        say(
          'Mây không xem được vé, đơn hàng hay thông tin tài khoản của bạn. Bạn có thể tra cứu vé bằng mã đặt chỗ ở trang ',
          "I can't see your tickets, orders or account. You can find a ticket with its booking code on this page: ",
        ),
      ),
      strong(say('Tra cứu vé', 'Look up a booking')),
      text('.'),
    ],
    links: [
      { label: say('Tra cứu vé', 'Look up a booking'), to: '/lookup' },
      {
        label: say('Vé của tôi (cần đăng nhập)', 'My tickets (sign-in needed)'),
        to: '/bookings',
      },
    ],
  });
}

function starters({ language }: Voice) {
  return language === 'en' ? [...ENGLISH_STARTERS] : [...STARTER_QUESTIONS];
}

function greetingAnswer({ voice }: Catalog) {
  const { say } = voice;
  return reply([], {
    lead: [
      text(
        say(
          'Chào bạn! Mây giúp bạn chọn phim, tìm lịch chiếu theo ngày hoặc theo rạp, và xem giá vé. Hôm nay bạn muốn xem gì?',
          "Hi! I'm Mây. I can help you choose a movie, find showtimes by day or cinema, and check ticket prices. What would you like to watch?",
        ),
      ),
    ],
    suggestions: starters(voice),
  });
}

function unknownAnswer({ voice }: Catalog) {
  const { say } = voice;
  return reply([], {
    lead: [
      text(
        say(
          'Câu này Mây chưa giúp được. Bạn thử hỏi Mây về phim đang chiếu, lịch chiếu theo ngày, theo rạp hoặc giá vé nhé.',
          "I can't help with that yet. Try asking about movies now showing, showtimes by day or cinema, or ticket prices.",
        ),
      ),
    ],
    suggestions: starters(voice),
  });
}

export function buildAnswer(
  context: BookingContext,
): AnswerDraft | Promise<AnswerDraft> {
  const { question, catalog } = context;
  if (question.asksCompare && !LOCAL_KINDS.has(question.kind)) {
    return comparisonAnswer(question, catalog);
  }
  const plan = LOCAL_KINDS.has(question.kind) ? null : bookingPlan(question);
  if (plan) return bookingAnswer(plan, context);
  switch (question.kind) {
    case 'personal':
      return personalAnswer(catalog);
    case 'action':
      return actionAnswer(question, catalog);
    case 'support':
      return supportAnswer(catalog);
    case 'greeting':
      return greetingAnswer(catalog);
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
      return unknownAnswer(catalog);
  }
}
