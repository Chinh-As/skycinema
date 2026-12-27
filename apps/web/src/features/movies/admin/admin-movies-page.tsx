import { Plus, Search } from 'lucide-react';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Badge } from '../../../components/ui/badge';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { EmptyState } from '../../../components/ui/empty-state';
import { Field } from '../../../components/ui/field';
import { Input } from '../../../components/ui/input';
import { Pagination } from '../../../components/ui/pagination';
import { Select } from '../../../components/ui/select';
import { Skeleton } from '../../../components/ui/skeleton';
import { Table } from '../../../components/ui/table';
import { useToast } from '../../../components/ui/toast-context';
import { useDebouncedValue } from '../../../hooks/use-debounced-value';
import { useDemoState } from '../../../hooks/use-demo-state';
import { formatDate, formatDuration, fromDateKey } from '../../../lib/format';
import { Poster } from '../components/poster';
import type { MovieStatus } from '../types';
import type { AdminMovieCondition, AdminMovieSort } from '@skycinema/contracts';
import {
  AdminApiError,
  adminErrorDescription,
  type AdminMovie,
} from './admin-movies-api';
import {
  ADMIN_PAGE_SIZE,
  applyAdminMovieChanges,
  parseAdminMovieFilters,
  type AdminMovieFilters,
} from './admin-movie-filters';
import { AdminNotice } from './admin-notice';
import { MovieFormDrawer } from './movie-form-drawer';
import { hiddenShowtimesNotice } from './movie-impact';
import { AgeRatingSelect, FeaturedRankSelect } from './movie-quick-edit';
import {
  ADMIN_MOVIE_CONDITIONS,
  ADMIN_MOVIE_SORTS,
  ADMIN_SORT_LABELS,
  MOVIE_CONDITION_LABELS,
  MOVIE_STATUSES,
  MOVIE_STATUS_LABELS,
} from './movie-schema';
import {
  useAdminGenres,
  useAdminMovie,
  useAdminMovies,
  useDeleteMovie,
  useSetMovieStatus,
} from './use-admin-movies';

const STATUS_TONES = {
  active: 'active',
  draft: 'draft',
  inactive: 'inactive',
} as const satisfies Record<MovieStatus, string>;

type Confirm =
  | { kind: 'deactivate'; movie: AdminMovie }
  | { kind: 'delete'; movie: AdminMovie }
  | { kind: 'delete-blocked'; movie: AdminMovie; showtimeCount: number };

const actionClasses =
  'inline-flex min-h-8 items-center text-sm font-semibold text-accent-foreground underline-offset-4 hover:underline';

function MissingMedia({ movie }: { movie: AdminMovie }) {
  const missing = [
    !movie.posterUrl && 'Thiếu poster',
    !movie.trailerUrl && 'Thiếu trailer',
  ].filter(Boolean);
  return missing.map((label) => (
    <Badge key={String(label)} tone="danger">
      {label}
    </Badge>
  ));
}

function UpcomingShowtimes({ movie }: { movie: AdminMovie }) {
  const count = movie.upcomingShowtimeCount;
  if (count === undefined) return '—';
  return count > 0 ? (
    `${count} suất`
  ) : (
    <span className="text-muted-foreground">Chưa có suất</span>
  );
}

function MovieActions({
  movie,
  onEdit,
  onDeactivate,
  onReactivate,
}: {
  movie: AdminMovie;
  onEdit: () => void;
  onDeactivate: () => void;
  onReactivate: () => void;
}) {
  const hidden = <span className="sr-only"> {movie.title}</span>;
  const items: ReactNode[] = [
    <button key="edit" type="button" onClick={onEdit} className={actionClasses}>
      Sửa{hidden}
    </button>,
    movie.status === 'active' ? (
      <Link
        key="preview"
        to={`/movies/${movie.id}`}
        target="_blank"
        className={actionClasses}
      >
        Xem trước{hidden}
      </Link>
    ) : (
      <span
        key="preview"
        aria-disabled="true"
        title="Chỉ xem trước được phim đang hoạt động"
        className="inline-flex min-h-8 cursor-not-allowed items-center text-sm font-semibold text-muted-foreground"
      >
        Xem trước{hidden}
      </span>
    ),
    movie.status === 'inactive' ? (
      <button
        key="status"
        type="button"
        onClick={onReactivate}
        className={actionClasses}
      >
        Kích hoạt lại{hidden}
      </button>
    ) : (
      <button
        key="status"
        type="button"
        onClick={onDeactivate}
        className={actionClasses}
      >
        Ngừng hoạt động{hidden}
      </button>
    ),
  ];

  return (
    <div className="flex flex-wrap items-center gap-x-2">
      {items.map((item, index) => (
        <Fragment key={index}>
          {index > 0 && (
            <span aria-hidden="true" className="text-muted-foreground">
              ·
            </span>
          )}
          {item}
        </Fragment>
      ))}
    </div>
  );
}

