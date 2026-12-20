import { ArrowLeft, ArrowRight, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  AgeRatingBadge,
  type AgeRating,
} from '@/components/ui/age-rating-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatPrice, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { ComboItem } from '../bookings-logic';
import { formatCountdown } from '../seat-map-logic';

export interface CheckoutSummaryAsideProps {
  showtimeId: string;
  movieTitle: string;
  ageRating: AgeRating;
  formatLabel: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
  seatCodes: readonly string[];
  seatsSubtotalVnd: number;
  selectedCombos: readonly ComboItem[];
  combosSubtotalVnd: number;
  totalVnd: number;
  remainingSeconds: number;
  isExpired: boolean;
  isUrgent: boolean;
  isSubmitting: boolean;
  submitDisabled: boolean;
}

export function CheckoutSummaryAside({
  showtimeId,
  movieTitle,
  ageRating,
  formatLabel,
  cinemaName,
  roomName,
  startsAtIso,
  seatCodes,
  seatsSubtotalVnd,
  selectedCombos,
  combosSubtotalVnd,
  totalVnd,
  remainingSeconds,
  isExpired,
  isUrgent,
  isSubmitting,
  submitDisabled,
}: CheckoutSummaryAsideProps) {
  return (
    <aside
      aria-label="Tóm tắt đơn đặt chỗ"
      className="w-full overflow-hidden rounded-panel border border-border bg-card shadow-panel lg:sticky lg:top-24 lg:w-[360px] lg:shrink-0"
    >
      <div
        className={cn(
          'border-b border-border px-5 py-4',
          isExpired
            ? 'bg-destructive-soft text-destructive'
            : isUrgent
              ? 'bg-status-draft-soft text-status-draft'
              : 'bg-accent text-accent-foreground',
        )}
      >
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Clock className="size-4 shrink-0" aria-hidden="true" />
          <span>
            {isExpired
              ? 'Đã hết thời gian giữ ghế'
              : 'Thời gian giữ ghế còn lại: '}
            {!isExpired && (
              <span className="tabular-nums">
                {formatCountdown(remainingSeconds)}
              </span>
            )}
          </span>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          Giá vé &amp; combo được tính và khóa bởi máy chủ.
        </p>
      </div>

      <div className="space-y-5 p-5 sm:p-6">
        <div className="space-y-1.5 border-b border-border pb-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <AgeRatingBadge rating={ageRating} />
            <Badge tone="neutral">{formatLabel}</Badge>
          </div>
          <p className="text-base font-semibold text-foreground">
            {movieTitle}
          </p>
          <p className="text-muted-foreground">
            {cinemaName} · {roomName}
          </p>
          <p className="font-semibold text-foreground tabular-nums">
            {formatDate(startsAtIso)} · {formatTime(startsAtIso)}
          </p>
        </div>

        <div className="space-y-2.5 text-sm">
          <div className="flex items-start justify-between gap-2">
            <span className="text-muted-foreground">
              Ghế ({seatCodes.join(', ')})
            </span>
            <span className="shrink-0 font-semibold text-foreground tabular-nums">
              {formatPrice(seatsSubtotalVnd)}
            </span>
          </div>

          {selectedCombos.length > 0 ? (
            selectedCombos.map((combo) => (
              <div
                key={combo.id}
                className="flex items-start justify-between gap-2"
              >
                <span className="text-muted-foreground">
                  {combo.quantity} × {combo.name}
                </span>
                <span className="shrink-0 font-semibold text-foreground tabular-nums">
                  {formatPrice(combo.quantity * combo.priceVnd)}
                </span>
              </div>
            ))
          ) : (
            <div className="flex items-center justify-between gap-2 text-muted-foreground">
              <span>Combo bắp nước</span>
              <span className="tabular-nums">
                {formatPrice(combosSubtotalVnd)}
              </span>
            </div>
          )}
        </div>

        <div className="flex items-baseline justify-between gap-2 border-t border-border pt-4">
          <span className="text-sm font-semibold text-muted-foreground">
            Tổng cộng
          </span>
          <span className="whitespace-nowrap text-xl font-semibold text-foreground tabular-nums">
            {formatPrice(totalVnd)}
          </span>
        </div>

        <div className="space-y-2">
          <Button
            type="submit"
            form="checkout-recipient-form"
            loading={isSubmitting}
            disabled={submitDisabled}
            className="w-full"
          >
            <span>
              {isSubmitting ? 'Đang chuyển thanh toán…' : 'Tiếp tục thanh toán'}
            </span>
            {!isSubmitting && (
              <ArrowRight className="size-4" aria-hidden="true" />
            )}
          </Button>

          <Button asChild variant="ghost" className="w-full">
            <Link to={`/showtimes/${showtimeId}/seats`}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Quay lại chọn ghế</span>
            </Link>
          </Button>
        </div>
      </div>
    </aside>
  );
}
