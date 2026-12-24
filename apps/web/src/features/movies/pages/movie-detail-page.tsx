import { ArrowLeft, Play } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  useLocation,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { SkyBand } from '../../../components/sky/sky-band';
import { AgeRatingBadge } from '../../../components/ui/age-rating-badge';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '../../../components/ui/skeleton';
import { useDemoState } from '../../../hooks/use-demo-state';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
import { formatDate, formatDuration } from '../../../lib/format';
import { MovieShowtimes } from '../components/movie-showtimes';
import { Poster } from '../components/poster';
import { TrailerDialog } from '../components/trailer-dialog';
import { useMovie } from '../hooks/use-movies';
import { useShowtimes } from '../hooks/use-showtimes';
import {
  applyShowtimeChanges,
  parseShowtimeFilters,
  type ShowtimeFilters,
} from '../showtime-filters';
import type { MovieDetail } from '../types';

function backPath(state: unknown) {
  const search = (state as { moviesSearch?: unknown } | null)?.moviesSearch;
  return typeof search === 'string' && search ? `/movies?${search}` : '/movies';
}

function BackLink({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-11 items-center gap-2 rounded-control text-[15px] text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      Quay lại danh sách
    </Link>
  );
}

function CrewRow({ label, value }: { label: string; value: string | null }) {
  return (
    <>
      <dt className="font-semibold text-foreground">{label}</dt>
      <dd className="text-muted-foreground">{value ?? 'Đang cập nhật'}</dd>
    </>
  );
}

function MovieInfo({
  movie,
  bookable,
  onBook,
  onTrailer,
}: {
  movie: MovieDetail;
  bookable: boolean;
  onBook: () => void;
  onTrailer: () => void;
}) {
  const nowShowing = movie.releaseState === 'now-showing';

  return (
    <section
      aria-label="Thông tin phim"
      className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-6 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-9"
    >
      <Poster
        movie={movie}
        loading="eager"
        alt={`Poster phim ${movie.title}`}
        className="shadow-[0_14px_30px_-20px_rgb(16_47_80/0.7)] lg:row-span-2"
      />

      <div className="grid content-start justify-items-start gap-3">
        <Badge tone="highlight" className="text-sm">
          {nowShowing ? 'Đang chiếu' : 'Sắp chiếu'}
        </Badge>
        {movie.genres.length > 0 && (
          <ul aria-label="Thể loại" className="flex flex-wrap gap-1.5">
            {movie.genres.map((genre) => (
              <li
                key={genre.id}
                className="rounded-full border border-border bg-card px-2.5 py-0.5 text-[13px] text-foreground"
              >
                {genre.name}
              </li>
            ))}
          </ul>
        )}
        <p className="flex items-center gap-2.5 text-base text-foreground">
          <AgeRatingBadge rating={movie.ageRating} />
          {formatDuration(movie.durationMinutes)}
        </p>
        <p className="grid text-[15px] leading-6">
          <span className="text-muted-foreground">Khởi chiếu</span>
          <span className="font-semibold text-muted-foreground">
            {formatDate(`${movie.releaseDate}T12:00:00+07:00`)}
          </span>
        </p>
      </div>

      <div className="col-span-2 grid content-start gap-5 lg:col-span-1 lg:col-start-2">
        <p className="max-w-[46rem] text-base leading-7 text-foreground">
          {movie.description}
        </p>
        <dl className="grid w-fit grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]">
          <CrewRow label="Đạo diễn" value={movie.director} />
          <CrewRow label="Diễn viên" value={movie.cast} />
        </dl>
        <div className="flex flex-wrap gap-3">
          {bookable && (
            <Button size="lg" onClick={onBook}>
              Đặt vé
            </Button>
          )}
          <Button
            size="lg"
            variant={bookable ? 'secondary' : 'default'}
            onClick={onTrailer}
          >
            <Play aria-hidden="true" />
            Xem trailer
          </Button>
        </div>
      </div>
    </section>
  );
}

function DetailSkeleton() {
  return (
    <SkeletonGroup
      label="Đang tải thông tin phim"
      className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-x-6 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-x-9"
    >
      <Skeleton className="aspect-[2/3] rounded-poster" />
      <div className="grid content-start gap-3">
        <Skeleton className="h-6 w-24" />
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-5 w-32" />
        <Skeleton className="mt-4 hidden h-20 w-full max-w-xl lg:block" />
      </div>
    </SkeletonGroup>
  );
}

