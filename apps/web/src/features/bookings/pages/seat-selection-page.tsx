import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { BookingStepper } from '../components/booking-stepper';
import { BookingSummarySidebar } from '../components/booking-summary-sidebar';
import { SeatMap } from '../components/seat-map';
import {
  OnlineSalesClosedError,
  SeatConflictError,
  ShowtimeNotFoundError,
  createSeatHold,
  fetchShowtimeSeatMap,
  releaseSeatHold,
} from '../seat-map-api';
import {
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
  formatShowtimeDateTime,
  isOnlineBookingClosed,
  toggleSeatSelection,
  type SeatHoldSession,
} from '../seat-map-logic';

const SEAT_MAP_POLL_INTERVAL_MS = 12_000;

interface ShowtimeSwitchOption {
  showtimeId: string;
  label: string;
  roomName: string;
  timeLabel: string;
}

const SHOWTIME_SWITCH_OPTIONS: readonly ShowtimeSwitchOption[] = [
  {
    showtimeId: 'demo-showtime-01',
    label: 'Đào, Phở và Piano · SkyCinema Nguyễn Trãi',
    roomName: 'Phòng 03',
    timeLabel: '19:30',
  },
  {
    showtimeId: 'demo-showtime-02',
    label: 'Mai · SkyCinema Nguyễn Trãi',
    roomName: 'Phòng 02',
    timeLabel: '21:45',
  },
  {
    showtimeId: 'demo-showtime-closed',
    label: 'Suất sắp chiếu (< 15 phút)',
    roomName: 'Phòng 01',
    timeLabel: 'Ngừng bán online',
  },
];

