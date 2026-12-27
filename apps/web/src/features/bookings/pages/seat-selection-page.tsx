import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { SkyBand } from '@/components/sky/sky-band';
import { AGE_RATINGS, type AgeRating } from '@/components/ui/age-rating-badge';
import { Select } from '@/components/ui/select';
import { ticketLabels } from '@skycinema/contracts';
import { formatPrice } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import {
  saveLiveHoldHandoff,
  type LiveHoldCheckoutHandoff,
} from '../bookings-logic';
import { BookingStepper } from '../components/booking-stepper';
import { useSeatMapStream } from '../use-seat-map-stream';
import { BookingSummarySidebar } from '../components/booking-summary-sidebar';
import { SeatMap } from '../components/seat-map';
import {
  ExpiredHoldDialog,
  SwitchShowtimeDialog,
} from '../components/seat-selection-dialogs';
import { ShowtimeInfoHeader } from '../components/showtime-info-header';
import {
  OnlineSalesClosedError,
  SeatConflictError,
  SeatUnavailableError,
  ShowtimeNotFoundError,
  createSeatHold,
  fetchOnSaleShowtimes,
  fetchShowtimeSeatMap,
  releaseSeatHold,
} from '../seat-map-api';
import {
  countSelectedSeatUnits,
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
  isOnlineBookingClosed,
  toggleSeatSelection,
  type SeatHoldSession,
  type ShowtimeSeatMapData,
} from '../seat-map-logic';

