import { ArrowRight, Clock, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  MAX_SEAT_UNITS,
  URGENT_HOLD_THRESHOLD_SECONDS,
  calculateSeatsSubtotalVnd,
  countSelectedSeatUnits,
  formatCountdown,
  formatVnd,
  seatTypeLabel,
  type SeatHoldSession,
  type SeatItem,
} from '../seat-map-logic';

interface BookingSummarySidebarProps {
  seats: readonly SeatItem[];
  selectedIds: readonly string[];
  holdSession: SeatHoldSession | null;
  remainingSeconds: number;
  isSubmitting: boolean;
  isSalesClosed: boolean;
  selectionError: string | null;
  onRemoveSeat: (seatId: string) => void;
  onHoldAndContinue: () => void;
  onReleaseHold: () => void;
}

export function BookingSummarySidebar({
  seats,
  selectedIds,
  holdSession,
  remainingSeconds,
  isSubmitting,
  isSalesClosed,
  selectionError,
  onRemoveSeat,
  onHoldAndContinue,
  onReleaseHold,
}: BookingSummarySidebarProps) {
  const selectedSet = new Set(selectedIds);
  const selectedSeats = seats.filter((seat) => selectedSet.has(seat.id));
  const totalUnits = countSelectedSeatUnits(seats, selectedIds);
  const subtotalVnd = calculateSeatsSubtotalVnd(seats, selectedIds);
  const hasActiveHold = holdSession !== null && remainingSeconds > 0;
  const isUrgent =
    hasActiveHold && remainingSeconds < URGENT_HOLD_THRESHOLD_SECONDS;

  const primaryDisabled =
    selectedSeats.length === 0 || isSubmitting || isSalesClosed;

  return (
    <>
      <aside
        aria-label="Tóm tắt đặt chỗ"
        className="w-full overflow-hidden rounded-2xl border border-border bg-card lg:sticky lg:top-24 lg:w-[360px] lg:shrink-0"
      >
        {/* Dải trạng thái giữ ghế tích hợp phía trên */}
        <div
          className={`border-b border-border px-5 py-4 ${
            hasActiveHold
              ? isUrgent
                ? 'bg-amber-50 text-amber-900'
                : 'bg-sky-50 text-sky-950'
              : 'bg-surface-subtle text-foreground'
          }`}
        >
          {hasActiveHold ? (
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {isUrgent
                    ? 'Sắp hết thời gian giữ ghế: '
                    : 'Đang giữ ghế, còn lại '}
                  <span className="font-bold tabular-nums">
                    {formatCountdown(remainingSeconds)}
                  </span>
                </span>
              </div>
              <p className="text-sm text-muted-foreground">
                Hạn tối đa 5 phút, ngừng bán trước suất 15 phút.
              </p>
              {isUrgent && (
                <span role="status" className="sr-only">
                  Cảnh báo: thời gian giữ ghế còn dưới 1 phút.
                </span>
              )}
            </div>
          ) : (
            <div className="space-y-0.5">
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
          {/* Danh sách ghế đã chọn */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold text-foreground">
                Ghế đang chọn
              </h2>
              <span className="text-sm font-semibold text-muted-foreground tabular-nums">
                {totalUnits} / {MAX_SEAT_UNITS} chỗ
              </span>
            </div>

            {selectedSeats.length === 0 ? (
              <p className="rounded-xl bg-surface-subtle px-4 py-5 text-center text-sm text-muted-foreground">
                Chưa chọn ghế nào. Chạm vào ghế trống trên sơ đồ để chọn.
              </p>
            ) : (
              <ul className="m-0 list-none divide-y divide-border p-0">
                {selectedSeats.map((seat) => (
                  <li
                    key={seat.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-foreground">
                        {seat.code}
                      </span>
                      <span className="ml-2 text-muted-foreground">
                        {seatTypeLabel(seat.type)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="whitespace-nowrap font-semibold text-foreground tabular-nums">
                        {formatVnd(seat.priceVnd)}
                      </span>
                      <button
                        type="button"
                        aria-label={`Bỏ chọn ghế ${seat.code}`}
                        disabled={isSubmitting}
                        onClick={() => onRemoveSeat(seat.id)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-[background-color,color] duration-150 hover:bg-accent/50 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {selectionError && (
              <p
                role="alert"
                className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-800"
              >
                {selectionError}
              </p>
            )}
          </div>

          {/* Tạm tính */}
          <div className="flex items-baseline justify-between gap-2 border-t border-border pt-4">
            <span className="text-sm font-medium text-muted-foreground">
              Tạm tính
            </span>
            <span className="whitespace-nowrap text-xl font-extrabold text-foreground tabular-nums">
              {formatVnd(subtotalVnd)}
            </span>
          </div>

          {/* Hành động chính và hành động phụ nhẹ nhàng */}
          <div className="space-y-2">
            <Button
              type="button"
              disabled={primaryDisabled}
              onClick={onHoldAndContinue}
              className="w-full gap-2"
            >
              <span>
                {isSubmitting
                  ? 'Đang giữ ghế…'
                  : hasActiveHold
                    ? 'Đã giữ ghế · Tiếp tục'
                    : 'Giữ ghế & Tiếp tục'}
              </span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>

            {(hasActiveHold || selectedSeats.length > 0) && (
              <button
                type="button"
                disabled={isSubmitting}
                onClick={onReleaseHold}
                className="inline-flex min-h-10 w-full items-center justify-center rounded-lg text-sm font-semibold text-muted-foreground transition-[color,background-color] duration-150 hover:bg-sky-50 hover:text-foreground disabled:opacity-50"
              >
                {hasActiveHold ? 'Giải phóng ghế đang giữ' : 'Bỏ chọn tất cả'}
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Thanh cố định đáy trên thiết bị nhỏ */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card/95 px-4 py-3 backdrop-blur-sm lg:hidden">
        <div className="mx-auto flex max-w-[1160px] items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-muted-foreground">
              {selectedSeats.length > 0
                ? `${totalUnits}/${MAX_SEAT_UNITS} chỗ: ${selectedSeats
                    .map((s) => s.code)
                    .join(', ')}`
                : 'Chưa chọn ghế'}
            </p>
            <p className="whitespace-nowrap text-base font-extrabold text-foreground tabular-nums">
              {formatVnd(subtotalVnd)}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {(hasActiveHold || selectedSeats.length > 0) && (
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={onReleaseHold}
                className="px-3"
              >
                {hasActiveHold ? 'Bỏ giữ' : 'Xóa'}
              </Button>
            )}
            <Button
              type="button"
              disabled={primaryDisabled}
              onClick={onHoldAndContinue}
              className="px-4"
            >
              {isSubmitting ? 'Đang giữ…' : 'Tiếp tục'}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
