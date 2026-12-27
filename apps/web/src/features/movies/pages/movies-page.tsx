import { useEffect, useId, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '../../../components/ui/button';
import { EmptyState } from '../../../components/ui/empty-state';
import { Pagination } from '../../../components/ui/pagination';
import { Select } from '../../../components/ui/select';
import { tabPanelProps } from '../../../components/ui/tabs';
import { useDemoState } from '../../../hooks/use-demo-state';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
import { cn } from '../../../lib/utils';
import { BackToTop } from '../components/back-to-top';
import { GenreChips } from '../components/genre-chips';
import type { MovieLinkState } from '../components/movie-card';
import {
  ActiveConditions,
  MovieFilterButton,
} from '../components/movie-filters';
import {
  MovieListing,
  MovieListingSkeleton,
} from '../components/movie-listing-card';
import { MovieSearch } from '../components/movie-search';
import { PlaneHeading } from '../components/plane-heading';
import { ReleaseTabs } from '../components/release-tabs';
import { useMovieList } from '../hooks/use-movies';
import {
  activeShowtimeConditions,
  applyFilterChanges,
  CLEARED_SHOWTIME_FILTERS,
  parseMovieFilters,
  RELEASE_TABS,
  SORT_OPTIONS,
  type MovieFilters,
  type MovieSort,
} from '../movie-filters';
import {
  movieCountParams,
  movieListParams,
  MOVIES_PAGE_SIZE,
} from '../queries';
import { applyShowtimeChanges } from '../showtime-filters';
import type { ReleaseState } from '../types';

const TAB_ID = 'movies-list';

function bookingSearch(filters: MovieFilters) {
  if (filters.releaseState !== 'now-showing') return '';
  const { cinemaId, date, format } = filters;
  const search = applyShowtimeChanges(new URLSearchParams(), {
    cinemaId,
    date,
    format,
  }).toString();
  return search && `?${search}`;
}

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

  const { releaseState } = filters;
  const pageSize = demo.pageSize ?? MOVIES_PAGE_SIZE;
  const query = useMovieList(movieListParams(filters, pageSize), {
    demoState: demo.state,
  });
  const total =
    query.data && !query.isPlaceholderData ? query.data.total : undefined;
  const nowShowingCount = useMovieList(
    movieCountParams(filters, 'now-showing'),
    { enabled: releaseState !== 'now-showing' },
  );
  const comingSoonCount = useMovieList(
    movieCountParams(filters, 'coming-soon'),
    { enabled: releaseState !== 'coming-soon' },
  );
  const counts: Record<ReleaseState, number | undefined> = {
    'now-showing': nowShowingCount.data?.total,
    'coming-soon': comingSoonCount.data?.total,
  };
  counts[releaseState] = total ?? counts[releaseState];

  const conditionCount = activeShowtimeConditions(filters).length;
  const linkState: MovieLinkState = { moviesSearch: searchParams.toString() };

  function update(changes: Partial<MovieFilters>, replace = false) {
    setSearchParams((current) => applyFilterChanges(current, changes), {
      replace,
      // Commit the selected day before the next filter reads the URL.
      flushSync: !('q' in changes),
      preventScrollReset: true,
    });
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

  function renderEmpty() {
    const hasFilters = filters.genreIds.length > 0 || conditionCount > 0;
    if (!filters.q && !hasFilters) {
      return (
        <EmptyState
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
      <EmptyState
        title="Chưa tìm thấy bộ phim phù hợp"
        description="Thử đổi từ khóa, chọn ngày khác hoặc bỏ bớt bộ lọc để tiếp tục khám phá nhé."
        action={
          <>
            {hasFilters && (
              <Button
                variant="secondary"
                onClick={() =>
                  update({ ...CLEARED_SHOWTIME_FILTERS, genreIds: [] })
                }
              >
                Xóa bộ lọc
              </Button>
            )}
            {filters.q && (
              <Button variant="secondary" onClick={() => update({ q: '' })}>
                Xóa từ khóa
              </Button>
            )}
          </>
        }
      />
    );
  }

  function renderResults() {
    if (query.isPending) return <MovieListingSkeleton count={pageSize} />;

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

    if (query.data.items.length === 0) return renderEmpty();

    return (
      <>
        <MovieListing
          movies={query.data.items}
          selectedGenreIds={filters.genreIds}
          bookingSearch={bookingSearch(filters)}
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
      <div className="page-container pt-5 pb-14 md:pt-7 md:pb-16">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
          <PlaneHeading level={1}>Khám phá phim</PlaneHeading>
          <div className="flex items-start gap-2.5 lg:w-[31rem]">
            <MovieSearch
              value={filters.q}
              onSearch={(q) => update({ q }, true)}
              linkState={linkState}
              className="min-w-0 flex-1"
            />
            <MovieFilterButton filters={filters} onChange={update} />
          </div>
        </div>

        <div ref={resultsRef} className="mt-4 md:mt-5">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <ReleaseTabs
              value={releaseState}
              onValueChange={(value) => update({ releaseState: value })}
              counts={counts}
              idBase={TAB_ID}
            />
            <div className="w-full sm:w-auto">
              <label htmlFor={sortId} className="sr-only">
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
                wrapperClassName="sm:w-60"
                className="rounded-full pl-4 text-[15px]"
              >
                {SORT_OPTIONS[releaseState].map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="mt-4 grid gap-3">
            <GenreChips
              value={filters.genreIds}
              onChange={(genreIds) => update({ genreIds })}
            />
            <ActiveConditions filters={filters} onChange={update} />
          </div>

          <p role="status" className="sr-only">
            {total === undefined ? '' : `Tìm thấy ${total} phim`}
          </p>
          {RELEASE_TABS.map((tab) => {
            const selected = tab.value === releaseState;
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
      <BackToTop />
    </>
  );
}
