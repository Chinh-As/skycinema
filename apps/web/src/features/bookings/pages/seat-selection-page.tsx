import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { SkyBand } from '@/components/sky/sky-band';
import { AGE_RATINGS, type AgeRating } from '@/components/ui/age-rating-badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/auth-context';
import {
  clearLiveHoldHandoff,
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
import { TicketTypeSelector } from '../components/ticket-type-selector';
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
  EMPTY_TICKET_QUANTITIES,
  assignStudentSeatIds,
  buildTicketTypeOptions,
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
  countRequestedTicketUnits,
  countSelectedSeatsByGroup,
  doesSelectionMatchQuantities,
  isOnlineBookingClosed,
  quantitiesFromSelectedSeats,
  seatUnitPriceVnd,
  toggleSeatSelection,
  trimSelectedSeatsToQuantities,
  type SeatHoldSession,
  type ShowtimeSeatMapData,
  type TicketCategory,
  type TicketQuantities,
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
  const [ticketQuantities, setTicketQuantities] = useState<TicketQuantities>(
    EMPTY_TICKET_QUANTITIES,
  );
  const [holdSession, setHoldSession] = useState<SeatHoldSession | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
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
    staleTime: 0,
    refetchOnMount: 'always',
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
    setTicketQuantities(EMPTY_TICKET_QUANTITIES);
    setHoldSession(null);
    setRemainingSeconds(0);
    setSelectionError(null);
    setConflictMessage(null);
    setIsExpiredDialogOpen(false);
    setPendingSwitchShowtimeId(null);
  }, [showtimeId]);

  useEffect(() => {
    const data = seatMapQuery.data;
    if (!data || seatMapQuery.isPlaceholderData) return;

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
        setTicketQuantities(
          quantitiesFromSelectedSeats(
            data.seats,
            serverHold.seatIds,
            serverHold.studentSeatIds,
          ),
        );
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
      clearLiveHoldHandoff(activeLocalHold.holdId);
      setExpiredSeatCodes(releasedCodes);
      setHoldSession(null);
      setSelectedIds([]);
      setTicketQuantities(EMPTY_TICKET_QUANTITIES);
      setRemainingSeconds(0);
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
  }, [seatMapQuery.data, seatMapQuery.isPlaceholderData]);

  const activeSeats = seatMapQuery.data?.seats ?? [];
  const selectionMatchesHold =
    holdSession !== null &&
    holdSession.seatIds.length === selectedIds.length &&
    holdSession.seatIds.every((id) => selectedIds.includes(id));
  const activeStudentSeatIds = selectionMatchesHold
    ? (holdSession.studentSeatIds ?? [])
    : assignStudentSeatIds(activeSeats, selectedIds, ticketQuantities);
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
        clearLiveHoldHandoff(holdSession.holdId);
        setExpiredSeatCodes(releasedCodes);
        setHoldSession(null);
        setSelectedIds([]);
        setTicketQuantities(EMPTY_TICKET_QUANTITIES);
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
    const heldSeats = activeSeats.filter((seat) => heldSet.has(seat.id));
    const studentSet = new Set(session.studentSeatIds ?? []);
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
        isStudent: studentSet.has(seat.id),
        priceVnd: seatUnitPriceVnd(seat, studentSet.has(seat.id)),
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

  const requestedTicketUnits = countRequestedTicketUnits(ticketQuantities);

  const handleChangeTicketQuantity = (
    category: TicketCategory,
    nextQuantity: number,
  ) => {
    if (holdSession || isSubmitting || seatMapQuery.isError) return;
    const nextQuantities: TicketQuantities = {
      ...ticketQuantities,
      [category]: nextQuantity,
    };
    setTicketQuantities(nextQuantities);
    setSelectedIds((prev) =>
      trimSelectedSeatsToQuantities(activeSeats, prev, nextQuantities),
    );
    setSelectionError(null);
  };

  const handleToggleSeat = (seatId: string) => {
    if (seatMapQuery.isError) return;
    if (requestedTicketUnits <= 0) {
      setSelectionError(
        'Vui lòng chọn loại và số lượng vé trước khi chọn ghế.',
      );
      return;
    }
    setSelectionError(null);
    const result = toggleSeatSelection(
      activeSeats,
      selectedIds,
      seatId,
      ticketQuantities,
    );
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
    if (
      selectedIds.length === 0 ||
      !doesSelectionMatchQuantities(
        activeSeats,
        selectedIds,
        ticketQuantities,
      ) ||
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
          activeStudentSeatIds.includes(id) ===
            (holdSession.studentSeatIds ?? []).includes(id),
      )
    ) {
      proceedToCheckout(currentData, holdSession);
      return;
    }

    setIsSubmitting(true);
    setSelectionError(null);
    setConflictMessage(null);

    try {
      const session = await createSeatHold(showtimeId, selectedIds, {
        accessToken,
        expectedTicketCount: requestedTicketUnits,
        studentSeatIds: activeStudentSeatIds,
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
      void queryClient.invalidateQueries({
        queryKey: ['showtime-seat-map', showtimeId],
      });
      if (currentData) {
        proceedToCheckout(currentData, session);
      }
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
      return;
    }

    setIsSubmitting(true);
    try {
      await releaseSeatHold(holdSession.holdId, { accessToken });
      clearLiveHoldHandoff(holdSession.holdId);
      syncedHoldIdRef.current = null;
      setHoldSession(null);
      setRemainingSeconds(0);
      setSelectedIds([]);
      setTicketQuantities(EMPTY_TICKET_QUANTITIES);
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

        <TicketTypeSelector
          options={buildTicketTypeOptions(activeSeats)}
          quantities={ticketQuantities}
          selectedByGroup={countSelectedSeatsByGroup(activeSeats, selectedIds)}
          disabled={
            Boolean(holdSession) ||
            isSubmitting ||
            salesClosed ||
            availabilityStale
          }
          isHolding={Boolean(holdSession)}
          onChangeQuantity={handleChangeTicketQuantity}
        />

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

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 space-y-4">
            <SeatMap
              rows={data.rows}
              seats={activeSeats}
              selectedIds={selectedIds}
              heldIds={holdSession?.seatIds ?? []}
              disabled={
                salesClosed || availabilityStale || requestedTicketUnits <= 0
              }
              conflictMessage={conflictMessage}
              onToggleSeat={handleToggleSeat}
              onRefreshMap={() => void handleRefreshMap()}
            />
          </div>

          <BookingSummarySidebar
            studentSeatIds={activeStudentSeatIds}
            seats={activeSeats}
            selectedIds={selectedIds}
            holdSession={holdSession}
            remainingSeconds={remainingSeconds}
            isSubmitting={isSubmitting}
            isSalesClosed={salesClosed}
            availabilityStale={availabilityStale}
            ticketCount={requestedTicketUnits > 0 ? requestedTicketUnits : null}
            canContinue={doesSelectionMatchQuantities(
              activeSeats,
              selectedIds,
              ticketQuantities,
            )}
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
