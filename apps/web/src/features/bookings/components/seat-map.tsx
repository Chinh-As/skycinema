import { AlertTriangle, RefreshCw } from 'lucide-react';
import { formatPrice } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { seatStatusLabel, type SeatItem } from '../seat-map-logic';

function seatPrices(seat: SeatItem) {
  const adult = formatPrice(seat.priceVnd);
  return seat.studentPriceVnd != null && seat.studentPriceVnd !== seat.priceVnd
    ? `Người lớn ${adult} · HSSV-U22 ${formatPrice(seat.studentPriceVnd)}`
    : adult;
}

const heldByMeClasses = 'border-2 border-highlight bg-card text-highlight';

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
  const pricing = new Map<string, string>();
  for (const seat of seats) {
    const type =
      seat.seatCount === 2
        ? 'Đôi (2 chỗ)'
        : seat.type === 'vip'
          ? 'VIP'
          : 'Thường';
    pricing.set(
      [type, seat.priceVnd, seat.studentPriceVnd].join('/'),
      type + ' · ' + seatPrices(seat),
    );
  }
  const hasSingle = seats.some((seat) => seat.seatCount === 1);
  const hasCouple = seats.some((seat) => seat.seatCount === 2);

  return (
    <section
      aria-label="Sơ đồ chọn ghế"
      className="min-w-0 space-y-6 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
    >
      <ul
        aria-label="Giá theo loại ghế"
        className="flex flex-wrap justify-center gap-2 text-xs font-semibold tabular-nums"
      >
        {Array.from(pricing, ([key, label]) => (
          <li key={key} className="rounded-control bg-accent px-3 py-2">
            {label}
          </li>
        ))}
      </ul>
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
                    const isSelected = selectedSet.has(seat.id);
                    const isSold = seat.status === 'sold';
                    const isHeldByOther = seat.status === 'held_by_other';
                    const isMaintenanceUnavailable =
                      seat.status === 'unavailable';
                    const isUnavailable =
                      isSold || isHeldByOther || isMaintenanceUnavailable;
                    const status = isUnavailable
                      ? seat.status
                      : heldSet.has(seat.id)
                        ? 'held_by_me'
                        : 'available';
                    const isCouple = seat.seatCount === 2;

                    const stateClasses = isSelected
                      ? 'border-primary bg-primary text-primary-foreground'
                      : isSold
                        ? 'cursor-not-allowed border-destructive/40 bg-destructive-soft text-destructive'
                        : isMaintenanceUnavailable
                          ? 'cursor-not-allowed border-dashed border-field/70 bg-locked text-locked-foreground'
                          : isHeldByOther
                            ? 'cursor-not-allowed border-status-draft/50 bg-status-draft-soft text-status-draft'
                            : status === 'held_by_me'
                              ? cn(heldByMeClasses, 'hover:bg-accent')
                              : 'border-field bg-card text-foreground hover:border-primary hover:bg-accent';

                    const sizeClasses = isCouple
                      ? 'min-h-11 min-w-[112px] px-2'
                      : 'min-h-11 min-w-[50px] px-1';

                    const accessibleLabel = `Ghế ${seat.code}, ${
                      isCouple
                        ? 'Ghế đôi (2 chỗ)'
                        : seat.type === 'vip'
                          ? 'Ghế đơn VIP'
                          : 'Ghế đơn'
                    }, ${seatStatusLabel(status, isSelected)}, ${seatPrices(seat)}`;

                    return (
                      <button
                        key={seat.id}
                        style={{ gridColumnStart: seat.col, gridRow: 1 }}
                        type="button"
                        disabled={disabled || isUnavailable}
                        aria-pressed={isSelected}
                        aria-label={accessibleLabel}
                        title={accessibleLabel}
                        onClick={() => onToggleSeat(seat.id)}
                        className={cn(
                          'inline-flex shrink-0 items-center justify-center rounded-t-xl rounded-b-control border text-sm font-semibold tabular-nums motion-safe:transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] disabled:opacity-95',
                          sizeClasses,
                          stateClasses,
                        )}
                      >
                        <span>
                          {seat.code}
                          {seat.type === 'vip' && (
                            <span className="block text-[10px] font-bold leading-3">
                              VIP
                            </span>
                          )}
                        </span>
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
              className="inline-block size-6 rounded-t-lg rounded-b-sm border border-primary bg-primary"
            />
            <span>Đang chọn</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className={cn(
                'inline-block size-6 rounded-t-lg rounded-b-sm',
                heldByMeClasses,
              )}
            />
            <span>{seatStatusLabel('held_by_me', false)}</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-block size-6 rounded-t-lg rounded-b-sm border border-status-draft/50 bg-status-draft-soft"
            />
            <span>Đang được giữ</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-block size-6 rounded-t-lg rounded-b-sm border border-destructive/40 bg-destructive-soft"
            />
            <span>Đã bán</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-block size-6 rounded-t-lg rounded-b-sm border border-dashed border-field/70 bg-locked"
            />
            <span>Không khả dụng</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <span className="min-w-[90px] font-semibold text-foreground">
            Loại ghế:
          </span>
          {hasSingle && (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-block size-6 rounded-t-lg rounded-b-sm border border-field bg-card"
              />
              <span>Ghế đơn</span>
            </span>
          )}
          {hasCouple && (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden="true"
                className="inline-block h-6 w-11 rounded-t-lg rounded-b-sm border border-field bg-card"
              />
              <span>Ghế đôi (2 chỗ)</span>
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
