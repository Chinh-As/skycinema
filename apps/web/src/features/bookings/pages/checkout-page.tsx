import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { cinemaParamsSchema } from '@skycinema/contracts';
import type { BookingDetailData } from '@skycinema/contracts';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { SkyBand } from '@/components/sky/sky-band';
import { useAuth } from '@/features/auth/auth-context';
import { AGE_RATINGS, type AgeRating } from '@/components/ui/age-rating-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import {
  BookingNotFoundError,
  createBooking,
  createBookingPayment,
  fetchBookingById,
  fetchBookingCombos,
  loadPreviewCombos,
  submitCheckoutPreview,
} from '../bookings-api';
import {
  calculateCheckoutTotalVnd,
  calculateCombosSubtotalVnd,
  clearLiveHoldHandoff,
  isLiveHoldExpired,
  readLiveHoldHandoff,
  recipientSchema,
  resolveCheckoutRecipientEmail,
  type ComboItem,
  type LiveHoldCheckoutHandoff,
  type RecipientFormValues,
} from '../bookings-logic';
import { BookingStepper } from '../components/booking-stepper';
import { CheckoutComboPicker } from '../components/checkout-combo-picker';
import { CheckoutSummaryAside } from '../components/checkout-summary-aside';
import { fetchSeatHoldById } from '../seat-map-api';
import {
  URGENT_HOLD_THRESHOLD_SECONDS,
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
  ticketCategoryLabel,
} from '../seat-map-logic';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeAgeRating(rating: string): AgeRating {
  return (AGE_RATINGS as readonly string[]).includes(rating)
    ? (rating as AgeRating)
    : 'P';
}

