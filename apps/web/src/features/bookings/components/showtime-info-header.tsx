import { ArrowLeftRight, Calendar, MapPin } from 'lucide-react';
import {
  AgeRatingBadge,
  type AgeRating,
} from '@/components/ui/age-rating-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatTime } from '@/lib/format';
import type { ShowtimeSeatMapData } from '../seat-map-logic';

export interface ShowtimeInfoHeaderProps {
  data: ShowtimeSeatMapData;
  ageRating: AgeRating;
  onOpenSwitchShowtime: () => void;
}

export function ShowtimeInfoHeader({
  data,
  ageRating,
  onOpenSwitchShowtime,
}: ShowtimeInfoHeaderProps) {
  return (
    <section
      aria-label="Thông tin suất chiếu"
      className="grid gap-4 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
    >
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <AgeRatingBadge rating={ageRating} />
            <Badge tone="neutral">{data.formatLabel}</Badge>
            <Badge tone="highlight">
              {data.layoutSource === 'cinemas_api'
                ? 'Nguồn sơ đồ Rạp'
                : 'Sơ đồ đồng bộ nội bộ'}
            </Badge>
          </div>

          <h2 className="font-display text-[26px] leading-tight text-foreground md:text-[30px]">
            {data.movieTitle}
          </h2>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4 text-highlight" aria-hidden="true" />
              <span>
                {data.cinemaName} · {data.roomName}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
              <Calendar className="size-4 text-highlight" aria-hidden="true" />
              <span>
                {formatDate(data.startsAtIso)} · {formatTime(data.startsAtIso)}
              </span>
            </span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={onOpenSwitchShowtime}
          className="shrink-0 self-start md:self-center"
        >
          <ArrowLeftRight className="size-4" aria-hidden="true" />
          <span>Đổi suất khác</span>
        </Button>
      </div>
    </section>
  );
}
