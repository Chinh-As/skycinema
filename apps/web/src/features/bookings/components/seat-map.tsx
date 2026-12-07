import {
  AlertTriangle,
  Check,
  Lock,
  RefreshCw,
  Star,
  Users,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  formatVnd,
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

  return (
    <section
      aria-label="Sơ đồ chọn ghế"
      className="min-w-0 space-y-6 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      {/* Màn hình chiếu hình vòng cung */}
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
                <stop offset="0%" stopColor="#7DD3FC" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#7DD3FC" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M 16 18 Q 210 -4 404 18 L 392 34 Q 210 14 28 34 Z"
              fill="url(#skyScreenWash)"
            />
            <path
              d="M 16 18 Q 210 -4 404 18"
              stroke="#0369A1"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </svg>
        </div>
        <p className="text-center text-sm font-semibold text-muted-foreground">
          Màn hình chiếu
        </p>
      </div>

      {/* Gợi ý cuộn ngang trên thiết bị nhỏ */}
      <p className="text-center text-sm text-muted-foreground sm:hidden">
        Vuốt ngang để xem toàn bộ hàng ghế
      </p>

      {/* Vùng cuộn sơ đồ ghế giữ nguyên kích thước nút tối thiểu 44px */}
      <div className="overflow-x-auto pb-2">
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
                  className="flex items-center justify-center gap-1.5 sm:gap-2"
                >
                  {rowSeats.map((seat) => {
                    const isSelected =
                      selectedSet.has(seat.id) || heldSet.has(seat.id);
                    const isSold = seat.status === 'sold';
                    const isHeldByOther = seat.status === 'held_by_other';
                    const isUnavailable = isSold || isHeldByOther;
                    const isCouple = seat.type === 'couple';
                    const isVip = seat.type === 'vip';
                    const aisleGapClass =
                      !isCouple && seat.col === 5 ? 'mr-3 sm:mr-5' : '';

                    const stateClasses = isSelected
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : isSold
                        ? 'cursor-not-allowed border-slate-300 bg-slate-200 text-slate-600'
                        : isHeldByOther
                          ? 'cursor-not-allowed border-amber-700/45 bg-amber-50 text-amber-900'
                          : isVip
                            ? 'border-border border-t-4 border-t-sky-500 bg-card text-foreground hover:border-sky-300 hover:bg-sky-50'
                            : 'border-border bg-card text-foreground hover:border-sky-300 hover:bg-sky-50';

                    const sizeClasses = isCouple
                      ? 'min-h-11 w-[112px] px-2'
                      : 'min-h-11 w-[50px] px-1';

                    const accessibleLabel = `Ghế ${seat.code}, ${seatTypeLabel(
                      seat.type,
                    )}, ${formatVnd(seat.priceVnd)}, ${seatStatusLabel(
                      seat.status,
                      isSelected,
                    )}`;

                    return (
                      <button
                        key={seat.id}
                        type="button"
                        disabled={disabled || isUnavailable}
                        aria-pressed={isSelected}
                        aria-label={accessibleLabel}
                        onClick={() => onToggleSeat(seat.id)}
                        className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-t-xl rounded-b-md border text-sm font-semibold tabular-nums transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-90 ${sizeClasses} ${aisleGapClass} ${stateClasses}`}
                      >
                        {isSelected && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {!isSelected && isSold && (
                          <X
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {!isSelected && isHeldByOther && (
                          <Lock
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {!isSelected && !isUnavailable && isVip && (
                          <Star
                            className="h-3 w-3 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                        )}
                        {!isSelected && !isUnavailable && isCouple && (
                          <Users
                            className="h-3.5 w-3.5 shrink-0 text-primary"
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

      {/* Chú giải trạng thái & loại ghế */}
      <div className="space-y-3 border-t border-border pt-4 text-sm">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <span className="min-w-[90px] font-semibold text-foreground">
            Trạng thái:
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-block h-6 w-6 rounded-t-lg rounded-b-sm border border-border bg-card"
            />
            <span>Trống</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 items-center justify-center rounded-t-lg rounded-b-sm border border-primary bg-primary text-primary-foreground"
            >
              <Check className="h-3.5 w-3.5" />
            </span>
            <span>Đang chọn</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 items-center justify-center rounded-t-lg rounded-b-sm border border-amber-700/45 bg-amber-50 text-amber-900"
            >
              <Lock className="h-3.5 w-3.5" />
            </span>
            <span>Đang được giữ</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 items-center justify-center rounded-t-lg rounded-b-sm border border-slate-300 bg-slate-200 text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </span>
            <span>Đã bán</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          <span className="min-w-[90px] font-semibold text-foreground">
            Loại ghế:
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-block h-6 w-6 rounded-t-lg rounded-b-sm border border-border bg-card"
            />
            <span>Thường ({formatVnd(75_000)})</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-6 items-center justify-center rounded-t-lg rounded-b-sm border border-border border-t-4 border-t-sky-500 bg-card text-primary"
            >
              <Star className="h-3 w-3" />
            </span>
            <span>VIP ({formatVnd(95_000)})</span>
          </span>
          <span className="inline-flex items-center gap-2 text-muted-foreground">
            <span
              aria-hidden="true"
              className="inline-flex h-6 w-11 items-center justify-center rounded-t-lg rounded-b-sm border border-border bg-card text-primary"
            >
              <Users className="h-3.5 w-3.5" />
            </span>
            <span>Ghế đôi = 2 chỗ ({formatVnd(210_000)}/cặp)</span>
          </span>
        </div>
      </div>

      {/* Cảnh báo xung đột giữ ghế */}
      {conflictMessage && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-amber-700/35 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-800 sm:mt-0"
              aria-hidden="true"
            />
            <p className="font-medium text-amber-900">{conflictMessage}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onRefreshMap}
            className="min-h-10 shrink-0 gap-1.5 border-amber-700/40 bg-card px-3 text-sm text-amber-900 hover:bg-amber-100"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Làm mới sơ đồ</span>
          </Button>
        </div>
      )}
    </section>
  );
}
