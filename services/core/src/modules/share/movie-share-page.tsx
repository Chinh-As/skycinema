import {
  AGE_RATING_NOTES,
  genreLabel,
  type MovieDto,
  type ScheduleItem,
} from '@skycinema/contracts';
import {
  formatDate,
  formatPrice,
  formatTime,
  groupSchedule,
  summarize,
  type DaySchedule,
} from './share-format';
import { ShareLayout, SITE_NAME } from './share-layout';
import { SCHEDULE_DAYS_MAX } from './share-styles';

const SHORT_CAST = 3;
const LONG_DESCRIPTION = 200;
const LONG_TITLE = 26;

const ICONS = {
  back: <path d="m12 19-7-7 7-7M19 12H5" />,
  calendar: (
    <path d="M8 2v4M16 2v4M3 10h18M5 4h14v0a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  pin: (
    <>
      <path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0" />
      <circle cx="12" cy="10" r="3" />
    </>
  ),
  play: <path d="m6 3 14 9-14 9z" />,
  ticket: (
    <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2ZM13 5v2M13 17v2M13 11v2" />
  ),
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function PaperPlane() {
  return (
    <svg className="plane" viewBox="0 0 236 56" aria-hidden="true">
      <path
        className="trail"
        d="M2 32c22-2 38 6 58 5 24-1 34-12 30-22-3-8-15-9-20-1-6 10 6 25 26 30 30 8 62 2 92-15"
      />
      <path d="M176 20 234 2l-24 32-9-10z" fill="#ffd45e" />
      <path d="M176 20 234 2l-33 22-6 14z" fill="#f0b13a" />
      <path d="M201 24 234 2l-39 36z" fill="#c27f1e" />
    </svg>
  );
}

const isOpen = (showtime: ScheduleItem) => !showtime.onlineBookingClosed;

function ShowtimeItem({ showtime }: { showtime: ScheduleItem }) {
  const details = (
    <>
      <span className="hours">
        <strong>{formatTime(showtime.startsAtIso)}</strong>
        <span aria-hidden="true"> – </span>
        <span className="sr">, dự kiến kết thúc </span>
        {formatTime(showtime.endsAtIso)}
      </span>
      <span className="place">
        {showtime.roomName} · {showtime.format}
      </span>
      {showtime.minPriceVnd !== null && (
        <span>Từ {formatPrice(showtime.minPriceVnd)}</span>
      )}
    </>
  );
  return isOpen(showtime) ? (
    <a className="time" href={`/showtimes/${showtime.id}/seats`}>
      {details}
      <span className="sr">, chọn ghế</span>
    </a>
  ) : (
    <div className="time closed">
      {details}
      <strong className="reason">Ngừng bán online</strong>
    </div>
  );
}

function DayPicker({ days }: { days: DaySchedule[] }) {
  const firstOpen = days.findIndex((day) =>
    day.cinemas.some((cinema) => cinema.showtimes.some(isOpen)),
  );
  return (
    <fieldset className="days">
      <legend className="sr">Chọn ngày chiếu</legend>
      {days.map((day, index) => (
        <label key={day.label}>
          <input
            type="radio"
            name="day"
            defaultChecked={index === Math.max(firstOpen, 0)}
          />
          <span>{day.weekday}</span>
          <strong>{day.dayMonth}</strong>
        </label>
      ))}
    </fieldset>
  );
}

function Schedule({
  movie,
  showtimes,
  total,
}: {
  movie: MovieDto;
  showtimes: ScheduleItem[];
  total: number;
}) {
  if (showtimes.length === 0) {
    return (
      <p className="empty glass">
        {movie.releaseState === 'coming-soon'
          ? `Chưa mở bán. Phim khởi chiếu ngày ${formatDate(movie.releaseDate)}.`
          : 'Phim hiện chưa có suất chiếu.'}
      </p>
    );
  }
  const allDays = groupSchedule(showtimes);
  const days = allDays.slice(0, SCHEDULE_DAYS_MAX);
  const truncated = total > showtimes.length || allDays.length > days.length;

  return (
    <div className="schedule">
      <DayPicker days={days} />
      <div>
        {days.map((day) => (
          <section key={day.label} className="day">
            <h3>{day.label}</h3>
            <div className="cinemas">
              {day.cinemas.map((cinema) => (
                <div key={cinema.id} className="cinema glass">
                  <h4>
                    <Icon name="pin" />
                    {cinema.name}
                  </h4>
                  <ul className="times">
                    {cinema.showtimes.map((showtime) => (
                      <li key={showtime.id}>
                        <ShowtimeItem showtime={showtime} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="note">
        Giờ kết thúc là dự kiến, tính theo thời lượng phim.
      </p>
      {truncated && (
        <p>
          <a className="link" href={`/movies/${movie.id}#showtimes`}>
            Xem tất cả {total} suất chiếu
          </a>
        </p>
      )}
    </div>
  );
}

function genrePath(movie: MovieDto, genreId: string) {
  const search = new URLSearchParams({ genre: genreId });
  if (movie.releaseState === 'coming-soon') search.set('tab', 'coming-soon');
  return `/movies?${search}`;
}

function Story({ movie }: { movie: MovieDto }) {
  const cast = movie.cast?.split(', ') ?? [];
  const hasMore =
    cast.length > SHORT_CAST || movie.description.length > LONG_DESCRIPTION;
  return (
    <div className="story">
      <p className="description">{movie.description}</p>
      {(movie.director || cast.length > 0) && (
        <dl>
          {movie.director && (
            <div>
              <dt>Đạo diễn</dt>
              <dd>{movie.director}</dd>
            </div>
          )}
          {cast.length > 0 && (
            <div>
              <dt>Diễn viên</dt>
              <dd>
                {cast.slice(0, SHORT_CAST).join(', ')}
                {cast.length > SHORT_CAST && (
                  <>
                    <span className="short">…</span>
                    <span className="full">
                      , {cast.slice(SHORT_CAST).join(', ')}
                    </span>
                  </>
                )}
              </dd>
            </div>
          )}
        </dl>
      )}
      {hasMore && (
        <details className="more">
          <summary>
            <span className="short">Xem thêm</span>
            <span className="full">Thu gọn</span>
          </summary>
        </details>
      )}
    </div>
  );
}

function MovieInfo({
  movie,
  poster,
  bookable,
}: {
  movie: MovieDto;
  poster: string | null;
  bookable: boolean;
}) {
  const nowShowing = movie.releaseState === 'now-showing';
  return (
    <section className="movie" aria-label="Thông tin phim">
      <span className="glow" aria-hidden="true" />
      <div className="poster">
        {poster ? (
          <img
            src={poster}
            alt={`Poster phim ${movie.title}`}
            width={400}
            height={600}
            fetchPriority="high"
          />
        ) : (
          <span aria-hidden="true">{movie.title}</span>
        )}
      </div>
      <div className="facts">
        <p className={nowShowing ? 'state' : 'state soon'}>
          {nowShowing ? 'Đang chiếu' : 'Sắp chiếu'}
        </p>
        <div>
          <h1 className={movie.title.length > LONG_TITLE ? 'long' : undefined}>
            {movie.title}
          </h1>
          {movie.originalTitle && movie.originalTitle !== movie.title && (
            <p className="original">
              <span className="sr">Tên gốc: </span>
              {movie.originalTitle}
            </p>
          )}
        </div>
        <ul className="meta">
          <li>
            <span
              className={
                movie.ageRating === 'T18' ? 'tag age adult' : 'tag age'
              }
            >
              {movie.ageRating}
            </span>
            {AGE_RATING_NOTES[movie.ageRating]}
          </li>
          <li>
            <Icon name="clock" />
            {movie.durationMinutes} phút
          </li>
          <li>
            <Icon name="calendar" />
            <span className="sr">Khởi chiếu </span>
            {formatDate(movie.releaseDate)}
          </li>
        </ul>
      </div>
      <div className="about">
        {movie.genres.length > 0 && (
          <ul className="genres" aria-label="Thể loại">
            {movie.genres.map((genre) => (
              <li key={genre.id}>
                <a href={genrePath(movie, genre.id)}>
                  <span className="sr">Xem phim cùng thể loại </span>
                  {genreLabel(genre.name)}
                </a>
              </li>
            ))}
          </ul>
        )}
        <Story movie={movie} />
        <div className="actions">
          {bookable && (
            <a className="button" href="#showtimes">
              <Icon name="ticket" />
              {nowShowing ? 'Đặt vé' : 'Đặt vé trước'}
            </a>
          )}
          {movie.trailerUrl && (
            <a className="button second" href={movie.trailerUrl}>
              <Icon name="play" />
              Xem trailer
            </a>
          )}
          <a className="button second" href={`/movies/${movie.id}`}>
            Xem chi tiết
          </a>
        </div>
      </div>
    </section>
  );
}

export interface MovieSharePageProps {
  movie: MovieDto;
  showtimes: ScheduleItem[];
  total: number;
  origin: string;
}

export function MovieSharePage({
  movie,
  showtimes,
  total,
  origin,
}: MovieSharePageProps) {
  const absolute = (url: string | null) => url && new URL(url, origin).href;
  const description = summarize(movie.description);
  const url = new URL(`/share/movies/${movie.id}`, origin).href;
  const poster = absolute(movie.posterUrl);
  const backdrop = absolute(movie.backdropUrl);
  const image = backdrop ?? poster;

  return (
    <ShareLayout
      title={`${movie.title} · ${SITE_NAME}`}
      head={
        <>
          <meta name="description" content={description} />
          <link rel="canonical" href={url} />
          <meta property="og:site_name" content={SITE_NAME} />
          <meta property="og:type" content="video.movie" />
          <meta property="og:locale" content="vi_VN" />
          <meta property="og:title" content={movie.title} />
          <meta property="og:description" content={description} />
          <meta property="og:url" content={url} />
          {image && <meta property="og:image" content={image} />}
          {image && (
            <meta property="og:image:alt" content={`Phim ${movie.title}`} />
          )}
          <meta
            name="twitter:card"
            content={backdrop ? 'summary_large_image' : 'summary'}
          />
        </>
      }
    >
      <a className="back" href="/movies">
        <Icon name="back" />
        Xem danh sách phim
      </a>
      <div className="scene" aria-hidden="true">
        {image && (
          <img
            className={backdrop ? undefined : 'blurred'}
            src={image}
            alt=""
            width={1280}
            height={720}
          />
        )}
      </div>
      <MovieInfo
        movie={movie}
        poster={poster}
        bookable={showtimes.some(isOpen)}
      />
      <section className="showtimes" aria-labelledby="showtimes">
        <div className="title">
          <h2 id="showtimes">Lịch chiếu</h2>
          <PaperPlane />
        </div>
        <Schedule movie={movie} showtimes={showtimes} total={total} />
      </section>
    </ShareLayout>
  );
}

export function ShareErrorPage({
  title,
  message,
}: {
  title: string;
  message: string;
}) {
  return (
    <ShareLayout
      title={`${title} · ${SITE_NAME}`}
      heading={title}
      head={<meta name="robots" content="noindex" />}
    >
      <p>{message}</p>
      <a className="button" href="/movies">
        Xem phim đang chiếu
      </a>
    </ShareLayout>
  );
}