const SEAT_MAP_POLL_INTERVAL_MS = 12_000;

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
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { accessToken } = useAuth();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [students, setStudents] = useState<string[]>([]);
  const [ticketCount, setTicketCount] = useState<number | null>(null);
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
  useEffect(() => {
    holdSessionRef.current = holdSession;
  }, [holdSession]);
  const serverClockOffsetMsRef = useRef(0);
  const getServerNowMs = () => Date.now() + serverClockOffsetMsRef.current;

  const stream = useSeatMapStream(showtimeId, showtimeId.trim().length > 0);

  const seatMapQuery = useQuery({
    queryKey: ['showtime-seat-map', showtimeId, Boolean(accessToken)],
    queryFn: ({ signal }) =>
      fetchShowtimeSeatMap(showtimeId, { signal, accessToken }),
    enabled: showtimeId.trim().length > 0,
    refetchInterval: stream.isConnected ? false : SEAT_MAP_POLL_INTERVAL_MS,
    refetchIntervalInBackground: false,
    retry: false,
  });

  const switchShowtimesQuery = useQuery({
    queryKey: ['on-sale-showtimes', seatMapQuery.data?.movieId ?? null],
    queryFn: ({ signal }) =>
      fetchOnSaleShowtimes({
        movieId: seatMapQuery.data?.movieId,
        signal,
      }),
    enabled: isSwitchShowtimeOpen && !pendingSwitchShowtimeId,
    retry: false,
  });

  useEffect(() => {
    syncedHoldIdRef.current = null;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSelectedIds([]);
    setStudents([]);
    setTicketCount(null);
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
        setStudents(serverHold.studentSeatIds ?? []);
        setTicketCount(countSelectedSeatUnits(data.seats, serverHold.seatIds));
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
      setStudents([]);
      setRemainingSeconds(0);
      setHoldSuccessMessage(null);
      setIsExpiredDialogOpen(true);
      return;
    }

    const unavailableSet = new Set(
      data.seats
        .filter(
          (s) =>
            s.status === 'sold' ||
            s.status === 'held_by_other' ||
            s.status === 'unavailable',
        )
        .map((s) => s.id),
    );
    setSelectedIds((prev) => {
      const next = prev.filter((id) => !unavailableSet.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [seatMapQuery.data]);

  const activeSeats = seatMapQuery.data?.seats ?? [];
  const pricedSeats = activeSeats.map((s) =>
    students.includes(s.id)
      ? { ...s, priceVnd: s.studentPriceVnd ?? s.priceVnd }
      : s,
  );
  const activeSeatsRef = useRef(activeSeats);
  useEffect(() => {
    activeSeatsRef.current = activeSeats;
  }, [activeSeats]);

  useEffect(() => {
    if (!holdSession) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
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
        const releasedCodes = activeSeatsRef.current
          .filter((seat) => holdSession.seatIds.includes(seat.id))
          .map((seat) => seat.code);

        syncedHoldIdRef.current = null;
        setExpiredSeatCodes(releasedCodes);
        setHoldSession(null);
        setSelectedIds([]);
        setStudents([]);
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
  }, [holdSession, queryClient, showtimeId, accessToken]);

  const proceedToCheckout = (
    data: ShowtimeSeatMapData,
    session: SeatHoldSession,
  ) => {
    const heldSet = new Set(session.seatIds);
    const heldSeats = pricedSeats.filter((seat) => heldSet.has(seat.id));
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
        isStudent: students.includes(seat.id),
        priceVnd: seat.priceVnd,
      })),
      ticketSubtotalVnd: session.subtotalVnd,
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
    if (ticketCount === null) {
      setSelectionError('Vui lòng chọn số vé trước khi chọn ghế.');
      return;
    }
    setSelectionError(null);
    setHoldSuccessMessage(null);
    const result = toggleSeatSelection(activeSeats, selectedIds, seatId);
    if (result.error) {
      setSelectionError(result.error);
      return;
    }
    setSelectedIds(result.nextSelectedIds);
    setStudents((prev) =>
      prev.filter((id) => result.nextSelectedIds.includes(id)),
    );
  };

  const handleRefreshMap = async () => {
    setConflictMessage(null);
    setSelectionError(null);
    await queryClient.invalidateQueries({
      queryKey: ['showtime-seat-map', showtimeId],
    });
  };

  const handleHoldAndContinue = async () => {
    if (
      selectedIds.length === 0 ||
      ticketCount === null ||
      countSelectedSeatUnits(activeSeats, selectedIds) !== ticketCount ||
      isSubmitting ||
      seatMapQuery.isError
    )
      return;

    const currentData = seatMapQuery.data;
    if (
      holdSession &&
      remainingSeconds > 0 &&
      currentData &&
      holdSession.seatIds.length === selectedIds.length &&
      holdSession.seatIds.every(
        (id) =>
          selectedIds.includes(id) &&
          students.includes(id) ===
            (holdSession.studentSeatIds ?? []).includes(id),
      )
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
        expectedTicketCount: ticketCount,
        studentSeatIds: students.filter((id) => selectedIds.includes(id)),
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
      } else if (
        error instanceof OnlineSalesClosedError ||
        error instanceof SeatUnavailableError
      ) {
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
      setStudents([]);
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
      setStudents([]);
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
    // eslint-disable-next-line react-hooks/refs
    isOnlineBookingClosed(data.startsAtIso, getServerNowMs());
  const availabilityStale = seatMapQuery.isError;
  const normalizedAgeRating = normalizeAgeRating(data.ageRating);

  return (
    <>
      <title>Chọn ghế · {data.movieTitle} · SkyCinema</title>
      <SkyBand title="Chọn ghế" />

      <div className="page-container grid grid-cols-1 gap-6 pt-6 pb-28 md:gap-8 md:pt-8 lg:pb-12">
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

        <section
          aria-labelledby="ticket-count-heading"
          className="rounded-panel border border-border bg-card p-5 shadow-panel"
        >
          <div className="mb-3">
            <h2
              id="ticket-count-heading"
              className="text-base font-semibold text-foreground"
            >
              Bạn cần bao nhiêu vé?
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Chọn số vé trước, sau đó chọn ghế có tổng sức chứa tương ứng. Ghế
              đôi được tính là 2 vé.
            </p>
          </div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
            {Array.from({ length: 8 }, (_, index) => index + 1).map((count) => (
              <Button
                key={count}
                type="button"
                variant={ticketCount === count ? 'default' : 'outline'}
                aria-pressed={ticketCount === count}
                disabled={
                  Boolean(holdSession) ||
                  isSubmitting ||
                  salesClosed ||
                  availabilityStale
                }
                onClick={() => {
                  if (
                    ticketCount === count ||
                    holdSession ||
                    isSubmitting ||
                    salesClosed ||
                    availabilityStale
                  ) {
                    return;
                  }
                  setTicketCount(count);
                  setSelectedIds([]);
                  setStudents([]);
                  setSelectionError(null);
                  setHoldSuccessMessage(null);
                }}
              >
                {count}
              </Button>
            ))}
          </div>
          {holdSession && (
            <p className="mt-2 text-sm text-muted-foreground">
              Đang giữ ghế — hãy hủy giữ ghế nếu muốn đổi số lượng vé.
            </p>
          )}
          {ticketCount !== null && (
            <p className="mt-3 text-sm font-medium text-muted-foreground">
              Đã chọn {countSelectedSeatUnits(activeSeats, selectedIds)}/
              {ticketCount} chỗ.
            </p>
          )}
        </section>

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

        <ShowtimeInfoHeader
          data={data}
          ageRating={normalizedAgeRating}
          onOpenSwitchShowtime={() => {
            setPendingSwitchShowtimeId(null);
            setIsSwitchShowtimeOpen(true);
          }}
        />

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
              <span>Tiếp tục Combo &amp; thông tin</span>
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
              disabled={
                salesClosed || availabilityStale || ticketCount === null
              }
              conflictMessage={conflictMessage}
              onToggleSeat={handleToggleSeat}
              onRefreshMap={() => void handleRefreshMap()}
            />
            {selectedIds.length > 0 && (
              <fieldset className="grid min-w-0 gap-3 rounded-panel border border-border bg-card p-4">
                <legend className="px-2 font-semibold">Loại vé</legend>
                {activeSeats
                  .filter((s) => selectedIds.includes(s.id))
                  .map((s) => {
                    const pair = s.seatCount === 2;
                    return (
                      <label
                        key={s.id}
                        className="grid min-w-0 items-center gap-2 text-sm sm:grid-cols-[8rem_1fr]"
                      >
                        <span className="font-semibold">Ghế {s.code}</span>
                        <Select
                          aria-label={'Loại vé ' + s.code}
                          value={students.includes(s.id) ? 'student' : 'adult'}
                          disabled={
                            isSubmitting ||
                            salesClosed ||
                            availabilityStale ||
                            !!holdSession
                          }
                          onChange={(e) =>
                            setStudents(
                              e.target.value === 'student'
                                ? [...students, s.id]
                                : students.filter((id) => id !== s.id),
                            )
                          }
                        >
                          <option value="adult">
                            {pair
                              ? ticketLabels.adultCouple
                              : ticketLabels.adult}{' '}
                            · {formatPrice(s.priceVnd)}
                          </option>
                          <option value="student">
                            {pair
                              ? ticketLabels.studentCouple
                              : ticketLabels.student}{' '}
                            · {formatPrice(s.studentPriceVnd ?? s.priceVnd)}
                          </option>
                        </Select>
                      </label>
                    );
                  })}
                <p className="text-sm text-muted-foreground">
                  {holdSession
                    ? 'Nhả ghế để đổi loại vé.'
                    : 'Giá vé đôi áp dụng cho cả hai chỗ.'}
                </p>
              </fieldset>
            )}
          </div>

          <BookingSummarySidebar
            studentSeatIds={students}
            seats={pricedSeats}
            selectedIds={selectedIds}
            holdSession={holdSession}
            remainingSeconds={remainingSeconds}
            isSubmitting={isSubmitting}
            isSalesClosed={salesClosed}
            availabilityStale={availabilityStale}
            ticketCount={ticketCount}
            selectionError={selectionError}
            onRemoveSeat={handleToggleSeat}
            onHoldAndContinue={() => void handleHoldAndContinue()}
            onReleaseHold={() => void handleReleaseHold()}
          />
        </div>

        <ExpiredHoldDialog
          open={isExpiredDialogOpen}
          expiredSeatCodes={expiredSeatCodes}
          onClose={() => setIsExpiredDialogOpen(false)}
          onRefreshMap={() => void handleRefreshMap()}
        />

        <SwitchShowtimeDialog
          open={isSwitchShowtimeOpen}
          currentShowtimeId={showtimeId}
          hasActiveHold={Boolean(holdSession)}
          pendingSwitchShowtimeId={pendingSwitchShowtimeId}
          options={switchShowtimesQuery.data}
          isLoading={switchShowtimesQuery.isPending}
          errorMessage={
            switchShowtimesQuery.isError
              ? switchShowtimesQuery.error instanceof Error
                ? switchShowtimesQuery.error.message
                : 'Không thể tải danh sách suất chiếu.'
              : null
          }
          onClose={() => {
            setPendingSwitchShowtimeId(null);
            setIsSwitchShowtimeOpen(false);
          }}
          onRetry={() => void switchShowtimesQuery.refetch()}
          onSelectShowtime={requestSwitchShowtime}
          onConfirmSwitch={(targetId) =>
            void handleConfirmSwitchShowtime(targetId)
          }
        />
      </div>
    </>
  );
}
