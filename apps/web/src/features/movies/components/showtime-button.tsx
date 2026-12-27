import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Badge } from '../../../components/ui/badge';
import { formatPrice, formatTime } from '../../../lib/format';
import { cn } from '../../../lib/utils';
import type { Showtime } from '../types';

const TICKET = 'showtime-ticket flex flex-col text-left leading-snug';

function TicketBody({
  showtime,
  status,
}: {
  showtime: Showtime;
  status?: ReactNode;
}) {
  return (
    <>
      <span className="flex h-[47px] items-center gap-1 px-4 whitespace-nowrap tabular-nums max-[359px]:px-2.5">
        <span className="text-[22px] font-semibold max-[359px]:text-lg">
          {formatTime(showtime.startsAt)}
        </span>
        {showtime.endsAt && (
          <span className="showtime-ticket-soft text-[13px] max-[359px]:text-xs">
            <span aria-hidden="true">– </span>
            <span className="sr-only">, dự kiến kết thúc </span>
            {formatTime(showtime.endsAt)}
          </span>
        )}
      </span>
      <span className="showtime-ticket-tear mx-3" />
      <span className="grid flex-1 content-start gap-0.5 px-4 pt-2 pb-2.5 text-[13px] max-[359px]:px-2.5">
        <span>
          {showtime.roomName} · {showtime.format}
        </span>
        <span className="showtime-ticket-soft">
          Từ {formatPrice(showtime.priceFrom)}
        </span>
        {status}
      </span>
    </>
  );
}

export function ShowtimeButton({ showtime }: { showtime: Showtime }) {
  if (showtime.soldOut || showtime.onlineBookingClosed) {
    return (
      <div aria-disabled="true" className={TICKET}>
        <TicketBody
          showtime={showtime}
          status={
            <strong className="mt-0.5 text-xs font-semibold">
              {showtime.onlineBookingClosed ? 'Ngừng bán online' : 'Hết chỗ'}
            </strong>
          }
        />
      </div>
    );
  }

  return (
    <Link to={`/showtimes/${showtime.id}/seats`} className={TICKET}>
      <TicketBody
        showtime={showtime}
        status={
          showtime.almostFull && (
            <Badge tone="draft" className="mt-0.5 w-fit">
              Sắp hết chỗ
            </Badge>
          )
        }
      />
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
        'grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 lg:grid-cols-4',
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