function SearchBox({
  filters,
  onSearch,
}: {
  filters: AdminMovieFilters;
  onSearch: (q: string) => void;
}) {
  const [term, setTerm] = useState(filters.q);
  const debounced = useDebouncedValue(term.trim(), 300);
  const written = useRef(filters.q);
  const onSearchRef = useRef(onSearch);

  useEffect(() => {
    onSearchRef.current = onSearch;
  });

  useEffect(() => {
    if (debounced === written.current) return;
    written.current = debounced;
    onSearchRef.current(debounced);
  }, [debounced]);

  useEffect(() => {
    if (filters.q === written.current) return;
    written.current = filters.q;
    setTerm(filters.q);
  }, [filters.q]);

  return (
    <Field label="Tìm kiếm">
      {(control) => (
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            {...control}
            type="search"
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder="Tìm theo tên phim"
            maxLength={100}
            className="pl-10"
          />
        </div>
      )}
    </Field>
  );
}

export default function AdminMoviesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = parseAdminMovieFilters(searchParams);
  const { state: demoState } = useDemoState();
  const { toast } = useToast();
  const query = useAdminMovies(
    { ...filters, pageSize: ADMIN_PAGE_SIZE },
    demoState,
  );
  const genres = useAdminGenres();
  const setStatus = useSetMovieStatus();
  const deleteMovie = useDeleteMovie();

  const [drawer, setDrawer] = useState<{
    open: boolean;
    movie: AdminMovie | null;
    key: number;
  }>({ open: false, movie: null, key: 0 });
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const impact = useAdminMovie(
    confirm?.kind === 'deactivate' ? confirm.movie.id : null,
  );
  const impactNotice = impact.data && hiddenShowtimesNotice(impact.data);

  const update = (changes: Partial<AdminMovieFilters>, replace = false) =>
    setSearchParams((current) => applyAdminMovieChanges(current, changes), {
      replace,
    });
  const onSearch = (q: string) => update({ q }, true);

  const openDrawer = (movie: AdminMovie | null) =>
    setDrawer((current) => ({ open: true, movie, key: current.key + 1 }));
  const closeDrawer = () =>
    setDrawer((current) => ({ ...current, open: false }));

  const changeStatus = (movie: AdminMovie, status: MovieStatus) =>
    setStatus.mutate(
      { id: movie.id, status },
      {
        onSuccess: () => {
          setConfirm(null);
          toast({
            variant: 'success',
            title:
              status === 'inactive'
                ? `Đã ngừng hoạt động ${movie.title}`
                : `Đã kích hoạt lại ${movie.title}`,
            description:
              status === 'inactive'
                ? 'Phim đã ẩn khỏi trang khách.'
                : 'Phim đã hiện lại trên trang khách.',
          });
        },
        onError: (error) =>
          toast({
            variant: 'error',
            title: 'Chưa đổi được trạng thái',
            description: error.message,
          }),
      },
    );

  const confirmDelete = (movie: AdminMovie) =>
    deleteMovie.mutate(movie.id, {
      onSuccess: () => {
        setConfirm(null);
        closeDrawer();
        toast({
          variant: 'success',
          title: `Đã xóa ${movie.title}`,
        });
      },
      onError: (error) => {
        if (
          error instanceof AdminApiError &&
          error.code === 'MOVIE_HAS_SHOWTIMES'
        ) {
          setConfirm({
            kind: 'delete-blocked',
            movie,
            showtimeCount: Number(error.details?.showtimeCount ?? 0),
          });
          return;
        }
        toast({
          variant: 'error',
          title: 'Chưa xóa được phim',
          description: error.message,
        });
      },
    });

  const data = query.data;
  const hasFilters = Boolean(
    filters.q || filters.genreId || filters.status || filters.condition,
  );
  const pageCount = data
    ? Math.max(Math.ceil(data.total / data.pageSize), 1)
    : 1;
  const first =
    data && data.total > 0 ? (data.page - 1) * data.pageSize + 1 : 0;
  const last = first + (data?.items.length ?? 0) - 1;

  const hrefFor = (page: number) =>
    `?${applyAdminMovieChanges(searchParams, { page }).toString()}`;

  const actionsFor = (movie: AdminMovie) => (
    <MovieActions
      movie={movie}
      onEdit={() => openDrawer(movie)}
      onDeactivate={() => setConfirm({ kind: 'deactivate', movie })}
      onReactivate={() => changeStatus(movie, 'active')}
    />
  );

  let body: ReactNode;
  if (query.isPending) {
    body = (
      <div
        role="status"
        aria-label="Đang tải danh sách phim"
        className="grid gap-3 p-4"
      >
        {Array.from({ length: ADMIN_PAGE_SIZE }, (_, index) => (
          <div key={index} className="flex items-center gap-4">
            <Skeleton className="h-14 w-10" />
            <Skeleton className="h-4 flex-1" />
          </div>
        ))}
      </div>
    );
  } else if (query.isError) {
    body = (
      <EmptyState
        variant="error"
        title="Chưa tải được danh sách phim"
        description={adminErrorDescription(
          query.error,
          'Kết nối đang gián đoạn. Bạn thử lại sau ít phút nhé.',
        )}
        action={
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  } else if (!data || data.items.length === 0) {
    body = (
      <EmptyState
        title={hasFilters ? 'Không có phim phù hợp' : 'Chưa có phim nào'}
        description={
          hasFilters
            ? 'Thử đổi từ khóa hoặc bỏ bớt bộ lọc.'
            : 'Bấm Thêm phim để tạo phim đầu tiên.'
        }
        action={
          hasFilters ? (
            <Button
              variant="secondary"
              onClick={() =>
                setSearchParams(new URLSearchParams(), { replace: true })
              }
            >
              Xóa bộ lọc
            </Button>
          ) : undefined
        }
      />
    );
  } else {
    body = (
      <>
        <Table wrapperClassName="hidden rounded-none border-0 md:block">
          <thead>
            <tr>
              <th scope="col">Phim</th>
              <th scope="col">Thể loại</th>
              <th scope="col">Khởi chiếu</th>
              <th scope="col">Tuổi</th>
              <th scope="col">Nổi bật</th>
              <th scope="col">Sắp chiếu</th>
              <th scope="col">Trạng thái</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((movie) => (
              <tr key={movie.id}>
                <td>
                  <div className="flex min-w-48 items-center gap-3">
                    <Poster
                      movie={movie}
                      className="w-10 shrink-0 rounded-[4px] [&_span]:hidden"
                    />
                    <div className="grid justify-items-start gap-1">
                      <span className="font-semibold">{movie.title}</span>
                      <span className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                        {formatDuration(movie.durationMinutes)}
                        <MissingMedia movie={movie} />
                      </span>
                    </div>
                  </div>
                </td>
                <td>{movie.genres.map((genre) => genre.name).join(', ')}</td>
                <td>{formatDate(fromDateKey(movie.releaseDate))}</td>
                <td>
                  <AgeRatingSelect movie={movie} />
                </td>
                <td>
                  <FeaturedRankSelect movie={movie} />
                </td>
                <td className="whitespace-nowrap">
                  <UpcomingShowtimes movie={movie} />
                </td>
                <td>
                  <Badge tone={STATUS_TONES[movie.status]}>
                    {MOVIE_STATUS_LABELS[movie.status]}
                  </Badge>
                </td>
                <td className="min-w-44">{actionsFor(movie)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        <ul className="divide-y divide-border md:hidden">
          {data.items.map((movie) => (
            <li key={movie.id} className="grid gap-3 p-4">
              <div className="flex gap-4">
                <Poster
                  movie={movie}
                  className="w-14 shrink-0 rounded-[4px] [&_span]:hidden"
                />
                <div className="grid min-w-0 content-start gap-1 wrap-anywhere">
                  <h2 className="text-base font-semibold">{movie.title}</h2>
                  <p className="text-sm text-muted-foreground">
                    {movie.genres.map((genre) => genre.name).join(', ')} ·{' '}
                    {formatDuration(movie.durationMinutes)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Khởi chiếu {formatDate(fromDateKey(movie.releaseDate))} ·{' '}
                    <UpcomingShowtimes movie={movie} />
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge tone={STATUS_TONES[movie.status]}>
                      {MOVIE_STATUS_LABELS[movie.status]}
                    </Badge>
                    <MissingMedia movie={movie} />
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
                <div className="flex items-center gap-2">
                  <span aria-hidden="true">Tuổi</span>
                  <AgeRatingSelect movie={movie} />
                </div>
                <div className="flex items-center gap-2">
                  <span aria-hidden="true">Nổi bật</span>
                  <FeaturedRankSelect movie={movie} />
                </div>
              </div>
              {actionsFor(movie)}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3">
          <p className="text-sm text-muted-foreground">
            {first}–{last} / {data.total} phim
          </p>
          <Pagination
            page={data.page}
            pageCount={pageCount}
            hrefFor={hrefFor}
            label="Phân trang danh sách phim"
          />
        </div>
      </>
    );
  }

  const confirmMovie = confirm?.movie;

  return (
    <>
      <title>Quản trị phim · SkyCinema</title>
      <div className="grid gap-6">
        <AdminPageHeader
          title="Quản trị phim"
          actions={
            <Button size="lg" onClick={() => openDrawer(null)}>
              <Plus aria-hidden="true" />
              Thêm phim
            </Button>
          }
        />

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_repeat(4,11rem)]">
          <SearchBox filters={filters} onSearch={onSearch} />
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4 xl:contents">
            <Field label="Thể loại">
              {(control) => (
                <Select
                  {...control}
                  value={filters.genreId ?? ''}
                  onChange={(event) =>
                    update({ genreId: event.target.value || null })
                  }
                >
                  <option value="">Tất cả</option>
                  {genres.data?.map((genre) => (
                    <option key={genre.id} value={genre.id}>
                      {genre.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Trạng thái">
              {(control) => (
                <Select
                  {...control}
                  value={filters.status ?? ''}
                  onChange={(event) =>
                    update({
                      status: (event.target.value ||
                        null) as MovieStatus | null,
                    })
                  }
                >
                  <option value="">Tất cả</option>
                  {MOVIE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {MOVIE_STATUS_LABELS[status]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Tình trạng">
              {(control) => (
                <Select
                  {...control}
                  value={filters.condition ?? ''}
                  onChange={(event) =>
                    update({
                      condition: (event.target.value ||
                        null) as AdminMovieCondition | null,
                    })
                  }
                >
                  <option value="">Tất cả</option>
                  {ADMIN_MOVIE_CONDITIONS.map((condition) => (
                    <option key={condition} value={condition}>
                      {MOVIE_CONDITION_LABELS[condition]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Sắp xếp">
              {(control) => (
                <Select
                  {...control}
                  value={filters.sort}
                  onChange={(event) =>
                    update({ sort: event.target.value as AdminMovieSort })
                  }
                >
                  {ADMIN_MOVIE_SORTS.map((sort) => (
                    <option key={sort} value={sort}>
                      {ADMIN_SORT_LABELS[sort]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </div>

        <section
          aria-label="Danh sách phim"
          aria-busy={query.isFetching || undefined}
          className="overflow-hidden rounded-panel border border-border bg-card"
        >
          {body}
        </section>
      </div>

      <MovieFormDrawer
        open={drawer.open}
        formKey={drawer.key}
        movie={drawer.movie}
        genres={genres.data ?? []}
        onClose={closeDrawer}
        onDelete={(movie) => setConfirm({ kind: 'delete', movie })}
      />

      <Dialog
        open={confirm?.kind === 'deactivate'}
        onClose={() => setConfirm(null)}
        title="Ngừng hoạt động phim?"
        description={
          confirmMovie &&
          `${confirmMovie.title} sẽ ẩn khỏi trang khách. Suất chiếu và lịch sử đặt vé vẫn được giữ.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={setStatus.isPending}
              disabled={impact.isPending}
              onClick={() =>
                confirmMovie && changeStatus(confirmMovie, 'inactive')
              }
            >
              Ngừng hoạt động
            </Button>
          </>
        }
      >
        <div role="status">
          {impact.isPending ? (
            <p className="text-sm text-muted-foreground">
              Đang kiểm tra suất chiếu của phim…
            </p>
          ) : impact.isError ? (
            <AdminNotice>
              Chưa kiểm tra được phim còn suất đang mở bán hay không.
            </AdminNotice>
          ) : impactNotice ? (
            <AdminNotice>{impactNotice}</AdminNotice>
          ) : (
            <p className="text-sm text-muted-foreground">
              Phim không có suất sắp chiếu nào đang mở bán.
            </p>
          )}
        </div>
      </Dialog>
      <Dialog
        open={confirm?.kind === 'delete'}
        onClose={() => setConfirm(null)}
        title="Xóa phim?"
        description={
          confirmMovie &&
          `Xóa ${confirmMovie.title} khỏi danh sách. Thao tác này không hoàn tác được.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={deleteMovie.isPending}
              onClick={() => confirmMovie && confirmDelete(confirmMovie)}
            >
              Xóa phim
            </Button>
          </>
        }
      />
      <Dialog
        open={confirm?.kind === 'delete-blocked'}
        onClose={() => setConfirm(null)}
        title="Không xóa được phim"
        description={
          confirm?.kind === 'delete-blocked' &&
          `${confirm.movie.title} đã có ${confirm.showtimeCount} suất chiếu. Bạn có thể Ngừng hoạt động để ẩn phim khỏi trang khách mà vẫn giữ lịch sử.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Đóng
            </Button>
            {confirmMovie && confirmMovie.status !== 'inactive' && (
              <Button
                onClick={() => {
                  closeDrawer();
                  setConfirm({ kind: 'deactivate', movie: confirmMovie });
                }}
              >
                Ngừng hoạt động
              </Button>
            )}
          </>
        }
      />
    </>
  );
}
