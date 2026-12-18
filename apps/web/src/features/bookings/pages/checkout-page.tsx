import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { comboListSchema, cinemaParamsSchema } from '@skycinema/contracts';
import { apiGet } from '@/lib/api';
import { allOptions } from '@/features/cinemas/api/scheduling-api';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Minus,
  Plus,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { BookingDetailData } from '@skycinema/contracts';
import { SkyBand } from '@/components/sky/sky-band';
import { useAuth } from '@/features/auth/auth-context';
import {
  AGE_RATINGS,
  AgeRatingBadge,
  type AgeRating,
} from '@/components/ui/age-rating-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import { formatDate, formatPrice, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { DEMO_COMBOS } from '@/mocks/bookings';
import {
  BookingNotFoundError,
  createBooking,
  createBookingPayment,
  fetchBookingById,
  fetchBookingCombos,
  submitCheckoutPreview,
} from '../bookings-api';
import {
  calculateCheckoutTotalVnd,
  calculateCombosSubtotalVnd,
  clearLiveHoldHandoff,
  isLiveHoldExpired,
  readLiveHoldHandoff,
  recipientSchema,
  type ComboItem,
  type LiveHoldCheckoutHandoff,
  type RecipientFormValues,
} from '../bookings-logic';
import { BookingStepper } from '../components/booking-stepper';
import { fetchSeatHoldById } from '../seat-map-api';
import {
  URGENT_HOLD_THRESHOLD_SECONDS,
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
  formatCountdown,
} from '../seat-map-logic';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeAgeRating(rating: string): AgeRating {
  return (AGE_RATINGS as readonly string[]).includes(rating)
    ? (rating as AgeRating)
    : 'P';
}

function ComboIllustration({ index }: { index: number }) {
  if (index === 0) {
    return (
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="48" height="48" rx="12" fill="var(--accent)" />
        <path d="M13 21H27L25 38H15L13 21Z" fill="var(--primary)" />
        <path
          d="M16 21L17.5 38M21 21V38"
          stroke="var(--highlight)"
          strokeWidth="1.5"
        />
        <circle
          cx="16"
          cy="18"
          r="3.5"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle
          cx="20.5"
          cy="16"
          r="4"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle
          cx="24.5"
          cy="18.5"
          r="3"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <rect
          x="29"
          y="19"
          width="8"
          height="19"
          rx="2"
          fill="var(--highlight)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <path
          d="M33 19V13L37 11"
          stroke="var(--primary)"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg
        width="48"
        height="48"
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="48" height="48" rx="12" fill="var(--accent)" />
        <path d="M17 22H31L29 38H19L17 22Z" fill="var(--primary)" />
        <circle
          cx="20"
          cy="19"
          r="3.5"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle
          cx="24.5"
          cy="17.5"
          r="4"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
        <circle
          cx="28.5"
          cy="19.5"
          r="3"
          fill="var(--card)"
          stroke="var(--primary)"
          strokeWidth="1.5"
        />
      </svg>
    );
  }
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="48" height="48" rx="12" fill="var(--accent)" />
      <rect
        x="19"
        y="15"
        width="10"
        height="23"
        rx="3"
        fill="var(--highlight)"
        stroke="var(--primary)"
        strokeWidth="1.6"
      />
      <rect x="21" y="11" width="6" height="4" rx="1" fill="var(--primary)" />
      <path d="M19 25H29" stroke="var(--primary)" strokeWidth="1.5" />
    </svg>
  );
}

