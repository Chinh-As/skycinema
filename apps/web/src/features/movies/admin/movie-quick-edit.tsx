import {
  AGE_RATINGS,
  type AgeRating,
} from '../../../components/ui/age-rating-badge';
import { Select } from '../../../components/ui/select';
import { useToast } from '../../../components/ui/toast-context';
import type { AdminMovie } from './admin-movies-api';
import { FEATURED_RANK_MAX } from './movie-schema';
import { useQuickEditMovie } from './use-admin-movies';

const FEATURED_RANKS = Array.from(
  { length: FEATURED_RANK_MAX },
  (_, index) => index + 1,
);

function useQuickEdit(movie: AdminMovie) {
  const { toast } = useToast();
  const edit = useQuickEditMovie(movie.id);
  const save = (changes: Parameters<typeof edit.mutate>[0], done: string) =>
    edit.mutate(changes, {
      onSuccess: () =>
        toast({ variant: 'success', title: done, description: movie.title }),
      onError: (error) =>
        toast({
          variant: 'error',
          title: `Chưa lưu được ${movie.title}`,
          description: error.message,
        }),
    });
  return {
    save,
    saving: edit.isPending,
    shown: { ...movie, ...(edit.isPending ? edit.variables : {}) },
  };
}

export function AgeRatingSelect({ movie }: { movie: AdminMovie }) {
  const { save, saving, shown } = useQuickEdit(movie);
  return (
    <Select
      aria-label={`Nhãn tuổi của ${movie.title}`}
      aria-busy={saving || undefined}
      value={shown.ageRating}
      onChange={(event) => {
        const ageRating = event.target.value as AgeRating;
        save({ ageRating }, `Đã đổi nhãn tuổi thành ${ageRating}`);
      }}
      wrapperClassName="w-24"
    >
      {AGE_RATINGS.map((rating) => (
        <option key={rating} value={rating}>
          {rating}
        </option>
      ))}
    </Select>
  );
}

export function FeaturedRankSelect({ movie }: { movie: AdminMovie }) {
  const { save, saving, shown } = useQuickEdit(movie);
  return (
    <Select
      aria-label={`Thứ tự nổi bật của ${movie.title}`}
      aria-busy={saving || undefined}
      value={shown.featuredRank ?? ''}
      onChange={(event) => {
        const featuredRank = Number(event.target.value) || null;
        save(
          { featuredRank },
          featuredRank
            ? `Đã xếp phim nổi bật thứ ${featuredRank}`
            : 'Đã bỏ khỏi phim nổi bật',
        );
      }}
      wrapperClassName="w-28"
    >
      <option value="">Không</option>
      {FEATURED_RANKS.map((rank) => (
        <option key={rank} value={rank}>
          {rank}
        </option>
      ))}
    </Select>
  );
}