export default function SeatSelectionPage() {
  const { showtimeId = 'demo-showtime-01' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [holdSession, setHoldSession] = useState<SeatHoldSession | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [holdSuccessMessage, setHoldSuccessMessage] = useState<string | null>(
    null,
  );
  const [expiredSeatCodes, setExpiredSeatCodes] = useState<string[]>([]);
  const [isExpiredDialogOpen, setIsExpiredDialogOpen] = useState(false);
  const [isSwitchShowtimeOpen, setIsSwitchShowtimeOpen] = useState(false);

  const syncedHoldIdRef = useRef<string | null>(null);
  const holdSessionRef = useRef<SeatHoldSession | null>(null);
  holdSessionRef.current = holdSession;
  const serverClockOffsetMsRef = useRef(0);
  const getServerNowMs = () => Date.now() + serverClockOffsetMsRef.current;

  const seatMapQuery = useQuery({
    queryKey: ['showtime-seat-map', showtimeId],
    queryFn: ({ signal }) => fetchShowtimeSeatMap(showtimeId, { signal }),
    refetchInterval: SEAT_MAP_POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });

  useEffect(() => {
    syncedHoldIdRef.current = null;
    setSelectedIds([]);
    setHoldSession(null);
    setRemainingSeconds(0);
    setSelectionError(null);
    setConflictMessage(null);
    setHoldSuccessMessage(null);
    setIsExpiredDialogOpen(false);
  }, [showtimeId]);

  useEffect(() => {
    const data = seatMapQuery.data;
    if (!data) return;

    if (data.serverNowIso) {
      serverClockOffsetMsRef.current = computeServerClockOffsetMs(
        data.serverNowIso,
        Date.now(),
      );
    }

    const serverHold = data.activeHold;
    if (serverHold) {
      if (serverHold.holdId !== syncedHoldIdRef.current) {
        syncedHoldIdRef.current = serverHold.holdId;
        setHoldSession(serverHold);
        setSelectedIds(serverHold.seatIds);
        setRemainingSeconds(
          computeRemainingHoldSeconds(
            serverHold.expiresAtIso,
            getServerNowMs(),
          ),
        );
      }
      return;
    }

    const activeLocalHold = holdSessionRef.current;
    if (syncedHoldIdRef.current !== null && activeLocalHold) {
      syncedHoldIdRef.current = null;
      const releasedCodes = data.seats
        .filter((seat) => activeLocalHold.seatIds.includes(seat.id))
        .map((seat) => seat.code);
      setExpiredSeatCodes(releasedCodes);
      setHoldSession(null);
      setSelectedIds([]);
      setRemainingSeconds(0);
      setHoldSuccessMessage(null);
      setIsExpiredDialogOpen(true);
      return;
    }

    // Remove locally selected seats that became unavailable due to other users
    const unavailableSet = new Set(
      data.seats
        .filter((s) => s.status === 'sold' || s.status === 'held_by_other')
        .map((s) => s.id),
    );
    setSelectedIds((prev) => {
      const next = prev.filter((id) => !unavailableSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [seatMapQuery.data]);

  const activeSeats = seatMapQuery.data?.seats ?? [];

  useEffect(() => {
    if (!holdSession) {
      setRemainingSeconds(0);
      return;
    }

    const updateTimer = () => {
      const nextRemaining = computeRemainingHoldSeconds(
        holdSession.expiresAtIso,
        getServerNowMs(),
      );
      setRemainingSeconds(nextRemaining);

      if (nextRemaining <= 0) {
        const releasedCodes = activeSeats
          .filter((seat) => holdSession.seatIds.includes(seat.id))
          .map((seat) => seat.code);

        syncedHoldIdRef.current = null;
        setExpiredSeatCodes(releasedCodes);
        setHoldSession(null);
        setSelectedIds([]);
        setHoldSuccessMessage(null);
        setIsExpiredDialogOpen(true);
        void releaseSeatHold(holdSession.holdId).catch(() => undefined);
        void queryClient.invalidateQueries({
          queryKey: ['showtime-seat-map', showtimeId],
        });
      }
    };

    updateTimer();
    const intervalId = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(intervalId);
  }, [holdSession, activeSeats, queryClient, showtimeId]);

  const handleToggleSeat = (seatId: string) => {
    setSelectionError(null);
    setHoldSuccessMessage(null);
    const result = toggleSeatSelection(activeSeats, selectedIds, seatId);
    if (result.error) {
      setSelectionError(result.error);
      return;
    }
    setSelectedIds(result.nextSelectedIds);
  };

  const handleRefreshMap = async () => {
    setConflictMessage(null);
    setSelectionError(null);
    await queryClient.invalidateQueries({
      queryKey: ['showtime-seat-map', showtimeId],
    });
  };

  const handleHoldAndContinue = async () => {
    if (selectedIds.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setSelectionError(null);
    setConflictMessage(null);
    setHoldSuccessMessage(null);

    try {
      const session = await createSeatHold(showtimeId, selectedIds);
      if (session.serverNowIso) {
        serverClockOffsetMsRef.current = computeServerClockOffsetMs(
          session.serverNowIso,
          Date.now(),
        );
      }
      syncedHoldIdRef.current = session.holdId;
      setHoldSession(session);
      setSelectedIds(session.seatIds);
      setRemainingSeconds(
        computeRemainingHoldSeconds(session.expiresAtIso, getServerNowMs()),
      );
      const seatCodes = activeSeats
        .filter((seat) => session.seatIds.includes(seat.id))
        .map((seat) => seat.code)
        .join(', ');
      setHoldSuccessMessage(
        `Đã giữ ghế ${seatCodes} với thời hạn từ máy chủ (mã giữ ghế ${session.holdId}).`,
      );
      await queryClient.invalidateQueries({
        queryKey: ['showtime-seat-map', showtimeId],
      });
    } catch (error) {
      if (error instanceof SeatConflictError) {
        setConflictMessage(error.message);
        if (error.conflictSeatIds.length > 0) {
          const conflictIdSet = new Set(error.conflictSeatIds);
          setSelectedIds((prev) => prev.filter((id) => !conflictIdSet.has(id)));
        }
        await queryClient.invalidateQueries({
          queryKey: ['showtime-seat-map', showtimeId],
        });
      } else if (error instanceof OnlineSalesClosedError) {
        setSelectionError(error.message);
        await queryClient.invalidateQueries({
          queryKey: ['showtime-seat-map', showtimeId],
        });
      } else if (error instanceof Error) {
        setSelectionError(error.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReleaseHold = async () => {
    setSelectionError(null);
    if (!holdSession) {
      setSelectedIds([]);
      setHoldSuccessMessage(null);
      return;
    }

    setIsSubmitting(true);
    try {
      await releaseSeatHold(holdSession.holdId);
      syncedHoldIdRef.current = null;
      setHoldSession(null);
      setRemainingSeconds(0);
      setSelectedIds([]);
      setHoldSuccessMessage(null);
      await queryClient.invalidateQueries({
        queryKey: ['showtime-seat-map', showtimeId],
      });
    } catch (error) {
      if (error instanceof Error) {
        setSelectionError(error.message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSwitchShowtime = async (targetShowtimeId: string) => {
    if (holdSession) {
      await releaseSeatHold(holdSession.holdId).catch(() => undefined);
      syncedHoldIdRef.current = null;
      setHoldSession(null);
    }
    setIsSwitchShowtimeOpen(false);
    navigate(`/showtimes/${targetShowtimeId}/seats`);
  };

  if (seatMapQuery.isPending) {
    return (
      <div className="space-y-5 py-6" role="status">
        <p className="text-sm font-semibold text-primary">
          Đang tải sơ đồ ghế…
        </p>
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="h-96 flex-1 animate-pulse rounded-2xl border border-border bg-card" />
          <div className="h-80 w-full animate-pulse rounded-2xl border border-border bg-card lg:w-[360px]" />
        </div>
      </div>
    );
  }

  if (seatMapQuery.isError) {
    const isNotFound = seatMapQuery.error instanceof ShowtimeNotFoundError;
    return (
      <section className="mx-auto my-8 max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-bold leading-snug text-foreground">
          {isNotFound ? 'Không tìm thấy suất chiếu' : 'Không thể tải sơ đồ ghế'}
        </h1>
        <p className="text-base text-muted-foreground">
          {seatMapQuery.error instanceof Error
            ? seatMapQuery.error.message
            : 'Đã xảy ra lỗi khi tải dữ liệu suất chiếu.'}
        </p>
        <div className="flex flex-wrap gap-3">
          {isNotFound ? (
            <Button asChild>
              <Link to="/showtimes/demo-showtime-01/seats">
                Mở suất chiếu khả dụng
              </Link>
            </Button>
          ) : (
            <Button type="button" onClick={() => void handleRefreshMap()}>
              Thử lại
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to="/movies">Về danh sách phim</Link>
          </Button>
        </div>
      </section>
    );
  }

  const data = seatMapQuery.data;
  if (!data || data.seats.length === 0) {
    return (
      <section className="mx-auto my-8 max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-bold leading-snug text-foreground">
          Suất chiếu chưa có sơ đồ ghế
        </h1>
        <p className="text-base text-muted-foreground">
          Hiện chưa có dữ liệu ghế cho suất chiếu này. Vui lòng thử làm mới hoặc
          chọn suất khác.
        </p>
        <Button type="button" onClick={() => void handleRefreshMap()}>
          Làm mới sơ đồ
        </Button>
      </section>
    );
  }

  const { date, time } = formatShowtimeDateTime(data.startsAtIso);
  const salesClosed =
    data.onlineBookingClosed ||
    isOnlineBookingClosed(data.startsAtIso, getServerNowMs());

  return (
    <div className="sky-page-enter space-y-6 py-6 pb-28 lg:pb-10">
      <BookingStepper activeStep={1} />

      {/* Thông tin suất chiếu */}
      <section
        aria-label="Thông tin suất chiếu"
        className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card px-5 py-5 md:flex-row md:items-center"
      >
        <div className="space-y-2">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-[32px]">
            {data.movieTitle}
          </h1>

          <p className="text-sm font-medium text-muted-foreground">
            {data.ageRating} · {data.formatLabel}
            {data.layoutSource === 'cinemas_api'
              ? ' · Nguồn sơ đồ Rạp'
              : ' · Sơ đồ đồng bộ nội bộ'}
          </p>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>
                {data.cinemaName} · {data.roomName}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
              <Calendar className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>
                {date} · {time}
              </span>
            </span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() => setIsSwitchShowtimeOpen(true)}
          className="shrink-0 gap-2 self-start md:self-center"
        >
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
          <span>Đổi suất</span>
        </Button>
      </section>

      {/* Cảnh báo ngừng bán trước giờ chiếu 15 phút */}
      {salesClosed && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0"
            aria-hidden="true"
          />
          <p className="text-red-800">
            Suất chiếu này đã ngừng bán vé online (trong vòng 15 phút trước giờ
            chiếu). Vui lòng bấm Đổi suất để chọn suất khác.
          </p>
        </div>
      )}

      {/* Phản hồi giữ ghế thành công từ Core API */}
      {holdSuccessMessage && (
        <div
          role="status"
          className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-700/30 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 sm:mt-0"
              aria-hidden="true"
            />
            <p className="text-emerald-900">{holdSuccessMessage}</p>
          </div>
          <span className="shrink-0 rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
            Đã giữ trên máy chủ · Thanh toán ở Tuần 2
          </span>
        </div>
      )}

      {/* Bố cục 2 cột chính: SeatMap (trái) + Tóm tắt giữ ghế (phải) */}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1 space-y-4">
          <SeatMap
            rows={data.rows}
            seats={activeSeats}
            selectedIds={selectedIds}
            heldIds={holdSession?.seatIds ?? []}
            disabled={salesClosed}
            conflictMessage={conflictMessage}
            onToggleSeat={handleToggleSeat}
            onRefreshMap={() => void handleRefreshMap()}
          />
        </div>

        <BookingSummarySidebar
          seats={activeSeats}
          selectedIds={selectedIds}
          holdSession={holdSession}
          remainingSeconds={remainingSeconds}
          isSubmitting={isSubmitting}
          isSalesClosed={salesClosed}
          selectionError={selectionError}
          onRemoveSeat={handleToggleSeat}
          onHoldAndContinue={() => void handleHoldAndContinue()}
          onReleaseHold={() => void handleReleaseHold()}
        />
      </div>

      {/* Modal hết thời gian giữ ghế */}
      <Dialog
        open={isExpiredDialogOpen}
        onClose={() => setIsExpiredDialogOpen(false)}
        title="Hết thời gian giữ ghế"
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 p-3.5 text-amber-900">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-800"
              aria-hidden="true"
            />
            <p className="text-amber-900">
              Phiên giữ ghế cho{' '}
              <strong>
                {expiredSeatCodes.length > 0
                  ? expiredSeatCodes.join(', ')
                  : 'các ghế đã chọn'}
              </strong>{' '}
              đã hết hạn và được giải phóng. Vui lòng chọn lại ghế còn trống.
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <Button asChild variant="outline">
              <Link to="/movies">Quay lại danh sách phim</Link>
            </Button>
            <Button
              type="button"
              onClick={() => {
                setIsExpiredDialogOpen(false);
                void handleRefreshMap();
              }}
            >
              Chọn lại ghế
            </Button>
          </div>
        </div>
      </Dialog>

      {/* Modal đổi suất chiếu */}
      <Dialog
        open={isSwitchShowtimeOpen}
        onClose={() => setIsSwitchShowtimeOpen(false)}
        title="Chọn suất chiếu khác"
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          {holdSession && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-900">
              Bạn đang giữ ghế ở suất hiện tại. Đổi suất sẽ tự động giải phóng
              ghế đang giữ.
            </p>
          )}
          <div className="flex flex-col gap-2">
            {SHOWTIME_SWITCH_OPTIONS.map((option) => (
              <button
                key={option.showtimeId}
                type="button"
                onClick={() => void handleSwitchShowtime(option.showtimeId)}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-left transition-[background-color,border-color] duration-150 ${
                  option.showtimeId === showtimeId
                    ? 'border-primary bg-accent/50 font-semibold text-sky-950'
                    : 'border-border bg-card text-foreground hover:border-sky-300 hover:bg-sky-50/50'
                }`}
              >
                <span>
                  {option.label} · {option.roomName}
                </span>
                <span className="text-sm text-muted-foreground tabular-nums">
                  {option.timeLabel}
                </span>
              </button>
            ))}
          </div>
          <div className="flex justify-end pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsSwitchShowtimeOpen(false)}
            >
              Đóng
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
