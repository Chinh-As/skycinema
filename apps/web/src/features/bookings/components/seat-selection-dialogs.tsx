import { AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { fetchOnSaleShowtimes } from '../seat-map-api';

type OnSaleShowtimeOption = Awaited<
  ReturnType<typeof fetchOnSaleShowtimes>
>[number];

export interface ExpiredHoldDialogProps {
  open: boolean;
  expiredSeatCodes: readonly string[];
  onClose: () => void;
  onRefreshMap: () => void;
}

export function ExpiredHoldDialog({
  open,
  expiredSeatCodes,
  onClose,
  onRefreshMap,
}: ExpiredHoldDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Hết thời gian giữ ghế"
      footer={
        <>
          <Button asChild variant="outline">
            <Link to="/movies">Quay lại danh sách phim</Link>
          </Button>
          <Button
            type="button"
            onClick={() => {
              onClose();
              onRefreshMap();
            }}
          >
            Chọn lại ghế
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-2.5 rounded-control bg-status-draft-soft p-3.5 text-sm text-status-draft">
        <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p>
          Phiên giữ ghế cho{' '}
          <strong>
            {expiredSeatCodes.length > 0
              ? expiredSeatCodes.join(', ')
              : 'các ghế đã chọn'}
          </strong>{' '}
          đã hết hạn và được giải phóng. Vui lòng chọn lại ghế còn trống.
        </p>
      </div>
    </Dialog>
  );
}

export interface SwitchShowtimeDialogProps {
  open: boolean;
  currentShowtimeId: string;
  hasActiveHold: boolean;
  pendingSwitchShowtimeId: string | null;
  options: readonly OnSaleShowtimeOption[] | undefined;
  isLoading: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onRetry: () => void;
  onSelectShowtime: (showtimeId: string) => void;
  onConfirmSwitch: (showtimeId: string) => void;
}

export function SwitchShowtimeDialog({
  open,
  currentShowtimeId,
  hasActiveHold,
  pendingSwitchShowtimeId,
  options,
  isLoading,
  errorMessage,
  onClose,
  onRetry,
  onSelectShowtime,
  onConfirmSwitch,
}: SwitchShowtimeDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={
        pendingSwitchShowtimeId
          ? 'Xác nhận giải phóng ghế khi đổi suất'
          : 'Chọn suất chiếu khác'
      }
      footer={
        pendingSwitchShowtimeId ? (
          <>
            <Button type="button" variant="outline" onClick={onClose}>
              Giữ suất hiện tại
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => onConfirmSwitch(pendingSwitchShowtimeId)}
            >
              Giải phóng ghế &amp; đổi suất
            </Button>
          </>
        ) : (
          <Button type="button" variant="outline" onClick={onClose}>
            Đóng
          </Button>
        )
      }
    >
      <div className="space-y-4 text-sm text-muted-foreground">
        {hasActiveHold && (
          <p className="rounded-control bg-status-draft-soft p-3 font-semibold text-status-draft">
            Bạn đang giữ ghế ở suất hiện tại. Đổi suất sẽ tự động giải phóng
            toàn bộ ghế đang giữ.
          </p>
        )}
        {!pendingSwitchShowtimeId && (
          <div className="flex flex-col gap-2">
            {isLoading && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Đang tải danh sách suất chiếu thực tế…
              </p>
            )}
            {errorMessage && (
              <div className="space-y-3 rounded-control bg-destructive-soft p-3 text-sm text-destructive">
                <p className="font-semibold">{errorMessage}</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onRetry}
                >
                  Thử lại
                </Button>
              </div>
            )}
            {options && options.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Hiện chưa có suất chiếu khác đang mở bán.
              </p>
            )}
            {options?.map((option) => (
              <button
                key={option.id}
                type="button"
                data-showtime-id={option.id}
                aria-current={
                  option.id === currentShowtimeId ? 'true' : undefined
                }
                onClick={() => onSelectShowtime(option.id)}
                className={cn(
                  'flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-control border px-4 py-3 text-left motion-safe:transition-colors duration-150',
                  option.id === currentShowtimeId
                    ? 'border-primary bg-accent font-semibold text-accent-foreground'
                    : 'border-field bg-card text-foreground hover:border-primary hover:bg-accent',
                )}
              >
                <span>
                  {option.movieTitle} · {option.cinemaName} · {option.roomName}
                  {option.format ? ` · ${option.format}` : ''}
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {option.startsAtIso
                    ? `${formatDate(option.startsAtIso)} · ${formatTime(option.startsAtIso)}`
                    : 'Đang mở bán'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Dialog>
  );
}
