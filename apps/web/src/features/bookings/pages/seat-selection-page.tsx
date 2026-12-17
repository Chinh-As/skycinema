import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Calendar,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { SkyBand } from '@/components/sky/sky-band';
import {
  AGE_RATINGS,
  AgeRatingBadge,
  type AgeRating,
} from '@/components/ui/age-rating-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import { formatDate, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  saveLiveHoldHandoff,
  type LiveHoldCheckoutHandoff,
} from '../bookings-logic';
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
  calculateSeatsSubtotalVnd,
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
  isOnlineBookingClosed,
  toggleSeatSelection,
  type SeatHoldSession,
  type ShowtimeSeatMapData,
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

function normalizeAgeRating(rating: string): AgeRating {
  return (AGE_RATINGS as readonly string[]).includes(rating)
    ? (rating as AgeRating)
    : 'P';
}

function toContractSeatType(
  type: 'standard' | 'vip' | 'couple',
): 'STANDARD' | 'VIP' | 'COUPLE' {
  switch (type) {
    case 'vip':
      return 'VIP';
    case 'couple':
      return 'COUPLE';
    default:
      return 'STANDARD';
  }
}

export default function SeatSelectionPage() {
  const { showtimeId = 'demo-showtime-01' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { accessToken } = useAuth();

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
  const [pendingSwitchShowtimeId, setPendingSwitchShowtimeId] = useState<
    string | null
  >(null);

  const syncedHoldIdRef = useRef<string | null>(null);
  const holdSessionRef = useRef<SeatHoldSession | null>(null);
  holdSessionRef.current = holdSession;
  const serverClockOffsetMsRef = useRef(0);
  const getServerNowMs = () => Date.now() + serverClockOffsetMsRef.current;

  const seatMapQuery = useQuery({
    queryKey: ['showtime-seat-map', showtimeId, Boolean(accessToken)],
    queryFn: ({ signal }) =>
      fetchShowtimeSeatMap(showtimeId, { signal, accessToken }),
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
    setPendingSwitchShowtimeId(null);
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
        void releaseSeatHold(holdSession.holdId, { accessToken }).catch(
          () => undefined,
        );
        void queryClient.invalidateQueries({
          queryKey: ['showtime-seat-map', showtimeId],
        });
      }
    };

    updateTimer();
    const intervalId = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(intervalId);
  }, [holdSession, activeSeats, queryClient, showtimeId]);

  const proceedToCheckout = (
    data: ShowtimeSeatMapData,
    session: SeatHoldSession,
  ) => {
    const heldSet = new Set(session.seatIds);
    const heldSeats = data.seats.filter((seat) => heldSet.has(seat.id));
    const handoff: LiveHoldCheckoutHandoff = {
      holdId: session.holdId,
      showtimeId: data.showtimeId,
      cinemaId: data.cinemaId,
      movieTitle: data.movieTitle,
      ageRating: normalizeAgeRating(data.ageRating),
      format: data.formatLabel,
      cinemaName: data.cinemaName,
      roomName: data.roomName,
      startsAtIso: data.startsAtIso,
      seats: heldSeats.map((seat) => ({
        id: seat.id,
        code: seat.code,
        seatType: toContractSeatType(seat.type),
        priceVnd: seat.priceVnd,
      })),
      ticketSubtotalVnd: calculateSeatsSubtotalVnd(data.seats, session.seatIds),
      expiresAtIso: session.expiresAtIso,
      serverTimeOffsetMs: serverClockOffsetMsRef.current,
      source: 'live-hold',
    };

    saveLiveHoldHandoff(handoff);
    navigate(`/checkout/${encodeURIComponent(session.holdId)}`, {
      state: { liveHoldHandoff: handoff },
    });
  };

  const handleToggleSeat = (seatId: string) => {
    if (seatMapQuery.isError) return;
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
    if (selectedIds.length === 0 || isSubmitting || seatMapQuery.isError)
      return;

    const currentData = seatMapQuery.data;
    if (
      holdSession &&
      remainingSeconds > 0 &&
      currentData &&
      holdSession.seatIds.length === selectedIds.length &&
      holdSession.seatIds.every((id) => selectedIds.includes(id))
    ) {
      proceedToCheckout(currentData, holdSession);
      return;
    }

    setIsSubmitting(true);
    setSelectionError(null);
    setConflictMessage(null);
    setHoldSuccessMessage(null);

    try {
      const session = await createSeatHold(showtimeId, selectedIds, {
        accessToken,
      });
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
      await releaseSeatHold(holdSession.holdId, { accessToken });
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

  const requestSwitchShowtime = (targetShowtimeId: string) => {
    if (targetShowtimeId === showtimeId) {
      setIsSwitchShowtimeOpen(false);
      return;
    }
    if (holdSession && remainingSeconds > 0) {
      setPendingSwitchShowtimeId(targetShowtimeId);
      setIsSwitchShowtimeOpen(true);
      return;
    }
    setIsSwitchShowtimeOpen(false);
    navigate(`/showtimes/${targetShowtimeId}/seats`);
  };

  const handleConfirmSwitchShowtime = async (targetShowtimeId: string) => {
    if (holdSession) {
      await releaseSeatHold(holdSession.holdId, { accessToken }).catch(
        () => undefined,
      );
      syncedHoldIdRef.current = null;
      setHoldSession(null);
    }
    setPendingSwitchShowtimeId(null);
    setIsSwitchShowtimeOpen(false);
    navigate(`/showtimes/${targetShowtimeId}/seats`);
  };

  if (seatMapQuery.isPending) {
    return (
      <>
        <title>Chọn ghế · SkyCinema</title>
        <SkyBand title="Chọn ghế" />
        <div className="page-container py-6 md:py-8">
          <SkeletonGroup label="Đang tải sơ đồ ghế" className="grid gap-6">
            <Skeleton className="h-24 w-full rounded-panel" />
            <div className="flex flex-col gap-6 lg:flex-row">
              <Skeleton className="h-96 flex-1 rounded-panel" />
              <Skeleton className="h-80 w-full rounded-panel lg:w-[360px]" />
            </div>
          </SkeletonGroup>
        </div>
      </>
    );
  }

  const isNotFoundError = seatMapQuery.error instanceof ShowtimeNotFoundError;
  if (seatMapQuery.isError && (!seatMapQuery.data || isNotFoundError)) {
    const isNotFound = isNotFoundError;
    return (
      <>
        <title>Chọn ghế · SkyCinema</title>
        <SkyBand title="Chọn ghế" />
        <div className="page-container py-8">
          <div className="rounded-panel border border-border bg-card shadow-panel">
            <EmptyState
              variant={isNotFound ? 'not-found' : 'error'}
              headingLevel={2}
              title={
                isNotFound
                  ? 'Không tìm thấy suất chiếu'
                  : 'Không thể tải sơ đồ ghế'
              }
              description={
                seatMapQuery.error instanceof Error
                  ? seatMapQuery.error.message
                  : 'Đã xảy ra lỗi khi tải dữ liệu suất chiếu.'
              }
              action={
                <>
                  {isNotFound ? (
                    <Button asChild>
                      <Link to="/showtimes">Xem lịch chiếu khả dụng</Link>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => void handleRefreshMap()}
                    >
                      Thử lại
                    </Button>
                  )}
                  <Button asChild variant="outline">
                    <Link to="/movies">Về danh sách phim</Link>
                  </Button>
                </>
              }
            />
          </div>
        </div>
      </>
    );
  }

  const data = seatMapQuery.data;
  if (!data || data.seats.length === 0) {
    return (
      <>
        <title>Chọn ghế · SkyCinema</title>
        <SkyBand title="Chọn ghế" />
        <div className="page-container py-8">
          <div className="rounded-panel border border-border bg-card shadow-panel">
            <EmptyState
              variant="empty"
              headingLevel={2}
              title="Suất chiếu chưa có sơ đồ ghế"
              description="Hiện chưa có dữ liệu ghế cho suất chiếu này. Vui lòng thử làm mới hoặc chọn suất khác."
              action={
                <>
                  <Button type="button" onClick={() => void handleRefreshMap()}>
                    Làm mới sơ đồ
                  </Button>
                  <Button asChild variant="outline">
                    <Link to="/showtimes">Quay lại lịch chiếu</Link>
                  </Button>
                </>
              }
            />
          </div>
        </div>
      </>
    );
  }

  const salesClosed =
    data.onlineBookingClosed ||
    isOnlineBookingClosed(data.startsAtIso, getServerNowMs());
  const availabilityStale = seatMapQuery.isError;
  const normalizedAgeRating = normalizeAgeRating(data.ageRating);

  return (
    <>
      <title>Chọn ghế · {data.movieTitle} · SkyCinema</title>
      <SkyBand title="Chọn ghế" />

      <div className="page-container grid gap-6 py-6 pb-28 md:gap-8 md:py-8 lg:pb-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="min-h-11 sm:min-h-9"
          >
            <Link to="/showtimes">
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Quay lại lịch chiếu</span>
            </Link>
          </Button>
          <Button
            asChild
            variant="link"
            size="sm"
            className="min-h-11 sm:min-h-9"
          >
            <Link to="/movies">Danh sách phim</Link>
          </Button>
        </div>

        <BookingStepper activeStep={1} />

        {availabilityStale && (
          <div
            role="status"
            className="flex flex-col justify-between gap-3 rounded-panel border border-status-draft/35 bg-status-draft-soft px-4 py-3 text-sm text-status-draft sm:flex-row sm:items-center"
          >
            <p className="font-semibold">
              Không thể cập nhật sơ đồ ghế. Dữ liệu đang hiển thị có thể đã cũ;
              bạn chưa thể chọn hoặc giữ ghế.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={seatMapQuery.isFetching}
              onClick={() => void seatMapQuery.refetch()}
              className="min-h-11 shrink-0 sm:min-h-9"
            >
              Thử tải lại
            </Button>
          </div>
        )}

        <section
          aria-label="Thông tin suất chiếu"
          className="grid gap-4 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
        >
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <AgeRatingBadge rating={normalizedAgeRating} />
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
                  <MapPin
                    className="size-4 text-highlight"
                    aria-hidden="true"
                  />
                  <span>
                    {data.cinemaName} · {data.roomName}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
                  <Calendar
                    className="size-4 text-highlight"
                    aria-hidden="true"
                  />
                  <span>
                    {formatDate(data.startsAtIso)} ·{' '}
                    {formatTime(data.startsAtIso)}
                  </span>
                </span>
              </div>
            </div>

            {data.layoutSource === 'seeded_fallback' && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPendingSwitchShowtimeId(null);
                  setIsSwitchShowtimeOpen(true);
                }}
                className="shrink-0 self-start md:self-center"
              >
                <ArrowLeftRight className="size-4" aria-hidden="true" />
                <span>Đổi suất khác</span>
              </Button>
            )}
          </div>

          {data.layoutSource === 'seeded_fallback' && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
              <span className="text-sm font-semibold text-muted-foreground">
                Chuyển nhanh suất chiếu:
              </span>
              {SHOWTIME_SWITCH_OPTIONS.map((option) => {
                const isCurrent = option.showtimeId === showtimeId;
                return (
                  <button
                    key={option.showtimeId}
                    type="button"
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={() => requestSwitchShowtime(option.showtimeId)}
                    className={cn(
                      'inline-flex min-h-11 items-center gap-2 rounded-control border px-3 text-sm font-semibold tabular-nums motion-safe:transition-colors duration-150',
                      isCurrent
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-field bg-card text-foreground hover:border-primary hover:bg-accent',
                    )}
                  >
                    <span>{option.timeLabel}</span>
                    <span
                      className={cn(
                        'text-xs',
                        isCurrent
                          ? 'text-primary-foreground/85'
                          : 'text-muted-foreground',
                      )}
                    >
                      {option.roomName}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {salesClosed && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-panel border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive"
          >
            <AlertTriangle
              className="mt-0.5 size-5 shrink-0"
              aria-hidden="true"
            />
            <p>
              Suất chiếu này đã ngừng bán vé online (trong vòng 15 phút trước
              giờ chiếu). Vui lòng chọn suất khác phía trên.
            </p>
          </div>
        )}

        {holdSuccessMessage && holdSession && (
          <div
            role="status"
            className="flex flex-col justify-between gap-3 rounded-panel border border-status-active/30 bg-success-soft px-4 py-3.5 text-sm text-success sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2.5 sm:items-center">
              <CheckCircle2
                className="mt-0.5 size-5 shrink-0 sm:mt-0"
                aria-hidden="true"
              />
              <p className="font-semibold">{holdSuccessMessage}</p>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={availabilityStale}
              onClick={() => proceedToCheckout(data, holdSession)}
              className="min-h-11 shrink-0 sm:min-h-9"
            >
              <span>Tiếp tục Combo & thông tin</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 space-y-4">
            <SeatMap
              rows={data.rows}
              seats={activeSeats}
              selectedIds={selectedIds}
              heldIds={holdSession?.seatIds ?? []}
              disabled={salesClosed || availabilityStale}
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
            availabilityStale={availabilityStale}
            selectionError={selectionError}
            onRemoveSeat={handleToggleSeat}
            onHoldAndContinue={() => void handleHoldAndContinue()}
            onReleaseHold={() => void handleReleaseHold()}
          />
        </div>

        <Dialog
          open={isExpiredDialogOpen}
          onClose={() => setIsExpiredDialogOpen(false)}
          title="Hết thời gian giữ ghế"
          footer={
            <>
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
            </>
          }
        >
          <div className="flex items-start gap-2.5 rounded-control bg-status-draft-soft p-3.5 text-sm text-status-draft">
            <AlertTriangle
              className="mt-0.5 size-5 shrink-0"
              aria-hidden="true"
            />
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

        <Dialog
          open={isSwitchShowtimeOpen}
          onClose={() => {
            setPendingSwitchShowtimeId(null);
            setIsSwitchShowtimeOpen(false);
          }}
          title={
            pendingSwitchShowtimeId
              ? 'Xác nhận giải phóng ghế khi đổi suất'
              : 'Chọn suất chiếu khác'
          }
          footer={
            pendingSwitchShowtimeId ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setPendingSwitchShowtimeId(null);
                    setIsSwitchShowtimeOpen(false);
                  }}
                >
                  Giữ suất hiện tại
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  onClick={() =>
                    void handleConfirmSwitchShowtime(pendingSwitchShowtimeId)
                  }
                >
                  Giải phóng ghế & đổi suất
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsSwitchShowtimeOpen(false)}
              >
                Đóng
              </Button>
            )
          }
        >
          <div className="space-y-4 text-sm text-muted-foreground">
            {holdSession && (
              <p className="rounded-control bg-status-draft-soft p-3 font-semibold text-status-draft">
                Bạn đang giữ ghế ở suất hiện tại. Đổi suất sẽ tự động giải phóng
                toàn bộ ghế đang giữ.
              </p>
            )}
            {!pendingSwitchShowtimeId && (
              <div className="flex flex-col gap-2">
                {SHOWTIME_SWITCH_OPTIONS.map((option) => (
                  <button
                    key={option.showtimeId}
                    type="button"
                    onClick={() =>
                      void handleConfirmSwitchShowtime(option.showtimeId)
                    }
                    className={cn(
                      'flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-control border px-4 py-3 text-left motion-safe:transition-colors duration-150',
                      option.showtimeId === showtimeId
                        ? 'border-primary bg-accent font-semibold text-accent-foreground'
                        : 'border-field bg-card text-foreground hover:border-primary hover:bg-accent',
                    )}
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
            )}
          </div>
        </Dialog>
      </div>
    </>
  );
}
