import { ArrowRight, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatPrice } from '@/lib/format';
import {
  MAX_SEAT_UNITS,
  calculateSeatsSubtotalVnd,
  countSelectedSeatUnits,
  seatUnitPriceVnd,
  ticketCategoryLabel,
  type SeatItem,
} from '../seat-map-logic';
import { HoldCountdownCard } from './hold-countdown-card';

interface BookingSummarySidebarProps {
  studentSeatIds?: readonly string[];
  seats: readonly SeatItem[];
  selectedIds: readonly string[];
  hasActiveHold: boolean;
  selectionMatchesHold: boolean;
  remainingSeconds: number;
  isSubmitting: boolean;
  isSalesClosed: boolean;
  availabilityStale?: boolean;
  ticketCount?: number | null;
  canContinue?: boolean;
  selectionError: string | null;
  onRemoveSeat: (seatId: string) => void;
  onHoldAndContinue: () => void;
  onReleaseHold: () => void;
}

export function BookingSummarySidebar({
  seats,
  studentSeatIds = [],
  selectedIds,
  hasActiveHold,
  selectionMatchesHold,
  remainingSeconds,
  isSubmitting,
  isSalesClosed,
  availabilityStale = false,
  ticketCount,
  canContinue,
  selectionError,
  onRemoveSeat,
  onHoldAndContinue,
  onReleaseHold,
}: BookingSummarySidebarProps) {
  const selectedSet = new Set(selectedIds);
  const selectedSeats = seats.filter((seat) => selectedSet.has(seat.id));
  const totalUnits = countSelectedSeatUnits(seats, selectedIds);
  const studentSet = new Set(studentSeatIds);
  const subtotalVnd = calculateSeatsSubtotalVnd(
    seats,
    selectedIds,
    studentSeatIds,
  );
  const isReplacingHold = hasActiveHold && !selectionMatchesHold;
  const holdAction = isReplacingHold
    ? 'Xác nhận đổi ghế'
    : hasActiveHold
      ? 'Đã giữ ghế · Tiếp tục'
      : 'Giữ ghế & Tiếp tục';
  const submittingLabel = hasActiveHold ? 'Đang xử lý…' : 'Đang giữ ghế…';
  const matchesRequirement =
    canContinue !== undefined
      ? canContinue
      : ticketCount === undefined || totalUnits === ticketCount;

  const primaryDisabled =
    selectedSeats.length === 0 ||
    isSubmitting ||
    isSalesClosed ||
    !matchesRequirement ||
    availabilityStale;

  return (
    <>
      <aside
        aria-label="Tóm tắt đặt chỗ"
        className="w-full overflow-hidden rounded-panel border border-border bg-card shadow-panel lg:sticky lg:top-24 lg:w-[360px] lg:shrink-0"
      >
        <div className="border-b border-border">
          {hasActiveHold ? (
            <HoldCountdownCard
              remainingSeconds={remainingSeconds}
              subtitle="Hạn tối đa 5 phút, ngừng bán trước suất 15 phút."
            />
          ) : (
            <div className="space-y-0.5 bg-muted px-5 py-4 text-foreground">
              <p className="text-sm font-semibold text-foreground">
                Giữ ghế tạm thời tối đa 5 phút
              </p>
              <p className="text-sm text-muted-foreground">
                Chọn tối đa {MAX_SEAT_UNITS} chỗ, ghế đôi tính 2 chỗ.
              </p>
            </div>
          )}
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="font-sans text-lg font-semibold text-foreground">
                Ghế đang chọn
              </h3>
              <Badge tone="neutral" className="tabular-nums">
                {totalUnits} / {MAX_SEAT_UNITS} chỗ
              </Badge>
            </div>

            {selectedSeats.length === 0 ? (
              <p className="rounded-control bg-muted px-4 py-5 text-center text-sm text-muted-foreground">
                Chưa chọn ghế nào. Chạm vào ghế trống trên sơ đồ để chọn.
              </p>
            ) : (
              <ul className="m-0 list-none divide-y divide-border p-0">
                {selectedSeats.map((seat) => (
                  <li
                    key={seat.id}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-foreground">
                        {seat.code}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        {ticketCategoryLabel(
                          seat.seatCount,
                          studentSet.has(seat.id),
                        )}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="whitespace-nowrap font-semibold text-foreground tabular-nums">
                        {formatPrice(
                          seatUnitPriceVnd(seat, studentSet.has(seat.id)),
                        )}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Bỏ chọn ghế ${seat.code}`}
                        disabled={isSubmitting || availabilityStale}
                        onClick={() => onRemoveSeat(seat.id)}
                      >
                        <X className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {selectionError && (
              <p
                role="alert"
                className="rounded-control bg-destructive-soft px-3 py-2 text-sm font-semibold text-destructive"
              >
                {selectionError}
              </p>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-2 border-t border-border pt-4">
            <span className="text-sm font-semibold text-muted-foreground">
              Tạm tính
            </span>
            <span className="whitespace-nowrap text-xl font-semibold text-foreground tabular-nums">
              {formatPrice(subtotalVnd)}
            </span>
          </div>

          <div className="space-y-2">
            <Button
              type="button"
              loading={isSubmitting}
              disabled={primaryDisabled}
              onClick={onHoldAndContinue}
              className="w-full"
            >
              <span>{isSubmitting ? submittingLabel : holdAction}</span>
              {!isSubmitting && (
                <ArrowRight className="size-4" aria-hidden="true" />
              )}
            </Button>

            {(hasActiveHold || selectedSeats.length > 0) && (
              <Button
                type="button"
                variant="ghost"
                disabled={isSubmitting || (availabilityStale && !hasActiveHold)}
                onClick={onReleaseHold}
                className="w-full"
              >
                {hasActiveHold ? 'Giải phóng ghế đang giữ' : 'Bỏ chọn tất cả'}
              </Button>
            )}
          </div>
        </div>
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 px-4 py-3 shadow-float backdrop-blur-sm lg:hidden">
        <div className="page-container flex items-center justify-between gap-3 px-0">
          <div className="min-w-0">
            <p className="truncate text-sm text-muted-foreground">
              {selectedSeats.length > 0
                ? `${totalUnits}/${MAX_SEAT_UNITS} chỗ: ${selectedSeats
                    .map((s) => s.code)
                    .join(', ')}`
                : 'Chưa chọn ghế'}
            </p>
            <p className="whitespace-nowrap text-base font-semibold text-foreground tabular-nums">
              {formatPrice(subtotalVnd)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 max-sm:[&>button]:px-2.5">
            {(hasActiveHold || selectedSeats.length > 0) && (
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting || (availabilityStale && !hasActiveHold)}
                onClick={onReleaseHold}
              >
                {hasActiveHold ? 'Bỏ giữ' : 'Xóa'}
              </Button>
            )}
            <Button
              type="button"
              loading={isSubmitting}
              disabled={primaryDisabled}
              onClick={onHoldAndContinue}
            >
              {isSubmitting
                ? submittingLabel
                : isReplacingHold
                  ? holdAction
                  : 'Tiếp tục'}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
