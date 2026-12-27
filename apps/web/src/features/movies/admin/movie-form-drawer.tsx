import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useBlocker } from 'react-router';
import { AGE_RATINGS } from '../../../components/ui/age-rating-badge';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { Drawer } from '../../../components/ui/drawer';
import { Field, type FieldControlProps } from '../../../components/ui/field';
import { Input, Textarea } from '../../../components/ui/input';
import { Select } from '../../../components/ui/select';
import { useToast } from '../../../components/ui/toast-context';
import { useDebouncedValue } from '../../../hooks/use-debounced-value';
import { formatDate, fromDateKey } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import { PosterArt } from '../components/poster';
import type { Genre } from '../types';
import { AdminApiError, type AdminMovie } from './admin-movies-api';
import { AdminNotice } from './admin-notice';
import { hiddenShowtimesNotice } from './movie-impact';
import {
  FEATURED_RANK_MAX,
  MOVIE_STATUSES,
  MOVIE_STATUS_LABELS,
  movieFormSchema,
  type MovieFormValues,
  type MovieInput,
} from './movie-schema';
import {
  SAVE_MOVIE_KEY,
  useSameTitleMovie,
  useSaveMovie,
} from './use-admin-movies';

const EMPTY_VALUES: MovieFormValues = {
  title: '',
  originalTitle: '',
  description: '',
  durationMinutes: '',
  releaseDate: '',
  ageRating: 'P',
  status: 'draft',
  genreIds: [],
  director: '',
  cast: '',
  posterUrl: '',
  backdropUrl: '',
  trailerUrl: '',
  featuredRank: '',
};

function toFormValues(movie: AdminMovie | null): MovieFormValues {
  if (!movie) return EMPTY_VALUES;
  return {
    title: movie.title,
    originalTitle: movie.originalTitle ?? '',
    description: movie.description,
    durationMinutes: String(movie.durationMinutes),
    releaseDate: movie.releaseDate,
    ageRating: movie.ageRating,
    status: movie.status,
    genreIds: [...movie.genreIds],
    director: movie.director ?? '',
    cast: movie.cast ?? '',
    posterUrl: movie.posterUrl ?? '',
    backdropUrl: movie.backdropUrl ?? '',
    trailerUrl: movie.trailerUrl ?? '',
    featuredRank: movie.featuredRank ? String(movie.featuredRank) : '',
  };
}

type GenrePickerProps = {
  control: FieldControlProps;
  genres: Genre[];
  value: string[];
  onChange: (value: string[]) => void;
  invalid: boolean;
};

