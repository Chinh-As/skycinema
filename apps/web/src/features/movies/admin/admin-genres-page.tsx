import { CircleAlert, Plus, Search } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { AdminPageHeader } from '../../../components/admin/admin-page-header';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { EmptyState } from '../../../components/ui/empty-state';
import { Field } from '../../../components/ui/field';
import { Input } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import { Skeleton } from '../../../components/ui/skeleton';
import { Table } from '../../../components/ui/table';
import { useToast } from '../../../components/ui/toast-context';
import { normalizeSearchText } from '../../../lib/text';
import {
  AdminApiError,
  adminErrorDescription,
  type AdminGenre,
} from './admin-movies-api';
import { genreNameSchema } from './movie-schema';
import { useAdminGenres, useGenreMutations } from './use-admin-movies';

type Confirm =
  | { kind: 'delete'; genre: AdminGenre }
  | { kind: 'blocked'; genre: AdminGenre; movieCount: number };

type MovieUsage = 'all' | 'used' | 'empty';

const USAGE_LABELS: Record<MovieUsage, string> = {
  all: 'Tất cả',
  used: 'Đã có phim',
  empty: 'Chưa có phim',
};

const moviesPath = (genre: AdminGenre) => `/admin/movies?genre=${genre.id}`;

function validateName(name: string) {
  const parsed = genreNameSchema.safeParse(name);
  return parsed.success
    ? { name: parsed.data, error: null }
    : {
        name: '',
        error: parsed.error.issues[0]?.message ?? 'Tên không hợp lệ',
      };
}

function errorMessage(error: Error) {
  return error instanceof AdminApiError && error.code === 'GENRE_EXISTS'
    ? 'Tên thể loại này đã có'
    : error.message;
}

function InlineEditRow({
  genre,
  onDone,
}: {
  genre: AdminGenre;
  onDone: () => void;
}) {
  const { rename } = useGenreMutations();
  const { toast } = useToast();
  const [value, setValue] = useState(genre.name);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const errorId = useId();

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = validateName(value);
    if (result.error) {
      setError(result.error);
      return;
    }
    rename.mutate(
      { id: genre.id, name: result.name },
      {
        onSuccess: () => {
          toast({
            variant: 'success',
            title: `Đã đổi tên thành ${result.name}`,
            description: 'Các phim thuộc thể loại này cũng hiện tên mới.',
          });
          onDone();
        },
        onError: (mutationError) => setError(errorMessage(mutationError)),
      },
    );
  };

  return (
    <tr>
      <td colSpan={3}>
        {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <form
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onDone();
          }}
          className="flex flex-wrap items-start gap-3"
        >
          <div className="grid min-w-56 flex-1 gap-1.5">
            <label htmlFor={inputId} className="sr-only">
              Tên thể loại
            </label>
            <Input
              id={inputId}
              value={value}
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              maxLength={50}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
            />
            {error && (
              <p
                id={errorId}
                className="flex items-center gap-1.5 text-sm font-medium text-destructive"
              >
                <CircleAlert aria-hidden="true" className="size-4" />
                {error}
              </p>
            )}
          </div>
          <Button type="submit" loading={rename.isPending}>
            Lưu
          </Button>
          <Button variant="secondary" onClick={onDone}>
            Hủy
          </Button>
        </form>
      </td>
    </tr>
  );
}

function CreateGenreDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { create } = useGenreMutations();
  const { toast } = useToast();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const formId = useId();

  const close = () => {
    setValue('');
    setError(null);
    onClose();
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = validateName(value);
    if (result.error) {
      setError(result.error);
      return;
    }
    create.mutate(result.name, {
      onSuccess: () => {
        toast({
          variant: 'success',
          title: `Đã thêm thể loại ${result.name}`,
          description: 'Bạn có thể chọn thể loại này khi thêm hoặc sửa phim.',
        });
        close();
      },
      onError: (mutationError) => setError(errorMessage(mutationError)),
    });
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Thêm thể loại"
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Hủy
          </Button>
          <Button type="submit" form={formId} loading={create.isPending}>
            Thêm thể loại
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit}>
        <Field label="Tên thể loại" required error={error}>
          {(control) => (
            <Input
              {...control}
              value={value}
              maxLength={50}
              onChange={(event) => {
                setValue(event.target.value);
                setError(null);
              }}
            />
          )}
        </Field>
      </form>
    </Dialog>
  );
}