export default function CheckoutPage() {
  const { bookingId = 'demo-booking-02' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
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

  const holdQuery = useQuery({
    queryKey: ['seat-hold-detail', bookingId, Boolean(accessToken)],
    queryFn: ({ signal }) =>
      fetchSeatHoldById(bookingId, { signal, accessToken }),
    enabled: isHoldUuid,
    retry: false,
  });

  const realHold =
    !!liveHoldHandoff &&
    !liveHoldHandoff.showtimeId.startsWith('demo-showtime-') &&
    Boolean(liveHoldHandoff.cinemaId);
  const cinemaId = liveHoldHandoff?.cinemaId;
  const catalog = useQuery({
    queryKey: ['checkout-combos', cinemaId],
    enabled: realHold,
    retry: false,
    queryFn: async () => {
      const scope = cinemaParamsSchema.parse({ cinemaId });
      return allOptions(async (page) =>
        comboListSchema.parse(
          await apiGet(
            '/combos?cinemaId=' + scope.cinemaId + '&pageSize=100&page=' + page,
          ),
        ),
      );
    },
  });

  const combosQuery = useQuery({
    queryKey: ['booking-combos'],
    queryFn: ({ signal }) => fetchBookingCombos({ signal }),
    enabled: (isHoldUuid || liveHoldHandoff !== null) && !realHold,
    retry: false,
  });

  const bookingQuery = useQuery({
    queryKey: ['booking-checkout', bookingId],
    queryFn: () => fetchBookingById(bookingId),
    enabled: !isHoldUuid && liveHoldHandoff === null,
    retry: false,
  });

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [previewCombos, setCombos] = useState<ComboItem[]>(() =>
    isHoldUuid || liveHoldHandoff !== null
      ? []
      : DEMO_COMBOS.map((c, index) => ({
          ...c,
          quantity: index === 0 ? 1 : 0,
        })),
  );
  const combos: ComboItem[] = realHold
    ? (catalog.data ?? [])
        .filter((item) => item.cinemaId === cinemaId && item.isActive)
        .map((item) => ({
          id: item.id,
          name: item.name,
          description: item.description ?? '',
          priceVnd: item.priceVnd,
          quantity: quantities[item.id] ?? 0,
        }))
    : previewCombos;
  const [remainingSeconds, setRemainingSeconds] = useState<number>(225);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdBooking, setCreatedBooking] =
    useState<BookingDetailData | null>(null);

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
    if (!user) return;
    if (!getValues('fullName') && user.fullName) {
      setValue('fullName', user.fullName);
    }
    if (!getValues('email') && user.email) {
      setValue('email', user.email);
    }
  }, [user, getValues, setValue]);

  useEffect(() => {
    if (!combosQuery.data) return;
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
        })),
        ticketSubtotalVnd: holdQuery.data.seatsSubtotalVnd,
        expiresAtIso: holdQuery.data.expiresAtIso,
        serverTimeOffsetMs: computeServerClockOffsetMs(
          holdQuery.data.serverNowIso,
          Date.now(),
        ),
      };
    }
    return liveHoldHandoff;
  }, [holdQuery.data, liveHoldHandoff]);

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
      setCombos(
        DEMO_COMBOS.map((c) => ({
          ...c,
          quantity: qtyMap.get(c.id) ?? 0,
        })),
      );
    }

    if (!booking.holdExpiresAtIso) {
      setRemainingSeconds(225);
      return;
    }

    const tick = () => {
      setRemainingSeconds(
        computeRemainingHoldSeconds(booking.holdExpiresAtIso, Date.now()),
      );
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [bookingQuery.data, effectiveHold]);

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
    const parsed = recipientSchema.safeParse(rawValues);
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
        let bookingRecord = createdBooking;
        if (!bookingRecord) {
          if (isLiveHoldExpired(effectiveHold, Date.now())) {
            setRemainingSeconds(0);
            setSubmitError(
              'Phiên giữ ghế đã hết hạn. Vui lòng quay lại chọn ghế mới.',
            );
            return;
          }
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
    (isHoldUuid && holdQuery.isError ? holdQuery.error : null) ??
    (!isHoldUuid && effectiveHold === null && bookingQuery.isError
      ? bookingQuery.error
      : null);

  if (liveError !== null) {
    const isNotFound = liveError instanceof BookingNotFoundError;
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
                      <Link to="/showtimes/demo-showtime-01/seats">
                        Chọn lại ghế
                      </Link>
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
    ? effectiveHold.seats.map((s) => s.code)
    : booking!.seats.map((s) => s.code);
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
  const isUrgent =
    hasHoldTimer &&
    remainingSeconds > 0 &&
    remainingSeconds < URGENT_HOLD_THRESHOLD_SECONDS;

  const selectedCombos = combos.filter((c) => c.quantity > 0);
  const combosSubtotal = calculateCombosSubtotalVnd(combos);
  const totalVnd = calculateCheckoutTotalVnd(activeSeatsSubtotalVnd, combos);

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
            <Link to={`/showtimes/${activeShowtimeId}/seats`}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Quay lại chọn ghế</span>
            </Link>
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
            <section
              aria-label="Chọn combo bắp nước"
              className="space-y-4 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-sans text-lg font-semibold text-foreground">
                  Chọn combo bắp nước
                </h3>
                <span className="text-sm text-muted-foreground">
                  Tùy chọn, tối đa 10 phần mỗi loại
                </span>
              </div>

              {(
                realHold
                  ? catalog.isPending
                  : isLiveHold && combosQuery.isPending
              ) ? (
                <SkeletonGroup
                  label="Đang tải danh mục combo"
                  className="grid gap-3"
                >
                  <Skeleton className="h-20 w-full rounded-control" />
                  <Skeleton className="h-20 w-full rounded-control" />
                  <Skeleton className="h-20 w-full rounded-control" />
                </SkeletonGroup>
              ) : (
                  realHold ? catalog.isError : isLiveHold && combosQuery.isError
                ) ? (
                <div
                  role="alert"
                  className="flex flex-col justify-between gap-3 rounded-control border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center"
                >
                  <p className="font-semibold">
                    {realHold
                      ? 'Không tải được combo của rạp.'
                      : combosQuery.error instanceof Error
                        ? combosQuery.error.message
                        : 'Không thể tải danh mục combo từ máy chủ.'}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void (realHold
                        ? catalog.refetch()
                        : combosQuery.refetch())
                    }
                    className="shrink-0"
                  >
                    Thử lại
                  </Button>
                </div>
              ) : combos.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Hiện chưa có combo bắp nước mở bán. Bạn vẫn có thể tiếp tục
                  đặt vé.
                </p>
              ) : (
                <ul className="m-0 list-none divide-y divide-border p-0">
                  {combos.map((combo, index) => (
                    <li
                      key={combo.id}
                      className="flex flex-col justify-between gap-4 py-4 first:pt-1 last:pb-1 sm:flex-row sm:items-center"
                    >
                      <div className="flex min-w-0 items-start gap-3.5">
                        <ComboIllustration index={index} />
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-base font-semibold text-foreground">
                            {combo.name}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {combo.description}
                          </p>
                          <p className="whitespace-nowrap pt-0.5 text-sm font-semibold text-highlight tabular-nums">
                            {formatPrice(combo.priceVnd)}
                          </p>
                        </div>
                      </div>

                      <div className="inline-flex shrink-0 items-center self-start overflow-hidden rounded-control border border-field bg-card sm:self-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Giảm số lượng ${combo.name}`}
                          disabled={isExpired || combo.quantity === 0}
                          onClick={() => updateComboQuantity(combo.id, -1)}
                          className="rounded-none border-r border-border"
                        >
                          <Minus className="size-4" aria-hidden="true" />
                        </Button>
                        <span
                          aria-live="polite"
                          className="inline-flex min-w-11 items-center justify-center px-2 text-base font-semibold text-foreground tabular-nums"
                        >
                          {combo.quantity}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Tăng số lượng ${combo.name}`}
                          disabled={isExpired || combo.quantity >= 10}
                          onClick={() => updateComboQuantity(combo.id, 1)}
                          className="rounded-none border-l border-border"
                        >
                          <Plus className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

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
                      disabled={isExpired}
                      placeholder="Nguyễn Văn An…"
                      {...register('fullName')}
                    />
                  )}
                </Field>

                <Field
                  label="Email nhận vé QR"
                  hint="Mã đặt chỗ và vé điện tử sẽ gửi về địa chỉ email này."
                  required
                  error={errors.email?.message}
                >
                  {(control) => (
                    <Input
                      {...control}
                      type="email"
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

          <aside
            aria-label="Tóm tắt đơn đặt chỗ"
            className="w-full overflow-hidden rounded-panel border border-border bg-card shadow-panel lg:sticky lg:top-24 lg:w-[360px] lg:shrink-0"
          >
            <div
              className={cn(
                'border-b border-border px-5 py-4',
                isExpired
                  ? 'bg-destructive-soft text-destructive'
                  : isUrgent
                    ? 'bg-status-draft-soft text-status-draft'
                    : 'bg-accent text-accent-foreground',
              )}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Clock className="size-4 shrink-0" aria-hidden="true" />
                <span>
                  {isExpired
                    ? 'Đã hết thời gian giữ ghế'
                    : 'Thời gian giữ ghế còn lại: '}
                  {!isExpired && (
                    <span className="tabular-nums">
                      {formatCountdown(remainingSeconds)}
                    </span>
                  )}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Giá vé &amp; combo được tính và khóa bởi máy chủ.
              </p>
            </div>

            <div className="space-y-5 p-5 sm:p-6">
              <div className="space-y-1.5 border-b border-border pb-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <AgeRatingBadge rating={activeAgeRating} />
                  <Badge tone="neutral">{activeFormat}</Badge>
                </div>
                <p className="text-base font-semibold text-foreground">
                  {activeMovieTitle}
                </p>
                <p className="text-muted-foreground">
                  {activeCinemaName} · {activeRoomName}
                </p>
                <p className="font-semibold text-foreground tabular-nums">
                  {formatDate(activeStartsAtIso)} ·{' '}
                  {formatTime(activeStartsAtIso)}
                </p>
              </div>

              <div className="space-y-2.5 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-muted-foreground">
                    Ghế ({activeSeatCodes.join(', ')})
                  </span>
                  <span className="shrink-0 font-semibold text-foreground tabular-nums">
                    {formatPrice(activeSeatsSubtotalVnd)}
                  </span>
                </div>

                {selectedCombos.length > 0 ? (
                  selectedCombos.map((combo) => (
                    <div
                      key={combo.id}
                      className="flex items-start justify-between gap-2"
                    >
                      <span className="text-muted-foreground">
                        {combo.quantity} × {combo.name}
                      </span>
                      <span className="shrink-0 font-semibold text-foreground tabular-nums">
                        {formatPrice(combo.quantity * combo.priceVnd)}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="flex items-center justify-between gap-2 text-muted-foreground">
                    <span>Combo bắp nước</span>
                    <span className="tabular-nums">
                      {formatPrice(combosSubtotal)}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-baseline justify-between gap-2 border-t border-border pt-4">
                <span className="text-sm font-semibold text-muted-foreground">
                  Tổng cộng
                </span>
                <span className="whitespace-nowrap text-xl font-semibold text-foreground tabular-nums">
                  {formatPrice(totalVnd)}
                </span>
              </div>

              <div className="space-y-2">
                <Button
                  type="submit"
                  form="checkout-recipient-form"
                  loading={isSubmitting}
                  disabled={
                    isExpired ||
                    isSubmitting ||
                    (realHold && (catalog.isPending || catalog.isError))
                  }
                  className="w-full"
                >
                  <span>
                    {isSubmitting
                      ? 'Đang chuyển thanh toán…'
                      : 'Tiếp tục thanh toán'}
                  </span>
                  {!isSubmitting && (
                    <ArrowRight className="size-4" aria-hidden="true" />
                  )}
                </Button>

                <Button asChild variant="ghost" className="w-full">
                  <Link to={`/showtimes/${activeShowtimeId}/seats`}>
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    <span>Quay lại chọn ghế</span>
                  </Link>
                </Button>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}
