import { cn } from '../../lib/utils';

export const AGE_RATINGS = ['P', 'K', 'T13', 'T16', 'T18'] as const;
export type AgeRating = (typeof AGE_RATINGS)[number];

const DESCRIPTIONS: Record<AgeRating, string> = {
  P: 'Phim được phổ biến đến người xem ở mọi độ tuổi',
  K: 'Phim dành cho người xem dưới 13 tuổi, cần có cha mẹ hoặc người giám hộ đi cùng',
  T13: 'Phim dành cho người xem từ đủ 13 tuổi trở lên',
  T16: 'Phim dành cho người xem từ đủ 16 tuổi trở lên',
  T18: 'Phim dành cho người xem từ đủ 18 tuổi trở lên',
};

export function AgeRatingBadge({
  rating,
  className,
}: {
  rating: AgeRating;
  className?: string;
}) {
  return (
    <span
      title={DESCRIPTIONS[rating]}
      className={cn(
        'inline-flex min-w-8 items-center justify-center rounded-md bg-accent px-1.5 py-0.5 text-xs leading-5 font-semibold text-accent-foreground',
        rating === 'T18' && 'ring-1 ring-accent-foreground/40 ring-inset',
        className,
      )}
    >
      <span aria-hidden="true">{rating}</span>
      <span className="sr-only">
        Phân loại {rating}: {DESCRIPTIONS[rating]}
      </span>
    </span>
  );
}