export default function AdminGenresPage() {
  const query = useAdminGenres();
  const { remove } = useGenreMutations();
  const { toast } = useToast();
  const [term, setTerm] = useState('');
  const [usage, setUsage] = useState<MovieUsage>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [confirm, setConfirm] = useState<Confirm | null>(null);

  const keyword = normalizeSearchText(term);
  const genres = (query.data ?? []).filter(
    (genre) =>
      normalizeSearchText(genre.name).includes(keyword) &&
      (usage === 'all' || genre.movieCount > 0 === (usage === 'used')),
  );

  const requestDelete = (genre: AdminGenre) =>
    setConfirm(
      genre.movieCount > 0
        ? { kind: 'blocked', genre, movieCount: genre.movieCount }
        : { kind: 'delete', genre },
    );

  const confirmDelete = (genre: AdminGenre) =>
    remove.mutate(genre.id, {
      onSuccess: () => {
        setConfirm(null);
        toast({
          variant: 'success',
          title: `Đã xóa thể loại ${genre.name}`,
        });
      },
      onError: (error) => {
        if (error instanceof AdminApiError && error.code === 'GENRE_IN_USE') {
          setConfirm({
            kind: 'blocked',
            genre,
            movieCount: Number(error.details?.movieCount ?? 0),
          });
          return;
        }
        toast({
          variant: 'error',
          title: 'Chưa xóa được thể loại',
          description: error.message,
        });
      },
    });

  let body;
  if (query.isPending) {
    body = (
      <div
        role="status"
        aria-label="Đang tải thể loại"
        className="grid gap-3 p-4"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-5" />
        ))}
      </div>
    );
  } else if (query.isError) {
    body = (
      <EmptyState
        variant="error"
        title="Chưa tải được thể loại"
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
  } else if (genres.length === 0) {
    body = (
      <EmptyState
        title="Không có thể loại phù hợp"
        description="Thử từ khóa khác, đổi bộ lọc hoặc thêm thể loại mới."
      />
    );
  } else {
    body = (
      <>
        <Table wrapperClassName="rounded-none border-0">
          <thead>
            <tr>
              <th scope="col">Thể loại</th>
              <th scope="col">Số phim</th>
              <th scope="col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {genres.map((genre) =>
              editingId === genre.id ? (
                <InlineEditRow
                  key={genre.id}
                  genre={genre}
                  onDone={() => setEditingId(null)}
                />
              ) : (
                <tr key={genre.id}>
                  <td className="font-semibold">{genre.name}</td>
                  <td>
                    {genre.movieCount > 0 ? (
                      <Link
                        to={moviesPath(genre)}
                        className="inline-flex min-h-8 items-center font-semibold text-accent-foreground underline-offset-4 hover:underline"
                      >
                        {genre.movieCount} phim
                        <span className="sr-only"> {genre.name}</span>
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">
                        Chưa có phim
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(genre.id)}
                        className="inline-flex min-h-8 items-center text-sm font-semibold text-accent-foreground underline-offset-4 hover:underline"
                      >
                        Sửa<span className="sr-only"> {genre.name}</span>
                      </button>
                      <span
                        aria-hidden="true"
                        className="text-muted-foreground"
                      >
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => requestDelete(genre)}
                        className="inline-flex min-h-8 items-center text-sm font-semibold text-accent-foreground underline-offset-4 hover:underline"
                      >
                        Xóa<span className="sr-only"> {genre.name}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ),
            )}
          </tbody>
        </Table>
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          {genres.length} / {query.data.length} thể loại
        </p>
      </>
    );
  }

  return (
    <>
      <title>Thể loại · SkyCinema</title>
      <div className="grid gap-6">
        <AdminPageHeader
          title="Thể loại"
          actions={
            <Button size="lg" onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" />
              Thêm thể loại
            </Button>
          }
        />
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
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
                  maxLength={50}
                  onChange={(event) => setTerm(event.target.value)}
                  placeholder="Tìm theo tên thể loại"
                  className="pl-10"
                />
              </div>
            )}
          </Field>
          <Field label="Số phim">
            {(control) => (
              <Select
                {...control}
                value={usage}
                onChange={(event) => setUsage(event.target.value as MovieUsage)}
              >
                {Object.entries(USAGE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <section
          aria-label="Danh sách thể loại"
          className="overflow-hidden rounded-panel border border-border bg-card"
        >
          {body}
        </section>
      </div>

      <CreateGenreDialog open={creating} onClose={() => setCreating(false)} />
      <Dialog
        open={confirm?.kind === 'delete'}
        onClose={() => setConfirm(null)}
        title="Xóa thể loại?"
        description={
          confirm &&
          `Xóa ${confirm.genre.name}. Thao tác này không hoàn tác được.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() => confirm && confirmDelete(confirm.genre)}
            >
              Xóa thể loại
            </Button>
          </>
        }
      />
      <Dialog
        open={confirm?.kind === 'blocked'}
        onClose={() => setConfirm(null)}
        title="Không xóa được thể loại"
        description={
          confirm?.kind === 'blocked' &&
          `${confirm.genre.name} đang có ${confirm.movieCount} phim. Bỏ thể loại này khỏi các phim đó trước rồi xóa.`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Đóng
            </Button>
            {confirm && (
              <Button asChild>
                <Link to={moviesPath(confirm.genre)}>Xem các phim này</Link>
              </Button>
            )}
          </>
        }
      />
    </>
  );
}
