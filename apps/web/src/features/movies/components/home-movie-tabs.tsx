import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { SkeletonGroup } from '../../../components/ui/skeleton';
import { Tabs, tabPanelProps } from '../../../components/ui/tabs';
import { useMovieList } from '../hooks/use-movies';
import type { ReleaseState } from '../types';
import { MovieCard, MovieCardSkeleton } from './movie-card';

const TAB_ID = 'home-movies';
const GRID_SIZE = 8;

const TABS = [
  { value: 'now-showing', label: 'Đang chiếu' },
  { value: 'coming-soon', label: 'Sắp chiếu' },
] as const satisfies readonly { value: ReleaseState; label: string }[];

const GRID_CLASSES =
  'grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-4 md:gap-y-10 lg:grid-cols-4 lg:gap-x-6';

function MovieGrid({ releaseState }: { releaseState: ReleaseState }) {
  const query = useMovieList({ releaseState, pageSize: GRID_SIZE });

  if (query.isPending) {
    return (
      <SkeletonGroup label="Đang tải danh sách phim" className={GRID_CLASSES}>
        {Array.from({ length: GRID_SIZE }, (_, index) => (
          <MovieCardSkeleton key={index} />
        ))}
      </SkeletonGroup>
    );
  }

  if (query.isError) {
    return (
      <EmptyState
        variant="error"
        headingLevel={3}
        title="Chưa tải được danh sách phim"
        description="Kết nối đang gián đoạn. Bạn thử tải lại sau ít phút nhé."
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  }

  if (query.data.items.length === 0) {
    return (
      <EmptyState
        headingLevel={3}
        title={
          releaseState === 'now-showing'
            ? 'Hiện chưa có phim đang chiếu'
            : 'Chưa có phim sắp chiếu'
        }
        description="Lịch phim mới sẽ được cập nhật sớm."
      />
    );
  }

  return (
    <ul className={GRID_CLASSES}>
      {query.data.items.map((movie) => (
        <li key={movie.id} className="flex">
          <MovieCard movie={movie} className="w-full" />
        </li>
      ))}
    </ul>
  );
}

export function HomeMovieTabs({ className }: { className?: string }) {
  const [tab, setTab] = useState<ReleaseState>('now-showing');

  return (
    <section aria-labelledby={`${TAB_ID}-title`} className={className}>
      <h2 id={`${TAB_ID}-title`} className="sr-only">
        Phim đang chiếu và sắp chiếu
      </h2>
      <div className="flex items-end justify-between gap-3 border-b border-border">
        <Tabs
          items={TABS}
          value={tab}
          onValueChange={setTab}
          label="Danh sách phim"
          idBase={TAB_ID}
          variant="display"
          className="gap-5 border-b-0 sm:gap-10"
        />
        <Link
          to={tab === 'coming-soon' ? '/movies?tab=coming-soon' : '/movies'}
          className="mb-1 inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-control text-sm font-semibold text-accent-foreground hover:underline hover:underline-offset-4"
        >
          Xem tất cả
          <span className="sr-only">
            {' '}
            phim {tab === 'coming-soon' ? 'sắp chiếu' : 'đang chiếu'}
          </span>
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      {TABS.map((item) => (
        <div
          key={item.value}
          {...tabPanelProps(TAB_ID, item.value)}
          hidden={item.value !== tab}
          className="pt-6 focus-visible:outline-offset-4 md:pt-8"
        >
          <MovieGrid releaseState={item.value} />
        </div>
      ))}
    </section>
  );
}
