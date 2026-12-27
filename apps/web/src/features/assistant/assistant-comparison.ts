import { formatTime, toDateKey } from '../../lib/format';
import type { MovieDetail } from '../movies/types';
import {
  ANY_TIME,
  bookableShowtimes,
  byFeatured,
  cinemaName,
  describeAge,
  guardianNote,
  movieShowtimesPath,
  reply,
  strong,
  text,
  type Catalog,
} from './assistant-answer';
import {
  MAX_COMPARED,
  isAgeAllowed,
  type ParsedQuestion,
} from './assistant-intent';
import type { AnswerSegment } from './types';

type Side = {
  movie: MovieDetail;
  priceFrom: number | null;
  next: { time: string; day: string; cinema: string; date: string } | null;
};

function askWhichMovies({ movies, voice: { say } }: Catalog) {
  const [first, second, third] = movies
    .filter((movie) => movie.releaseState === 'now-showing')
    .sort(byFeatured)
    .map((movie) => movie.title);
  const pair = (a?: string, b?: string) =>
    a && b ? [say(`So sánh ${a} với ${b}`, `Compare ${a} and ${b}`)] : [];
  return reply([], {
    keepsLead: true,
    lead: [
      text(
        say(
          'Bạn cho Mây tên hai phim đang có ở SkyCinema để so sánh nhé.',
          'Tell me two movies at SkyCinema and I will compare them.',
        ),
      ),
    ],
    suggestions: [...pair(first, second), ...pair(first, third)],
  });
}

function differences(
  [a, b]: [Side, Side],
  { voice }: Catalog,
): AnswerSegment[] {
  const { say } = voice;
  const minutes = a.movie.durationMinutes - b.movie.durationMinutes;
  const shorter = minutes > 0 ? b : a;
  const cheaper = (a.priceFrom ?? 0) > (b.priceFrom ?? 0) ? b : a;
  const length = voice.duration(Math.abs(minutes));
  const lowest = voice.price(cheaper.priceFrom ?? 0);
  const facts = [
    minutes !== 0 && {
      title: shorter.movie.title,
      words: say(` ngắn hơn ${length}`, ` is ${length} shorter`),
    },
    a.priceFrom !== null &&
      b.priceFrom !== null &&
      a.priceFrom !== b.priceFrom && {
        title: cheaper.movie.title,
        words: say(
          ` có vé rẻ hơn, từ ${lowest}`,
          ` has cheaper tickets, from ${lowest}`,
        ),
      },
  ].filter((fact) => fact !== false);
  return facts.flatMap(({ title, words }, index) => {
    if (index === 0) return [strong(title), text(words)];
    return facts[0]?.title === title
      ? [text(`${say(' và', ' and')}${words}`)]
      : [text('; '), strong(title), text(words)];
  });
}

export async function comparisonAnswer(
  question: ParsedQuestion,
  catalog: Catalog,
) {
  const { voice } = catalog;
  const { say } = voice;
  const movies = question.compareIds.flatMap(
    (id) => catalog.movies.find((movie) => movie.id === id) ?? [],
  );
  const [first, second] = movies;
  if (!first || !second || movies.length < MAX_COMPARED) {
    return askWhichMovies(catalog);
  }

  const showtimes = await bookableShowtimes(ANY_TIME);
  const sideOf = (movie: MovieDetail): Side => {
    const own = showtimes.filter((item) => item.movieId === movie.id);
    const [next] = own;
    return {
      movie,
      priceFrom:
        own.length > 0 ? Math.min(...own.map((item) => item.priceFrom)) : null,
      next: next
        ? {
            time: formatTime(next.startsAt),
            day: voice.day(next.startsAt),
            cinema: cinemaName(catalog, next.cinemaId),
            date: toDateKey(next.startsAt),
          }
        : null,
    };
  };
  const sides: [Side, Side] = [sideOf(first), sideOf(second)];
  const unsuitable = movies.filter(
    (movie) => !isAgeAllowed(movie.ageRating, question.age),
  );
  const parts = differences(sides, catalog);
  const none = say('Chưa có suất', 'None yet');
  const row = (label: string, value: (side: Side) => string) => ({
    label,
    values: sides.map(value),
  });

  return reply(
    [
      ...unsuitable.map((movie) =>
        text(
          say(
            `${movie.title} (nhãn ${movie.ageRating}) chưa phù hợp với ${describeAge(question, voice)}. `,
            `${movie.title} (rated ${movie.ageRating}) is not suitable for ${describeAge(question, voice)}. `,
          ),
        ),
      ),
      ...guardianNote(movies, question.age, voice),
    ],
    {
      keepsLead: true,
      lead:
        parts.length > 0
          ? [...parts, text('.')]
          : [
              text(
                say(
                  'Mây đặt hai phim cạnh nhau để bạn dễ chọn nhé.',
                  'Here are the two movies side by side.',
                ),
              ),
            ],
      comparison: {
        movies: sides.map(({ movie, next }) => ({
          id: movie.id,
          title: movie.title,
          posterUrl: movie.posterUrl,
          to: next
            ? movieShowtimesPath(movie.id, { ...ANY_TIME, date: next.date })
            : `/movies/${movie.id}`,
        })),
        rows: [
          row(
            say('Thể loại', 'Genre'),
            ({ movie }) =>
              movie.genres.map(({ name }) => voice.genre(name)).join(', ') ||
              '–',
          ),
          row(say('Thời lượng', 'Length'), ({ movie }) =>
            voice.duration(movie.durationMinutes),
          ),
          row(say('Độ tuổi', 'Rating'), ({ movie }) => movie.ageRating),
          row(say('Giá từ', 'From'), ({ priceFrom }) =>
            priceFrom === null ? none : voice.price(priceFrom),
          ),
          row(say('Suất gần nhất', 'Next showtime'), ({ next }) =>
            next
              ? `${next.time} ${say('ngày', 'on')} ${next.day}, ${next.cinema.replace(/^SkyCinema /, '')}`
              : none,
          ),
        ],
      },
      suggestions: sides
        .filter(({ next }) => next !== null)
        .map(({ movie: { title } }) =>
          say(`Lịch chiếu ${title}`, `Showtimes for ${title}`),
        ),
    },
  );
}
