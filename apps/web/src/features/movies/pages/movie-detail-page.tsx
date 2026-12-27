import { ArrowLeft } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  isRouteErrorResponse,
  Link,
  useLoaderData,
  useLocation,
  useRevalidator,
  useRouteError,
  useSearchParams,
} from 'react-router';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
import { CloudStrip } from '../components/cloud-strip';
import { MovieInfo } from '../components/movie-info';
import { MovieShowtimes } from '../components/movie-showtimes';
import { RelatedMovies } from '../components/related-movies';
import { TrailerDialog } from '../components/trailer-dialog';
import type { movieDetailLoader } from '../loaders';
import {
  applyShowtimeChanges,
  parseShowtimeFilters,
  type ShowtimeFilters,
} from '../showtime-filters';

function backPath(state: unknown) {
  const search = (state as { moviesSearch?: unknown } | null)?.moviesSearch;
  return typeof search === 'string' && search ? `/movies?${search}` : '/movies';
}

function BackLink({ to }: { to: string }) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-11 items-center gap-2 rounded-control text-[15px] font-semibold text-foreground underline-offset-4 hover:underline"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      Quay lại danh sách
    </Link>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const location = useLocation();
  const revalidator = useRevalidator();
  const back = backPath(location.state);
  const retrying = revalidator.state === 'loading';

  return (
    <>
      <title>Không tìm thấy phim · SkyCinema</title>
      <div className="page-container pt-3 pb-14 md:pt-4">
        <BackLink to={back} />
        {isRouteErrorResponse(error) && error.status === 404 ? (
          <EmptyState
            variant="not-found"
            headingLevel={1}
            title="Không tìm thấy phim"
            description="Phim có thể đã ngừng chiếu hoặc đường dẫn chưa đúng."
            action={
              <Button asChild>
                <Link to={back}>Về danh sách phim</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            variant="error"
            headingLevel={1}
            title="Chưa tải được thông tin phim"
            description="Kết nối đang gián đoạn. Bạn thử lại sau ít phút nhé."
            action={
              <Button
                variant="secondary"
                disabled={retrying}
                onClick={() => void revalidator.revalidate()}
              >
                {retrying ? 'Đang tải lại…' : 'Thử lại'}
              </Button>
            }
          />
        )}
      </div>
    </>
  );
}

export default function MovieDetailPage() {
  const { movie } = useLoaderData<typeof movieDetailLoader>();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const reduced = useReducedMotion();
  const [trailerOpen, setTrailerOpen] = useState(false);
  const showtimesRef = useRef<HTMLHeadingElement>(null);

  const filters = useMemo(
    () => parseShowtimeFilters(searchParams),
    [searchParams],
  );

  function updateFilters(changes: Partial<ShowtimeFilters>) {
    setSearchParams((current) => applyShowtimeChanges(current, changes), {
      replace: true,
      preventScrollReset: true,
      state: location.state,
    });
  }

  function scrollToShowtimes() {
    const heading = showtimesRef.current;
    if (!heading) return;
    heading.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
    heading.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (location.hash !== '#showtimes') return;
    const frame = window.requestAnimationFrame(() =>
      showtimesRef.current?.scrollIntoView({ block: 'start' }),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [movie.id, location.hash]);

  return (
    <>
      <title>{`${movie.title} · SkyCinema`}</title>
      <div className="relative isolate">
        <div className="page-container pt-3 pb-6 md:pt-4 md:pb-8">
          <BackLink to={backPath(location.state)} />
          <MovieInfo
            movie={movie}
            onBook={scrollToShowtimes}
            onTrailer={() => setTrailerOpen(true)}
          />
        </div>
        <CloudStrip />
      </div>
      <div className="page-container pb-14 md:pb-16">
        <MovieShowtimes
          movie={movie}
          filters={filters}
          onChange={updateFilters}
          headingRef={showtimesRef}
        />
        <RelatedMovies movieId={movie.id} linkState={location.state} />
      </div>

      <TrailerDialog
        movie={movie}
        open={trailerOpen}
        onClose={() => setTrailerOpen(false)}
      />
    </>
  );
}
