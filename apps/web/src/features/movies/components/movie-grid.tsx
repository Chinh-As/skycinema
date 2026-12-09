import { SkeletonGroup } from '../../../components/ui/skeleton';
import { cn } from '../../../lib/utils';
import type { MovieListItem } from '../types';
import {
  MovieCard,
  MovieCardSkeleton,
  type MovieLinkState,
} from './movie-card';

export const MOVIE_GRID_CLASSES =
  'grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-4 md:gap-y-10 lg:grid-cols-4 lg:gap-x-6';

export function MovieGrid({
  movies,
  linkState,
  className,
}: {
  movies: MovieListItem[];
  linkState?: MovieLinkState;
  className?: string;
}) {
  return (
    <ul className={cn(MOVIE_GRID_CLASSES, 'isolate', className)}>
      {movies.map((movie) => (
        <li key={movie.id} className="flex">
          <MovieCard movie={movie} linkState={linkState} className="w-full" />
        </li>
      ))}
    </ul>
  );
}

export function MovieGridSkeleton({
  count = 8,
  label = 'Đang tải danh sách phim',
}: {
  count?: number;
  label?: string;
}) {
  return (
    <SkeletonGroup label={label} className={MOVIE_GRID_CLASSES}>
      {Array.from({ length: count }, (_, index) => (
        <MovieCardSkeleton key={index} />
      ))}
    </SkeletonGroup>
  );
}
