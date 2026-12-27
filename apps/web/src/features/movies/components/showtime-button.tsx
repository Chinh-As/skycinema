import { Link } from 'react-router';
import { Badge } from '../../../components/ui/badge';
import { formatPrice, formatTime } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import type { Showtime } from '../types';

const BOX =
  'flex min-h-[80px] flex-col justify-center rounded-control border px-3.5 py-2.5 text-left leading-snug';

export function ShowtimeButton({ showtime }: { showtime: Showtime }) {
  const details = (
    <>
      <span className="whitespace-nowrap tabular-nums">
        <span className="text-[22px] font-semibold">
          {formatTime(showtime.startsAt)}
        </span>
        {showtime.endsAt && (
          <span className="text-[13px] text-muted-foreground">
            <span aria-hidden="true"> – </span>
            <span className="sr-only">, dự kiến kết thúc </span>
            {formatTime(showtime.endsAt)}
          </span>
        )}
      </span>
      <span className="text-[13px] text-muted-foreground">
        {showtime.roomName} · {showtime.format}
      </span>
      <span className="text-[13px] text-muted-foreground">
        Từ {formatPrice(showtime.priceFrom)}
      </span>
    </>
  );

  if (showtime.soldOut || showtime.onlineBookingClosed) {
    return (
      <div
        aria-disabled="true"
        className={cn(BOX, 'border-locked bg-muted text-locked-foreground')}
      >
        {details}
        <span className="mt-1 w-fit rounded-md bg-locked px-2 py-0.5 text-xs font-semibold">
          {showtime.onlineBookingClosed ? 'Ngừng bán online' : 'Hết chỗ'}
        </span>
      </div>
    );
  }

  return (
    <Link
      to={`/showtimes/${showtime.id}/seats`}
      className={cn(
        BOX,
        'border-field bg-card text-foreground transition-colors duration-150 hover:border-primary hover:bg-accent',
      )}
    >
      {details}
      {showtime.almostFull && (
        <Badge tone="draft" className="mt-1 w-fit">
          Sắp hết chỗ
        </Badge>
      )}
      <span className="sr-only">, chọn ghế</span>
    </Link>
  );
}

export function EndTimeNote({ className }: { className?: string }) {
  return (
    <p className={cn('text-sm text-muted-foreground', className)}>
      Giờ kết thúc là dự kiến, tính theo thời lượng phim.
    </p>
  );
}

export function ShowtimeList({
  showtimes,
  className,
}: {
  showtimes: Showtime[];
  className?: string;
}) {
  return (
    <ul
      className={cn(
        'grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,9.5rem))]',
        className,
      )}
    >
      {showtimes.map((showtime) => (
        <li key={showtime.id} className="grid">
          <ShowtimeButton showtime={showtime} />
        </li>
      ))}
    </ul>
  );
}