export default function CheckoutPage() {
  const { bookingId = 'demo-booking-02' } = useParams();
  return <CheckoutSession key={bookingId} bookingId={bookingId} />;
}
function CheckoutSession({ bookingId }: { bookingId: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user, accessToken } = useAuth();
  const isHoldUuid = UUID_REGEX.test(bookingId);

  const liveHoldHandoff = useMemo<LiveHoldCheckoutHandoff | null>(() => {
    const state = location.state as {
      liveHoldHandoff?: LiveHoldCheckoutHandoff;
    } | null;
    if (
      state?.liveHoldHandoff &&
      state.liveHoldHandoff.holdId === bookingId &&
      state.liveHoldHandoff.source === 'live-hold'
    ) {
      return state.liveHoldHandoff;
    }
    const stored = readLiveHoldHandoff(bookingId);
    if (stored && stored.source === 'live-hold') {
      return stored;
    }
    return null;
  }, [bookingId, location.state]);

  const [createdBooking, setCreatedBooking] =
    useState<BookingDetailData | null>(null);
  const holdQuery = useQuery({
    queryKey: ['seat-hold-detail', bookingId, Boolean(accessToken)],
    queryFn: ({ signal }) =>
      fetchSeatHoldById(bookingId, { signal, accessToken }),
    enabled: isHoldUuid && !createdBooking,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });

  const currentHold = holdQuery.data ?? liveHoldHandoff;
  const cinemaId = currentHold?.cinemaId;
  const realHold =
    !!currentHold &&
    !currentHold.showtimeId.startsWith('demo-showtime-') &&
    !!cinemaId;
  const catalog = useQuery({
    queryKey: ['checkout-combos', cinemaId],
    enabled: realHold,
    retry: false,
    queryFn: ({ signal }) => {
      const scope = cinemaParamsSchema.parse({ cinemaId });
      return fetchBookingCombos(scope.cinemaId, { signal });
    },
  });

  const previewCombosQuery = useQuery({
    queryKey: ['preview-booking-combos'],
    queryFn: loadPreviewCombos,
    enabled: !realHold,
    staleTime: Infinity,
  });

  const isUuidCinemaId = Boolean(cinemaId && UUID_REGEX.test(cinemaId));
  const combosQuery = useQuery({
    queryKey: ['booking-combos', cinemaId],
    queryFn: ({ signal }) => fetchBookingCombos(cinemaId!, { signal }),
    enabled: !!currentHold && !realHold && isUuidCinemaId,
    retry: false,
  });

  const bookingQuery = useQuery({
    queryKey: ['booking-checkout', user?.id ?? null, bookingId],
    queryFn: ({ signal }) =>
      fetchBookingById(bookingId, { accessToken, signal }),
    enabled: !isHoldUuid && liveHoldHandoff === null,
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [previewCombos, setCombos] = useState<ComboItem[]>(() => []);
  const combos: ComboItem[] = realHold
    ? (catalog.data ?? []).map((item) => ({
        ...item,
        quantity: quantities[item.id] ?? 0,
      }))
    : previewCombos;
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    setValue,
    getValues,
    formState: { errors },
  } = useForm<RecipientFormValues>({
    defaultValues: {
      fullName: user?.fullName ?? '',
      email: user?.email ?? '',
      phone: '',
    },
  });

  useEffect(() => {
    if (!previewCombosQuery.data || isHoldUuid || liveHoldHandoff !== null)
      return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCombos(
      previewCombosQuery.data.map((c, index) => ({
        ...c,
        quantity: index === 0 ? 1 : 0,
      })),
    );
  }, [isHoldUuid, liveHoldHandoff, previewCombosQuery.data]);

  useEffect(() => {
    if (!user) return;
    if (!getValues('fullName') && user.fullName) {
      setValue('fullName', user.fullName);
    }
    if (user.email && getValues('email') !== user.email) {
      setValue('email', user.email);
    }
  }, [user, getValues, setValue]);

  useEffect(() => {
    if (!combosQuery.data) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCombos((prev) => {
      const qtyMap = new Map(prev.map((c) => [c.id, c.quantity]));
      return combosQuery.data.map((c) => ({
        ...c,
        quantity: qtyMap.get(c.id) ?? 0,
      }));
    });
  }, [combosQuery.data]);

  const effectiveHold = useMemo<LiveHoldCheckoutHandoff | null>(() => {
    if (holdQuery.data) {
      return {
        source: 'live-hold',
        holdId: holdQuery.data.holdId,
        showtimeId: holdQuery.data.showtimeId,
        movieTitle: holdQuery.data.movieTitle,
        ageRating: (['P', 'K', 'T13', 'T16', 'T18'].includes(
          holdQuery.data.ageRating,
        )
          ? holdQuery.data.ageRating
          : 'P') as LiveHoldCheckoutHandoff['ageRating'],
        format: holdQuery.data.formatLabel,
        cinemaName: holdQuery.data.cinemaName,
        roomName: holdQuery.data.roomName,
        startsAtIso: holdQuery.data.startsAtIso,
        seats: holdQuery.data.seats.map((s) => ({
          id: s.id,
          code: s.code,
          seatType: (s.type === 'vip'
            ? 'VIP'
            : s.type === 'couple'
              ? 'COUPLE'
              : 'STANDARD') as 'STANDARD' | 'VIP' | 'COUPLE',
          priceVnd: s.unitPriceVnd,
          isStudent: s.isStudent,
        })),
        ticketSubtotalVnd: holdQuery.data.seatsSubtotalVnd,
        expiresAtIso: holdQuery.data.expiresAtIso,
        serverTimeOffsetMs: computeServerClockOffsetMs(
          holdQuery.data.serverNowIso,
          holdQuery.dataUpdatedAt,
        ),
      };
    }
    return liveHoldHandoff;
  }, [holdQuery.data, holdQuery.dataUpdatedAt, liveHoldHandoff]);

  useEffect(() => {
    if (effectiveHold) {
      const tick = () => {
        setRemainingSeconds(
          computeRemainingHoldSeconds(
            effectiveHold.expiresAtIso,
            Date.now() + effectiveHold.serverTimeOffsetMs,
          ),
        );
      };
      tick();
      const timer = window.setInterval(tick, 1000);
      return () => window.clearInterval(timer);
    }

    const booking = bookingQuery.data;
    if (!booking) return;

    if (booking.combos.length > 0) {
      const qtyMap = new Map(booking.combos.map((c) => [c.id, c.quantity]));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCombos(
        (previewCombosQuery.data ?? []).map((c) => ({
          ...c,
          quantity: qtyMap.get(c.id) ?? 0,
        })),
      );
    }

    if (!booking.holdExpiresAtIso || !booking.serverNowIso) {
      setRemainingSeconds(0);
      return;
    }

    const serverTimeOffsetMs = computeServerClockOffsetMs(
      booking.serverNowIso,
      bookingQuery.dataUpdatedAt,
    );
    const tick = () => {
      setRemainingSeconds(
        computeRemainingHoldSeconds(
          booking.holdExpiresAtIso,
          Date.now() + serverTimeOffsetMs,
        ),
      );
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [
    bookingQuery.data,
    bookingQuery.dataUpdatedAt,
    effectiveHold,
    previewCombosQuery.data,
  ]);

  const updateComboQuantity = (comboId: string, delta: number) => {
    if (realHold) {
      setQuantities((prev) => ({
        ...prev,
        [comboId]: Math.min(10, Math.max(0, (prev[comboId] ?? 0) + delta)),
      }));
      return;
    }
    setCombos((prev) =>
      prev.map((item) =>
        item.id === comboId
          ? {
              ...item,
              quantity: Math.min(10, Math.max(0, item.quantity + delta)),
            }
          : item,
      ),
    );
  };

  const onSubmit = async (rawValues: RecipientFormValues) => {
    const parsed = recipientSchema.safeParse({
      ...rawValues,
      email: resolveCheckoutRecipientEmail(user?.email, rawValues.email),
    });
    if (!parsed.success) {
      let firstInvalidField: keyof RecipientFormValues | null = null;
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'fullName' || field === 'email' || field === 'phone') {
          if (!firstInvalidField) firstInvalidField = field;
          setError(field, { message: issue.message });
        }
      }
      if (firstInvalidField) {
        setFocus(firstInvalidField);
      }
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (effectiveHold) {
        if (isLiveHoldExpired(effectiveHold, Date.now())) {
          setRemainingSeconds(0);
          setSubmitError(
            'Phiên giữ ghế đã hết hạn. Vui lòng quay lại chọn ghế mới.',
          );
          return;
        }
        let bookingRecord = createdBooking;
        if (!bookingRecord) {
          bookingRecord = await createBooking(
            {
              holdId: effectiveHold.holdId,
              customerName: parsed.data.fullName,
              customerEmail: parsed.data.email,
              customerPhone: parsed.data.phone,
              combos: combos
                .filter((c) => c.quantity > 0)
                .map((c) => ({ comboId: c.id, quantity: c.quantity })),
            },
            { accessToken },
          );
          setCreatedBooking(bookingRecord);
          clearLiveHoldHandoff(effectiveHold.holdId);
          void queryClient.invalidateQueries({
            queryKey: ['showtime-seat-map', effectiveHold.showtimeId],
          });
          // The hold has been consumed. A retry must use this booking, not fetch the hold again.
          void queryClient.cancelQueries({
            queryKey: ['seat-hold-detail', effectiveHold.holdId],
          });
          void queryClient.invalidateQueries({
            queryKey: ['bookings-history-all'],
          });
        }
        const payment = await createBookingPayment(bookingRecord.id, {
          accessToken,
        });
        let targetPath = `/payments?bookingRef=${encodeURIComponent(bookingRecord.bookingCode)}`;
        try {
          const parsedUrl = new URL(
            payment.checkoutUrl,
            window.location.origin,
          );
          if (parsedUrl.pathname.startsWith('/')) {
            targetPath = `${parsedUrl.pathname}${parsedUrl.search}`;
          }
        } catch {
          // Keep safe internal fallback path
        }
        toast({
          title: `Đã tạo đặt chỗ ${bookingRecord.bookingCode}`,
          description: 'Đang chuyển sang bước thanh toán.',
          variant: 'success',
        });
        navigate(targetPath);
        return;
      }

      const updated = await submitCheckoutPreview(bookingId, {
        ...parsed.data,
        combos,
      });
      toast({
        title: 'Đã lưu thông tin đơn (dữ liệu mẫu)',
        description: 'Đang chuyển sang bước thanh toán.',
        variant: 'info',
      });
      navigate(`/payments?bookingId=${encodeURIComponent(updated.bookingId)}`);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Không thể lưu thông tin thanh toán. Vui lòng thử lại.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPendingLive =
    (isHoldUuid && effectiveHold === null && holdQuery.isPending) ||
    (!isHoldUuid && effectiveHold === null && bookingQuery.isPending);

  if (isPendingLive) {
    return (
      <>
        <title>Combo và thông tin · SkyCinema</title>
        <SkyBand title="Combo và thông tin" />
        <div className="page-container py-6 md:py-8">
          <SkeletonGroup
            label="Đang tải thông tin đặt chỗ"
            className="grid gap-6"
          >
            <Skeleton className="h-16 w-full rounded-panel" />
            <div className="flex flex-col gap-6 lg:flex-row">
              <Skeleton className="h-96 flex-1 rounded-panel" />
              <Skeleton className="h-80 w-full rounded-panel lg:w-[360px]" />
            </div>
          </SkeletonGroup>
        </div>
      </>
    );
  }

  const liveError =
    (isHoldUuid && !createdBooking && holdQuery.isError
      ? holdQuery.error
      : null) ??
    (!isHoldUuid && effectiveHold === null && bookingQuery.isError
      ? bookingQuery.error
      : null);

  if (liveError !== null) {
    const isNotFound = liveError instanceof BookingNotFoundError;
    const retrySeatsPath =
      liveHoldHandoff?.showtimeId &&
      !liveHoldHandoff.showtimeId.startsWith('demo-showtime-')
        ? `/showtimes/${encodeURIComponent(liveHoldHandoff.showtimeId)}/seats`
        : '/showtimes';
    const retrySeatsLabel =
      retrySeatsPath === '/showtimes' ? 'Chọn suất chiếu' : 'Chọn lại ghế';
    return (
      <>
        <title>Combo và thông tin · SkyCinema</title>
        <SkyBand title="Combo và thông tin" />
        <div className="page-container py-8">
          <div className="rounded-panel border border-border bg-card shadow-panel">
            <EmptyState
              variant={isNotFound ? 'not-found' : 'error'}
              headingLevel={2}
              title={
                isNotFound
                  ? 'Không tìm thấy đơn đặt chỗ'
                  : 'Không thể tải trang xác nhận thông tin'
              }
              description={
                liveError instanceof Error
                  ? liveError.message
                  : 'Đã xảy ra lỗi khi tải thông tin đơn.'
              }
              action={
                <>
                  {isNotFound || isHoldUuid ? (
                    <Button asChild>
                      <Link to={retrySeatsPath}>{retrySeatsLabel}</Link>
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={() => void bookingQuery.refetch()}
                    >
                      Thử lại
                    </Button>
                  )}
                  <Button asChild variant="outline">
                    <Link to="/bookings">Về danh sách vé của tôi</Link>
                  </Button>
                </>
              }
            />
          </div>
        </div>
      </>
    );
  }

  const booking = bookingQuery.data;
  const activeShowtimeId = effectiveHold?.showtimeId ?? booking!.showtimeId;
  const activeMovieTitle = effectiveHold?.movieTitle ?? booking!.movieTitle;
  const activeAgeRating = normalizeAgeRating(
    effectiveHold?.ageRating ?? booking!.ageRating,
  );
  const activeFormat = effectiveHold?.format ?? booking!.formatLabel;
  const activeCinemaName = effectiveHold?.cinemaName ?? booking!.cinemaName;
  const activeRoomName = effectiveHold?.roomName ?? booking!.roomName;
  const activeStartsAtIso = effectiveHold?.startsAtIso ?? booking!.startsAtIso;
  const activeSeatCodes = effectiveHold
    ? effectiveHold.seats.map(
        (s) =>
          s.code +
          ' · ' +
          ticketCategoryLabel(
            s.seatType === 'COUPLE' ? 2 : 1,
            Boolean(s.isStudent),
          ),
      )
    : booking!.seats.map(
        (s) =>
          s.code +
          ' · ' +
          ticketCategoryLabel(s.seatCount, Boolean(s.isStudent)),
      );
  const activeSeatsSubtotalVnd =
    effectiveHold?.ticketSubtotalVnd ?? booking!.seatsSubtotalVnd;
  const activeCodeLabel = effectiveHold
    ? effectiveHold.holdId
    : booking!.bookingCode;
  const isLiveHold = effectiveHold !== null;

  const hasHoldTimer = isLiveHold || booking?.holdExpiresAtIso !== null;
  const isExpired =
    (!isLiveHold && booking?.status === 'expired') ||
    (hasHoldTimer && remainingSeconds <= 0);
  const detailsLocked = isSubmitting || Boolean(createdBooking);
  const isUrgent =
    hasHoldTimer &&
    remainingSeconds > 0 &&
    remainingSeconds < URGENT_HOLD_THRESHOLD_SECONDS;

  const selectedCombos = combos.filter((c) => c.quantity > 0);
  const combosSubtotal = calculateCombosSubtotalVnd(combos);
  const totalVnd = calculateCheckoutTotalVnd(activeSeatsSubtotalVnd, combos);

  const combosLoading = realHold
    ? catalog.isPending
    : isLiveHold && combosQuery.isPending;
  const combosErrorMessage = realHold
    ? catalog.isError
      ? 'Không tải được combo của rạp.'
      : null
    : isLiveHold && combosQuery.isError
      ? combosQuery.error instanceof Error
        ? combosQuery.error.message
        : 'Không thể tải danh mục combo từ máy chủ.'
      : null;

  return (
    <>
      <title>Combo và thông tin · SkyCinema</title>
      <SkyBand title="Combo và thông tin" />

      <div className="page-container grid gap-6 py-6 md:gap-8 md:py-8">
        <BookingStepper activeStep={2} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={isLiveHold ? 'active' : 'highlight'}>
                {isLiveHold ? 'Phiên giữ ghế máy chủ' : 'Dữ liệu mẫu'}
              </Badge>
              <span className="text-sm text-muted-foreground tabular-nums">
                {isLiveHold ? 'Mã giữ ghế:' : 'Mã đơn:'}{' '}
                <strong className="font-semibold tracking-wider text-foreground">
                  {activeCodeLabel}
                </strong>
              </span>
            </div>
            <h2 className="font-display text-[26px] leading-tight text-foreground md:text-[30px]">
              Chọn combo &amp; xác nhận người nhận vé
            </h2>
          </div>

          <Button
            asChild
            variant="ghost"
            size="sm"
            className="min-h-11 sm:min-h-9"
          >
            {createdBooking ? (
              <Link to={`/bookings/${createdBooking.id}`}>
                Chi tiết đơn {createdBooking.bookingCode}
              </Link>
            ) : (
              <Link to={`/showtimes/${activeShowtimeId}/seats`}>
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Quay lại chọn ghế</span>
              </Link>
            )}
          </Button>
        </div>

        {isExpired && (
          <div
            role="alert"
            className="flex flex-col justify-between gap-3 rounded-panel border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center"
          >
            <div className="flex items-start gap-2.5 sm:items-center">
              <AlertTriangle
                className="mt-0.5 size-5 shrink-0 sm:mt-0"
                aria-hidden="true"
              />
              <p className="font-semibold">
                Phiên giữ ghế cho đơn này đã hết hạn. Vui lòng chọn lại ghế còn
                trống.
              </p>
            </div>
            <Button asChild className="shrink-0">
              <Link to={`/showtimes/${activeShowtimeId}/seats`}>
                Chọn lại ghế
              </Link>
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1 space-y-6">
            <CheckoutComboPicker
              combos={combos}
              isLoading={combosLoading}
              errorMessage={combosErrorMessage}
              isExpired={isExpired || detailsLocked}
              onRetry={() =>
                void (realHold ? catalog.refetch() : combosQuery.refetch())
              }
              onUpdateQuantity={updateComboQuantity}
            />

            <section
              aria-label="Thông tin nhận vé"
              className="space-y-4 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
            >
              <div className="space-y-1">
                <h3 className="font-sans text-lg font-semibold text-foreground">
                  Thông tin người nhận vé
                </h3>
                <p className="text-sm text-muted-foreground">
                  Khách vãng lai không cần đăng nhập. Vé điện tử và mã đặt chỗ
                  sẽ gửi qua email.
                </p>
              </div>

              <form
                id="checkout-recipient-form"
                onSubmit={(event) => void handleSubmit(onSubmit)(event)}
                noValidate
                className="grid gap-4"
              >
                <Field
                  label="Họ và tên"
                  required
                  error={errors.fullName?.message}
                >
                  {(control) => (
                    <Input
                      {...control}
                      type="text"
                      autoComplete="name"
                      readOnly={detailsLocked}
                      disabled={isExpired}
                      placeholder="Nguyễn Văn An…"
                      {...register('fullName')}
                    />
                  )}
                </Field>

                <Field
                  label="Email nhận vé QR"
                  hint={
                    user?.email
                      ? 'Vé QR sẽ tự động gửi về email tài khoản sau khi thanh toán được xác nhận.'
                      : 'Vé QR sẽ tự động gửi về địa chỉ này sau khi thanh toán được xác nhận.'
                  }
                  required
                  error={errors.email?.message}
                >
                  {(control) => (
                    <Input
                      {...control}
                      type="email"
                      readOnly={detailsLocked || Boolean(user?.email)}
                      autoComplete="email"
                      spellCheck={false}
                      disabled={isExpired}
                      placeholder="khachhang@skycinema.vn…"
                      {...register('email')}
                    />
                  )}
                </Field>

                <Field
                  label="Số điện thoại"
                  required
                  error={errors.phone?.message}
                >
                  {(control) => (
                    <Input
                      {...control}
                      type="tel"
                      autoComplete="tel"
                      readOnly={detailsLocked}
                      disabled={isExpired}
                      placeholder="0901234567…"
                      {...register('phone')}
                    />
                  )}
                </Field>

                {submitError && (
                  <div
                    role="alert"
                    className="space-y-1.5 rounded-control bg-destructive-soft px-3.5 py-2.5 text-sm font-semibold text-destructive"
                  >
                    <p>{submitError}</p>
                    {createdBooking && (
                      <p className="font-normal">
                        Đơn đặt chỗ đã được tạo. Bạn có thể bấm lại thanh toán
                        hoặc{' '}
                        <Link
                          to={`/bookings/${createdBooking.id}`}
                          className="underline"
                        >
                          Xem đơn {createdBooking.bookingCode}
                        </Link>
                        .
                      </p>
                    )}
                  </div>
                )}
              </form>
            </section>
          </div>

          <CheckoutSummaryAside
            showtimeId={activeShowtimeId}
            movieTitle={activeMovieTitle}
            ageRating={activeAgeRating}
            formatLabel={activeFormat}
            cinemaName={activeCinemaName}
            roomName={activeRoomName}
            startsAtIso={activeStartsAtIso}
            seatCodes={activeSeatCodes}
            seatsSubtotalVnd={activeSeatsSubtotalVnd}
            selectedCombos={selectedCombos}
            combosSubtotalVnd={combosSubtotal}
            totalVnd={totalVnd}
            remainingSeconds={remainingSeconds}
            isExpired={isExpired}
            isUrgent={isUrgent}
            isSubmitting={isSubmitting}
            submitDisabled={
              isExpired ||
              isSubmitting ||
              (realHold && (catalog.isPending || catalog.isError))
            }
          />
        </div>
      </div>
    </>
  );
}
