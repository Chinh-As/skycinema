import { ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Tabs, tabPanelProps } from '../../../components/ui/tabs';
import { useMovieList } from '../hooks/use-movies';
import { MOVIES_PAGE_SIZE } from '../queries';
import type { ReleaseState } from '../types';
import { MovieGrid, MovieGridSkeleton } from './movie-grid';

const TAB_ID = 'home-movies';

const TABS = [
  { value: 'now-showing', label: 'Đang chiếu' },
  { value: 'coming-soon', label: 'Sắp chiếu' },
] as const satisfies readonly { value: ReleaseState; label: string }[];

function TabGrid({ releaseState }: { releaseState: ReleaseState }) {
  const query = useMovieList({ releaseState, pageSize: MOVIES_PAGE_SIZE });

  if (query.isPending) {
    return <MovieGridSkeleton count={MOVIES_PAGE_SIZE} />;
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

  return <MovieGrid movies={query.data.items} />;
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
          className="gap-4 border-b-0 max-[359px]:gap-3 max-[359px]:[&>button]:text-[17px] sm:gap-10"
        />
        <Link
          to={tab === 'coming-soon' ? '/movies?tab=coming-soon' : '/movies'}
          className="flight-link group mb-1 inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-control text-sm font-semibold text-accent-foreground [--flight-bottom:7px]"
        >
          Xem tất cả
          <span className="sr-only">
            {' '}
            phim {tab === 'coming-soon' ? 'sắp chiếu' : 'đang chiếu'}
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 transition-[translate] duration-200 group-hover:motion-safe:translate-x-0.5"
          />
        </Link>
      </div>
      {TABS.map((item) => (
        <div
          key={item.value}
          {...tabPanelProps(TAB_ID, item.value)}
          hidden={item.value !== tab}
          className="pt-6 focus-visible:outline-offset-4 md:pt-8"
        >
          <TabGrid releaseState={item.value} />
        </div>
      ))}
    </section>
  );
}
