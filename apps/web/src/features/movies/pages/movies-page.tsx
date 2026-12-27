import { useEffect, useId, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { SkyBand } from '../../../components/sky/sky-band';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Pagination } from '../../../components/ui/pagination';
import { Select } from '../../../components/ui/select';
import { Tabs, tabPanelProps } from '../../../components/ui/tabs';
import { useDemoState } from '../../../hooks/use-demo-state';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
import { cn } from '../../../lib/utils';
import type { MovieLinkState } from '../components/movie-card';
import { MovieFilters } from '../components/movie-filters';
import { MovieGrid, MovieGridSkeleton } from '../components/movie-grid';
import { MovieSearch } from '../components/movie-search';
import { useMovieList } from '../hooks/use-movies';
import {
  applyFilterChanges,
  CLEARED_FILTERS,
  hasActiveFilters,
  parseMovieFilters,
  SORT_OPTIONS,
  type MovieFilters as Filters,
  type MovieSort,
} from '../movie-filters';
import { movieListParams, MOVIES_PAGE_SIZE } from '../queries';
import type { ReleaseState } from '../types';

const TAB_ID = 'movies-list';

const TABS = [
  { value: 'now-showing', label: 'Đang chiếu' },
  { value: 'coming-soon', label: 'Sắp chiếu' },
] as const satisfies readonly { value: ReleaseState; label: string }[];

export default function MoviesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(
    () => parseMovieFilters(searchParams),
    [searchParams],
  );
  const demo = useDemoState();
  const reduced = useReducedMotion();
  const sortId = useId();
  const resultsRef = useRef<HTMLDivElement>(null);
  const previousPage = useRef(filters.page);

  const pageSize = demo.pageSize ?? MOVIES_PAGE_SIZE;
  const query = useMovieList(movieListParams(filters, pageSize), {
    demoState: demo.state,
  });

  const active = hasActiveFilters(filters);
  const linkState: MovieLinkState = { moviesSearch: searchParams.toString() };

  function update(changes: Partial<Filters>, replace = false) {
    setSearchParams((current) => applyFilterChanges(current, changes), {
      replace,
      // Commit the selected day before the next filter reads the URL.
      flushSync: !('q' in changes),
      preventScrollReset: true,
    });
  }

  function clearFilters() {
    update(CLEARED_FILTERS);
  }

  useEffect(() => {
    if (previousPage.current === filters.page) return;
    previousPage.current = filters.page;
    resultsRef.current?.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }, [filters.page, reduced]);

  const pageCount = query.data
    ? Math.max(Math.ceil(query.data.total / query.data.pageSize), 1)
    : 1;

  function renderResults() {
    if (query.isPending) return <MovieGridSkeleton count={pageSize} />;

    if (query.isError) {
      return (
        <EmptyState
          variant="error"
          title="Chưa tải được danh sách phim"
          description="Kết nối đang gián đoạn. Bạn thử lại sau ít phút nhé."
          action={
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Thử lại
            </Button>
          }
        />
      );
    }

    if (query.data.items.length === 0) {
      return active ? (
        <EmptyState
          title="Chưa tìm thấy phim phù hợp"
          description="Thử đổi từ khóa, chọn ngày khác hoặc bỏ bớt bộ lọc."
          action={
            <Button variant="secondary" onClick={clearFilters}>
              Xóa bộ lọc
            </Button>
          }
        />
      ) : (
        <EmptyState
          title={
            filters.releaseState === 'now-showing'
              ? 'Hiện chưa có phim đang chiếu'
              : 'Chưa có phim sắp chiếu'
          }
          description="Lịch phim mới sẽ được cập nhật sớm."
        />
      );
    }

    return (
      <>
        <MovieGrid
          movies={query.data.items}
          linkState={linkState}
          className={cn(
            'transition-opacity duration-150',
            query.isPlaceholderData && 'opacity-60',
          )}
        />
        <Pagination
          page={query.data.page}
          pageCount={pageCount}
          label="Phân trang danh sách phim"
          hrefFor={(page) =>
            `?${applyFilterChanges(searchParams, { page }).toString()}`
          }
          className="mt-10 flex justify-center md:mt-12"
        />
      </>
    );
  }

  return (
    <>
      <title>
        {filters.q
          ? `Tìm “${filters.q}” · Phim · SkyCinema`
          : 'Phim · SkyCinema'}
      </title>
      <SkyBand title="Phim" />
      <div className="page-container pt-6 pb-14 md:pt-8 md:pb-16">
        <MovieSearch
          value={filters.q}
          onSearch={(q) => update({ q }, true)}
          linkState={linkState}
          className="lg:max-w-[740px]"
        />
        <MovieFilters
          filters={filters}
          onChange={(changes) => update(changes)}
          onClear={clearFilters}
          canClear={active}
          className="mt-6 md:mt-7"
        />

        <div ref={resultsRef} className="mt-10 scroll-mt-24 md:mt-11">
          <Tabs
            items={TABS}
            value={filters.releaseState}
            onValueChange={(releaseState) => update({ releaseState })}
            label="Trạng thái phim"
            idBase={TAB_ID}
            variant="display"
            className="gap-5 sm:gap-10"
          />
          <div className="mt-5 flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3 md:mt-6">
            <p role="status" className="text-[15px] text-muted-foreground">
              {query.data && !query.isPlaceholderData
                ? `Tìm thấy ${query.data.total} phim`
                : ''}
            </p>
            <div className="flex items-center gap-3">
              <label
                htmlFor={sortId}
                className="text-sm font-semibold whitespace-nowrap text-foreground"
              >
                Sắp xếp
              </label>
              <Select
                id={sortId}
                value={filters.sort ?? ''}
                onChange={(event) =>
                  update({
                    sort: (event.target.value || null) as MovieSort | null,
                  })
                }
                wrapperClassName="w-52"
              >
                {SORT_OPTIONS[filters.releaseState].map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          {TABS.map((tab) => {
            const selected = tab.value === filters.releaseState;
            return (
              <div
                key={tab.value}
                {...tabPanelProps(TAB_ID, tab.value)}
                hidden={!selected}
                aria-busy={selected && query.isFetching}
                className="pt-5 focus-visible:outline-offset-4 md:pt-6"
              >
                {selected && renderResults()}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