function GenrePicker({
  control,
  genres,
  value,
  onChange,
  invalid,
}: GenrePickerProps) {
  const selected = genres.filter((genre) => value.includes(genre.id));
  const available = genres.filter((genre) => !value.includes(genre.id));

  return (
    <div
      className={cn(
        'flex min-h-11 flex-wrap items-center gap-2 rounded-control border bg-card px-2 py-1.5',
        invalid ? 'border-destructive' : 'border-field',
      )}
    >
      {selected.map((genre) => (
        <span
          key={genre.id}
          className="inline-flex items-center gap-1 rounded-md bg-accent py-0.5 pr-0.5 pl-2 text-sm font-semibold text-accent-foreground"
        >
          {genre.name}
          <button
            type="button"
            onClick={() => onChange(value.filter((id) => id !== genre.id))}
            aria-label={`Bỏ thể loại ${genre.name}`}
            className="inline-flex size-6 items-center justify-center rounded-sm hover:bg-card"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </span>
      ))}
      {available.length > 0 && (
        <select
          {...control}
          value=""
          onChange={(event) => {
            if (event.target.value) onChange([...value, event.target.value]);
          }}
          className="min-h-8 min-w-36 flex-1 cursor-pointer rounded-sm bg-transparent px-1 text-base text-muted-foreground"
        >
          <option value="">Chọn thêm</option>
          {available.map((genre) => (
            <option key={genre.id} value={genre.id}>
              {genre.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}

function ImagePreview({
  url,
  title,
  seed,
  variant,
}: {
  url: string;
  title: string;
  seed: string;
  variant: 'poster' | 'banner';
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const trimmed = url.trim();
  const showImage =
    /^(https?:\/\/|\/)\S+$/.test(trimmed) && failedUrl !== trimmed;

  return (
    <div
      className={cn(
        'overflow-hidden rounded-[4px] border border-border bg-muted',
        variant === 'poster' ? 'aspect-[2/3] w-16' : 'aspect-video w-44',
      )}
    >
      {showImage ? (
        <img
          src={trimmed}
          alt=""
          onError={() => setFailedUrl(trimmed)}
          className="size-full object-cover"
        />
      ) : (
        <PosterArt
          seed={seed}
          title={title || 'Phim mới'}
          variant={variant}
          className="[&_span]:hidden"
        />
      )}
    </div>
  );
}

type MovieFormProps = {
  formId: string;
  movie: AdminMovie | null;
  genres: Genre[];
  onDirtyChange: (dirty: boolean) => void;
  onSaved: () => void;
};

function MovieForm({
  formId,
  movie,
  genres,
  onDirtyChange,
  onSaved,
}: MovieFormProps) {
  const { toast } = useToast();
  const saveMovie = useSaveMovie();
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<MovieFormValues, unknown, MovieInput>({
    resolver: zodResolver(movieFormSchema),
    defaultValues: toFormValues(movie),
  });
  useEffect(() => onDirtyChange(isDirty), [isDirty, onDirtyChange]);
  const [title, posterUrl, backdropUrl, status] = useWatch({
    control,
    name: ['title', 'posterUrl', 'backdropUrl', 'status'],
  });
  const seed = movie?.id ?? 'new-movie';
  const sameTitle = useSameTitleMovie(
    useDebouncedValue(title, 400),
    movie?.id ?? null,
  );
  const hiddenNotice =
    movie?.status === 'active' && status !== 'active'
      ? hiddenShowtimesNotice(movie)
      : null;

  const submit = handleSubmit((input) =>
    saveMovie.mutate(
      { id: movie?.id ?? null, input },
      {
        onSuccess: () => {
          toast({
            variant: 'success',
            title: movie ? 'Đã lưu thay đổi' : 'Đã thêm phim',
            description: input.title,
          });
          onSaved();
        },
        onError: (error) => {
          if (
            error instanceof AdminApiError &&
            error.code === 'RELEASE_AFTER_SHOWTIME'
          ) {
            setError(
              'releaseDate',
              { message: error.message },
              { shouldFocus: true },
            );
          }
          toast({
            variant: 'error',
            title: 'Chưa lưu được phim',
            description: error.message,
          });
        },
      },
    ),
  );

  const text = (
    name: Exclude<keyof MovieFormValues, 'genreIds'>,
    label: string,
    options: {
      required?: boolean;
      hint?: ReactNode;
      placeholder?: string;
      className?: string;
      type?: string;
      min?: number;
      max?: number;
    } = {},
  ) => (
    <Field
      label={label}
      required={options.required}
      hint={options.hint}
      error={errors[name]?.message}
      className={options.className}
    >
      {(controlProps) => (
        <Input
          {...controlProps}
          {...register(name)}
          type={options.type}
          min={options.min}
          max={options.max}
          placeholder={options.placeholder}
        />
      )}
    </Field>
  );

  return (
    <form
      id={formId}
      noValidate
      onSubmit={(event) => void submit(event)}
      aria-busy={saveMovie.isPending || undefined}
      className="grid gap-x-4 gap-y-4 md:grid-cols-2"
    >
      {text('title', 'Tên phim', {
        required: true,
        hint: sameTitle && (
          <AdminNotice>
            Đã có phim {sameTitle.title}, khởi chiếu{' '}
            {formatDate(fromDateKey(sameTitle.releaseDate))} (
            {MOVIE_STATUS_LABELS[sameTitle.status]}). Chỉ lưu nếu đây là phim
            hoặc phiên bản khác.
          </AdminNotice>
        ),
      })}
      {text('originalTitle', 'Tên gốc', { placeholder: 'Đang cập nhật' })}
      <Field
        label="Mô tả"
        required
        error={errors.description?.message}
        className="md:col-span-2"
      >
        {(controlProps) => (
          <Textarea {...controlProps} {...register('description')} rows={3} />
        )}
      </Field>
      {text('durationMinutes', 'Thời lượng (phút)', {
        required: true,
        type: 'number',
      })}
      {text('releaseDate', 'Ngày khởi chiếu', { required: true, type: 'date' })}
      <Field label="Nhãn tuổi" required error={errors.ageRating?.message}>
        {(controlProps) => (
          <Select {...controlProps} {...register('ageRating')}>
            {AGE_RATINGS.map((rating) => (
              <option key={rating} value={rating}>
                {rating}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field
        label="Trạng thái"
        required
        error={errors.status?.message}
        hint={hiddenNotice && <AdminNotice>{hiddenNotice}</AdminNotice>}
      >
        {(controlProps) => (
          <Select {...controlProps} {...register('status')}>
            {MOVIE_STATUSES.map((status) => (
              <option key={status} value={status}>
                {MOVIE_STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field
        label="Thể loại (chọn nhiều)"
        required
        error={errors.genreIds?.message}
        className="md:col-span-2"
      >
        {(controlProps) => (
          <Controller
            control={control}
            name="genreIds"
            render={({ field }) => (
              <GenrePicker
                control={controlProps}
                genres={genres}
                value={field.value}
                onChange={field.onChange}
                invalid={Boolean(errors.genreIds)}
              />
            )}
          />
        )}
      </Field>
      {text('director', 'Đạo diễn', { placeholder: 'Đang cập nhật' })}
      {text('cast', 'Diễn viên', { placeholder: 'Đang cập nhật' })}
      <div className="grid content-start gap-3">
        {text('posterUrl', 'URL poster dọc', {
          placeholder: '/images/poster.webp',
        })}
        <ImagePreview
          url={posterUrl}
          title={title}
          seed={seed}
          variant="poster"
        />
      </div>
      <div className="grid content-start gap-3">
        {text('backdropUrl', 'URL ảnh ngang', {
          placeholder: '/images/banner.webp',
        })}
        <ImagePreview
          url={backdropUrl}
          title={title}
          seed={seed}
          variant="banner"
        />
      </div>
      {text('trailerUrl', 'URL trailer', {
        placeholder: 'https://www.youtube.com/watch?v=…',
      })}
      {text('featuredRank', 'Thứ tự nổi bật', {
        type: 'number',
        min: 1,
        max: FEATURED_RANK_MAX,
        placeholder: 'Không nổi bật',
      })}
    </form>
  );
}

function useUnsavedGuard(active: boolean, onDiscard: () => void) {
  const [asking, setAsking] = useState(false);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      active && currentLocation.pathname !== nextLocation.pathname,
  );

  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [active]);

  return {
    asking: asking || blocker.state === 'blocked',
    requestClose: () => (active ? setAsking(true) : onDiscard()),
    keepEditing: () => {
      setAsking(false);
      blocker.reset?.();
    },
    discard: () => {
      setAsking(false);
      onDiscard();
      blocker.proceed?.();
    },
  };
}

type MovieFormDrawerProps = {
  open: boolean;
  formKey: number;
  movie: AdminMovie | null;
  genres: Genre[];
  onClose: () => void;
  onDelete: (movie: AdminMovie) => void;
};

export function MovieFormDrawer({
  open,
  formKey,
  movie,
  genres,
  onClose,
  onDelete,
}: MovieFormDrawerProps) {
  const formId = useId();
  const saving = useIsMutating({ mutationKey: SAVE_MOVIE_KEY }) > 0;
  const [dirty, setDirty] = useState(false);
  const guard = useUnsavedGuard(open && dirty, onClose);

  return (
    <>
      <Drawer
        open={open}
        onClose={guard.requestClose}
        title={movie ? 'Sửa phim' : 'Thêm phim'}
        className="w-[min(100vw,720px)]"
        footer={
          <>
            {movie && (
              <Button
                variant="danger"
                onClick={() => onDelete(movie)}
                className="mr-auto"
              >
                Xóa
              </Button>
            )}
            <Button variant="secondary" onClick={guard.requestClose}>
              Hủy
            </Button>
            <Button type="submit" form={formId} loading={saving}>
              {movie ? 'Lưu thay đổi' : 'Thêm phim'}
            </Button>
          </>
        }
      >
        <MovieForm
          key={formKey}
          formId={formId}
          movie={movie}
          genres={genres}
          onDirtyChange={setDirty}
          onSaved={onClose}
        />
      </Drawer>
      <Dialog
        open={guard.asking}
        onClose={guard.keepEditing}
        title="Bỏ thay đổi chưa lưu?"
        description="Nội dung bạn vừa nhập sẽ mất."
        footer={
          <>
            <Button variant="secondary" onClick={guard.keepEditing}>
              Tiếp tục sửa
            </Button>
            <Button variant="danger" onClick={guard.discard}>
              Bỏ thay đổi
            </Button>
          </>
        }
      />
    </>
  );
}
