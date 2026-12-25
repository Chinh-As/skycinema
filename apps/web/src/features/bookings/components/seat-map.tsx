import {
  AlertTriangle,
  Ban,
  Check,
  Lock,
  RefreshCw,
  Star,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  seatStatusLabel,
  seatTypeLabel,
  type SeatItem,
} from '../seat-map-logic';

interface SeatMapProps {
  rows: readonly string[];
  seats: readonly SeatItem[];
  selectedIds: readonly string[];
  heldIds: readonly string[];
  disabled?: boolean;
  conflictMessage: string | null;
  onToggleSeat: (seatId: string) => void;
  onRefreshMap: () => void;
}

export function SeatMap({
  rows,
  seats,
  selectedIds,
  heldIds,
  disabled = false,
  conflictMessage,
  onToggleSeat,
  onRefreshMap,
}: SeatMapProps) {
  const selectedSet = new Set(selectedIds);
  const heldSet = new Set(heldIds);
  // Core applies a single price per seat type for each showtime.
  const standard = seats.find((seat) => seat.type === 'standard');
  const vip = seats.find((seat) => seat.type === 'vip');
  const couple = seats.find((seat) => seat.type === 'couple');

  return (
    <section
      aria-label="Sơ đồ chọn ghế"
      className="min-w-0 space-y-6 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
    >
      <div className="space-y-2 pt-1">
        <div className="mx-auto max-w-lg">
          <svg
            viewBox="0 0 420 34"
            fill="none"
            aria-hidden="true"
            className="h-auto w-full"
          >
            <defs>
              <linearGradient
                id="skyScreenWash"
                x1="210"
                y1="4"
                x2="210"
                y2="34"
                gradientUnits="userSpaceOnUse"
              >
                <stop
                  offset="0%"
                  stopColor="var(--highlight)"
                  stopOpacity="0.28"
                />
                <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M 16 18 Q 210 -4 404 18 L 392 34 Q 210 14 28 34 Z"
              fill="url(#skyScreenWash)"
            />
            <path
              d="M 16 18 Q 210 -4 404 18"
              stroke="var(--highlight)"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <p className="text-center text-sm font-semibold text-muted-foreground">
          Màn hình chiếu
        </p>
      </div>

      <p className="text-center text-sm text-muted-foreground sm:hidden">
        Vuốt ngang để xem toàn bộ hàng ghế
      </p>

      <div
        role="region"
        aria-label="Sơ đồ ghế"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scrollable seat map must be keyboard-focusable (WCAG scrollable-region-focusable)
        tabIndex={0}
        className="overflow-x-auto pb-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <div className="mx-auto flex w-max min-w-full flex-col gap-2.5 px-1">
          {rows.map((row) => {
            const rowSeats = seats
              .filter((seat) => seat.row === row)
              .sort((a, b) => a.col - b.col);

            return (
              <div
                key={row}
                className="flex items-center justify-center gap-2.5"
              >
                <span
                  aria-hidden="true"
                  className="w-6 shrink-0 text-center text-sm font-semibold text-muted-foreground"
                >
                  {row}
                </span>

                <div
                  role="group"
                  aria-label={`Hàng ${row}`}
                  className="grid auto-cols-[minmax(50px,max-content)] grid-rows-1 items-center gap-1.5 sm:gap-2"
                >
                  {rowSeats.map((seat) => {
                    const isSelected =
                      selectedSet.has(seat.id) || heldSet.has(seat.id);
                    const isSold = seat.status === 'sold';
                    const isHeldByOther = seat.status === 'held_by_other';
                    const isMaintenanceUnavailable =
                      seat.status === 'unavailable';
                    const isUnavailable =
                      isSold || isHeldByOther || isMaintenanceUnavailable;
                    const isCouple = seat.type === 'couple';
                    const isVip = seat.type === 'vip';

                    const stateClasses = isSelected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : isSold
                        ? 'cursor-not-allowed border-border bg-locked text-locked-foreground'
                        : isMaintenanceUnavailable
                          ? 'cursor-not-allowed border-dashed border-border bg-muted/60 text-muted-foreground'
                          : isHeldByOther
                            ? 'cursor-not-allowed border-status-draft/40 bg-status-draft-soft text-status-draft'
                            : isVip
                              ? 'border-field border-t-4 border-t-highlight bg-card text-foreground hover:border-primary hover:bg-accent'
                              : 'border-field bg-card text-foreground hover:border-primary hover:bg-accent';

                    const sizeClasses = isCouple
                      ? 'min-h-11 min-w-[112px] px-2'
                      : 'min-h-11 min-w-[50px] px-1';

                    const accessibleLabel = `Ghế ${seat.code}, ${seatTypeLabel(
                      seat.type,
                    )}, ${formatPrice(seat.priceVnd)}, ${seatStatusLabel(
                      seat.status,
                      isSelected,
                    )}`;

                    return (
                      <button
                        key={seat.id}
                        style={{ gridColumnStart: seat.col, gridRow: 1 }}
                        type="button"
                        disabled={disabled || isUnavailable}
                        aria-pressed={isSelected}
                        aria-label={accessibleLabel}
                        onClick={() => onToggleSeat(seat.id)}
                        className={cn(
                          'inline-flex shrink-0 items-center justify-center gap-1 rounded-t-xl rounded-b-control border text-sm font-semibold tabular-nums motion-safe:transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-95',
                          sizeClasses,
                          stateClasses,
                        )}
                      >
                        {isSelected && (
                          <Check
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {!isSelected && isSold && (
                          <X className="size-3.5 shrink-0" aria-hidden="true" />
                        )}
                        {!isSelected && isMaintenanceUnavailable && (
                          <Ban
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {!isSelected && isHeldByOther && (
                          <Lock
                            className="size-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {!isSelected && !isUnavailable && isVip && (
                          <Star
                            className="size-3 shrink-0 text-highlight"
                            aria-hidden="true"
                          />
                        )}
                        {!isSelected && !isUnavailable && isCouple && (
                          <Users
                            className="size-3.5 shrink-0 text-highlight"
                            aria-hidden="true"
                          />
                        )}
                        <span>{seat.code}</span>
                      </button>
                    );
                  })}
                </div>

                <span
                  aria-hidden="true"
                  className="w-6 shrink-0 text-center text-sm font-semibold text-muted-foreground"
                >
                  {row}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-3 border-t border-border pt-4 text-sm">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <span className="min-w-[90px] font-semibold text-foreground">
            Trạng thái:
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-block size-6 rounded-t-lg rounded-b-sm border border-field bg-card"
            />
            <span>Trống</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex size-6 items-center justify-center rounded-t-lg rounded-b-sm border border-primary bg-primary text-primary-foreground"
            >
              <Check className="size-3.5" />
            </span>
            <span>Đang chọn</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex size-6 items-center justify-center rounded-t-lg rounded-b-sm border border-status-draft/40 bg-status-draft-soft text-status-draft"
            >
              <Lock className="size-3.5" />
            </span>
            <span>Đang được giữ</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex size-6 items-center justify-center rounded-t-lg rounded-b-sm border border-border bg-locked text-locked-foreground"
            >
              <X className="size-3.5" />
            </span>
            <span>Đã bán</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex size-6 items-center justify-center rounded-t-lg rounded-b-sm border border-dashed border-border bg-muted/60 text-muted-foreground"
            >
              <Ban className="size-3.5" />
            </span>
            <span>Không khả dụng</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <span className="min-w-[90px] font-semibold text-foreground">
            Loại ghế:
          </span>
          {standard && (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-block size-6 rounded-t-lg rounded-b-sm border border-field bg-card"
              />
              <span>Thường ({formatPrice(standard.priceVnd)})</span>
            </span>
          )}
          {vip && (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-flex size-6 items-center justify-center rounded-t-lg rounded-b-sm border border-field border-t-4 border-t-highlight bg-card text-highlight"
              >
                <Star className="size-3" />
              </span>
              <span>VIP ({formatPrice(vip.priceVnd)})</span>
            </span>
          )}
          {couple && (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-flex h-6 w-11 items-center justify-center rounded-t-lg rounded-b-sm border border-field bg-card text-highlight"
              >
                <Users className="size-3.5" />
              </span>
              <span>Ghế đôi = 2 chỗ ({formatPrice(couple.priceVnd)}/cặp)</span>
            </span>
          )}
        </div>
      </div>

      {conflictMessage && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-control border border-status-draft/35 bg-status-draft-soft px-4 py-3 text-sm text-status-draft sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <AlertTriangle
              className="mt-0.5 size-5 shrink-0 sm:mt-0"
              aria-hidden="true"
            />
            <p className="font-semibold">{conflictMessage}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefreshMap}
            className="min-h-11 shrink-0 sm:min-h-9"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Làm mới sơ đồ</span>
          </Button>
        </div>
      )}
    </section>
  );
}
