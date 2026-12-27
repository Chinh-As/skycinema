import {
  AGE_RATING_NOTES,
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

const isOpen = (showtime: ScheduleItem) => !showtime.onlineBookingClosed;

function ShowtimeItem({ showtime }: { showtime: ScheduleItem }) {
  const details = (
    <>
      <span>
        <strong>{formatTime(showtime.startsAtIso)}</strong>
        <span aria-hidden="true"> – </span>
        <span className="sr">, dự kiến kết thúc </span>
        {formatTime(showtime.endsAtIso)}
      </span>
      <span>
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
      <span className="tag">Ngừng bán online</span>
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
      <p className="empty">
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
      <p className="note">
        Giờ kết thúc là dự kiến, tính theo thời lượng phim.
      </p>
      <div>
        {days.map((day) => (
          <section key={day.label} className="day">
            <h3>{day.label}</h3>
            <div className="cinemas">
              {day.cinemas.map((cinema) => (
                <div key={cinema.id}>
                  <h4>
                    <svg
                      className="icon"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="M20 10c0 5-5.5 10.2-7.4 11.8a1 1 0 0 1-1.2 0C9.5 20.2 4 15 4 10a8 8 0 0 1 16 0" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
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

function MovieInfo({
  movie,
  poster,
  bookable,
}: {
  movie: MovieDto;
  poster: string | null;
  bookable: boolean;
}) {
  return (
    <section className="movie" aria-label="Thông tin phim">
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
        <span className="tag state">
          {movie.releaseState === 'now-showing' ? 'Đang chiếu' : 'Sắp chiếu'}
        </span>
        {movie.genres.length > 0 && (
          <ul className="genres" aria-label="Thể loại">
            {movie.genres.map((genre) => (
              <li key={genre.id}>
                <a href={genrePath(movie, genre.id)}>
                  <span className="sr">Xem phim cùng thể loại </span>
                  {genre.name}
                </a>
              </li>
            ))}
          </ul>
        )}
        <div>
          <p>
            <span
              className={
                movie.ageRating === 'T18' ? 'tag age adult' : 'tag age'
              }
            >
              {movie.ageRating}
            </span>{' '}
            {movie.durationMinutes} phút
          </p>
          <p className="note">{AGE_RATING_NOTES[movie.ageRating]}</p>
        </div>
        <p className="release">
          Khởi chiếu
          <br />
          <strong>{formatDate(movie.releaseDate)}</strong>
        </p>
      </div>
      <div className="about">
        <p className="description">{movie.description}</p>
        <dl>
          {movie.originalTitle && movie.originalTitle !== movie.title && (
            <>
              <dt>Tên gốc</dt>
              <dd>{movie.originalTitle}</dd>
            </>
          )}
          <dt>Đạo diễn</dt>
          <dd>{movie.director ?? 'Đang cập nhật'}</dd>
          <dt>Diễn viên</dt>
          <dd>{movie.cast ?? 'Đang cập nhật'}</dd>
        </dl>
        <div className="actions">
          {bookable && (
            <a className="button" href="#showtimes">
              Đặt vé
            </a>
          )}
          {movie.trailerUrl && (
            <a className="button second" href={movie.trailerUrl}>
              <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="m6 3 14 9-14 9z" />
              </svg>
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
      heading={movie.title}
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
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m12 19-7-7 7-7M19 12H5" />
        </svg>
        Xem danh sách phim
      </a>
      <MovieInfo
        movie={movie}
        poster={poster}
        bookable={showtimes.some(isOpen)}
      />
      <section className="showtimes" aria-labelledby="showtimes">
        <h2 id="showtimes">Lịch chiếu</h2>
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