export default function MovieDetailPage() {
  const { movieId = '' } = useParams();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const demo = useDemoState();
  const reduced = useReducedMotion();
  const query = useMovie(movieId, { demoState: demo.state });
  const [trailerOpen, setTrailerOpen] = useState(false);
  const showtimesRef = useRef<HTMLHeadingElement>(null);

  const back = backPath(location.state);
  const filters = useMemo(
    () => parseShowtimeFilters(searchParams),
    [searchParams],
  );
  const movie = query.data;
  const comingSoon = movie?.releaseState === 'coming-soon';
  const presale = useShowtimes({ movieId }, { enabled: comingSoon });

  function updateFilters(changes: Partial<ShowtimeFilters>) {
    setSearchParams((current) => applyShowtimeChanges(current, changes), {
      replace: true,
      preventScrollReset: true,
      state: location.state,
    });
  }

  function scrollToShowtimes(smooth: boolean) {
    const heading = showtimesRef.current;
    if (!heading) return;
    heading.scrollIntoView({
      behavior: smooth && !reduced ? 'smooth' : 'auto',
      block: 'start',
    });
    heading.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!movie || location.hash !== '#showtimes') return;
    const frame = window.requestAnimationFrame(() =>
      showtimesRef.current?.scrollIntoView({ block: 'start' }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [movie, location.hash]);

  if (query.isPending) {
    return (
      <>
        <SkyBand
          title={
            <>
              <span className="sr-only">Đang tải phim</span>
              <span
                aria-hidden="true"
                className="skeleton inline-block h-11 w-56 rounded-control align-middle"
              />
            </>
          }
        />
        <div className="page-container pt-4 pb-14 md:pt-6">
          <BackLink to={back} />
          <div className="mt-4">
            <DetailSkeleton />
          </div>
        </div>
      </>
    );
  }

  if (query.isError || !movie) {
    return (
      <>
        <title>Không tìm thấy phim · SkyCinema</title>
        <SkyBand title="Phim" />
        <div className="page-container pt-4 pb-14 md:pt-6">
          <BackLink to={back} />
          {query.isError ? (
            <EmptyState
              variant="error"
              title="Chưa tải được thông tin phim"
              description="Kết nối đang gián đoạn. Bạn thử lại sau ít phút nhé."
              action={
                <Button
                  variant="secondary"
                  onClick={() => void query.refetch()}
                >
                  Thử lại
                </Button>
              }
            />
          ) : (
            <EmptyState
              variant="not-found"
              title="Không tìm thấy phim"
              description="Phim có thể đã ngừng chiếu hoặc đường dẫn chưa đúng."
              action={
                <Button asChild>
                  <Link to={back}>Về danh sách phim</Link>
                </Button>
              }
            />
          )}
        </div>
      </>
    );
  }

  return (
    <>
      <title>{`${movie.title} · SkyCinema`}</title>
      <SkyBand title={movie.title} />
      <div className="page-container pt-4 pb-14 md:pt-6 md:pb-16">
        <BackLink to={back} />
        <div className="mt-4">
          <MovieInfo
            movie={movie}
            bookable={!comingSoon || Boolean(presale.data?.length)}
            onBook={() => scrollToShowtimes(true)}
            onTrailer={() => setTrailerOpen(true)}
          />
        </div>

        <section
          aria-labelledby="showtimes"
          className="mt-9 border-t border-border pt-8 md:mt-10"
        >
          <h2
            ref={showtimesRef}
            id="showtimes"
            tabIndex={-1}
            className="mb-5 scroll-mt-24 font-display text-[34px] leading-tight text-foreground focus:outline-none md:text-[38px]"
          >
            Lịch chiếu
          </h2>
          <MovieShowtimes
            movie={movie}
            filters={filters}
            onChange={updateFilters}
          />
        </section>
      </div>

      <TrailerDialog
        movie={movie}
        open={trailerOpen}
        onClose={() => setTrailerOpen(false)}
      />
    </>
  );
}
