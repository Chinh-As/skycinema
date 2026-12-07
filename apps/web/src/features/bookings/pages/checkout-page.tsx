import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Minus,
  Plus,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DEMO_COMBOS } from '@/mocks/bookings';
import {
  BookingNotFoundError,
  fetchBookingById,
  submitCheckoutPreview,
} from '../bookings-api';
import {
  calculateCheckoutTotalVnd,
  calculateCombosSubtotalVnd,
  type ComboItem,
} from '../bookings-logic';
import { BookingStepper } from '../components/booking-stepper';
import {
  URGENT_HOLD_THRESHOLD_SECONDS,
  computeRemainingHoldSeconds,
  formatCountdown,
  formatShowtimeDateTime,
  formatVnd,
} from '../seat-map-logic';

const recipientSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Vui lòng nhập họ tên đầy đủ (tối thiểu 2 ký tự).'),
  email: z.string().trim().email('Địa chỉ email nhận vé không đúng định dạng.'),
  phone: z
    .string()
    .trim()
    .regex(
      /^(0|\+84)[0-9]{8,10}$/,
      'Số điện thoại không hợp lệ (VD: 0901234567).',
    ),
});

type RecipientFormValues = z.infer<typeof recipientSchema>;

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
        <rect width="48" height="48" rx="12" fill="#E0F2FE" />
        <path d="M13 21H27L25 38H15L13 21Z" fill="#0369A1" />
        <path d="M16 21L17.5 38M21 21V38" stroke="#7DD3FC" strokeWidth="1.5" />
        <circle
          cx="16"
          cy="18"
          r="3.5"
          fill="#FFFFFF"
          stroke="#0369A1"
          strokeWidth="1.5"
        />
        <circle
          cx="20.5"
          cy="16"
          r="4"
          fill="#FFFFFF"
          stroke="#0369A1"
          strokeWidth="1.5"
        />
        <circle
          cx="24.5"
          cy="18.5"
          r="3"
          fill="#FFFFFF"
          stroke="#0369A1"
          strokeWidth="1.5"
        />
        <rect
          x="29"
          y="19"
          width="8"
          height="19"
          rx="2"
          fill="#7DD3FC"
          stroke="#0369A1"
          strokeWidth="1.5"
        />
        <path
          d="M33 19V13L37 11"
          stroke="#0369A1"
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
        <rect width="48" height="48" rx="12" fill="#E0F2FE" />
        <path d="M17 22H31L29 38H19L17 22Z" fill="#0369A1" />
        <circle
          cx="20"
          cy="19"
          r="3.5"
          fill="#FFFFFF"
          stroke="#0369A1"
          strokeWidth="1.5"
        />
        <circle
          cx="24.5"
          cy="17.5"
          r="4"
          fill="#FFFFFF"
          stroke="#0369A1"
          strokeWidth="1.5"
        />
        <circle
          cx="28.5"
          cy="19.5"
          r="3"
          fill="#FFFFFF"
          stroke="#0369A1"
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
      <rect width="48" height="48" rx="12" fill="#E0F2FE" />
      <rect
        x="19"
        y="15"
        width="10"
        height="23"
        rx="3"
        fill="#7DD3FC"
        stroke="#0369A1"
        strokeWidth="1.6"
      />
      <rect x="21" y="11" width="6" height="4" rx="1" fill="#0369A1" />
      <path d="M19 25H29" stroke="#0369A1" strokeWidth="1.5" />
    </svg>
  );
}

export default function CheckoutPage() {
  const { bookingId = 'demo-booking-02' } = useParams();
  const navigate = useNavigate();

  const bookingQuery = useQuery({
    queryKey: ['booking-checkout', bookingId],
    queryFn: () => fetchBookingById(bookingId),
    retry: false,
  });

  const [combos, setCombos] = useState<ComboItem[]>(() =>
    DEMO_COMBOS.map((c, index) => ({
      ...c,
      quantity: index === 0 ? 1 : 0,
    })),
  );
  const [remainingSeconds, setRemainingSeconds] = useState<number>(225);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RecipientFormValues>({
    defaultValues: {
      fullName: 'Nguyễn Anh Thái',
      email: 'khachhang@example.com',
      phone: '0901234567',
    },
  });

  useEffect(() => {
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
  }, [bookingQuery.data]);

  const updateComboQuantity = (comboId: string, delta: number) => {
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
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'fullName' || field === 'email' || field === 'phone') {
          setError(field, { message: issue.message });
        }
      }
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const updated = await submitCheckoutPreview(bookingId, {
        ...parsed.data,
        combos,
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

  if (bookingQuery.isPending) {
    return (
      <div className="space-y-5 py-6" role="status">
        <p className="text-sm font-semibold text-primary">
          Đang tải thông tin đặt chỗ…
        </p>
        <div className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
        <div className="flex flex-col gap-6 lg:flex-row">
          <div className="h-96 flex-1 animate-pulse rounded-2xl border border-border bg-card" />
          <div className="h-80 w-full animate-pulse rounded-2xl border border-border bg-card lg:w-[360px]" />
        </div>
      </div>
    );
  }

  if (bookingQuery.isError) {
    const isNotFound = bookingQuery.error instanceof BookingNotFoundError;
    return (
      <section className="mx-auto my-8 max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-bold leading-snug text-foreground">
          {isNotFound
            ? 'Không tìm thấy đơn đặt chỗ'
            : 'Không thể tải trang thanh toán'}
        </h1>
        <p className="text-base text-muted-foreground">
          {bookingQuery.error instanceof Error
            ? bookingQuery.error.message
            : 'Đã xảy ra lỗi khi tải thông tin đơn.'}
        </p>
        <div className="flex flex-wrap gap-3">
          {isNotFound ? (
            <Button asChild>
              <Link to="/showtimes/demo-showtime-01/seats">Chọn lại ghế</Link>
            </Button>
          ) : (
            <Button type="button" onClick={() => void bookingQuery.refetch()}>
              Thử lại
            </Button>
          )}
          <Button asChild variant="outline">
            <Link to="/bookings">Về danh sách đặt chỗ</Link>
          </Button>
        </div>
      </section>
    );
  }

  const booking = bookingQuery.data;
  const { date, time } = formatShowtimeDateTime(booking.startsAtIso);
  const hasHoldTimer = booking.holdExpiresAtIso !== null;
  const isExpired =
    booking.status === 'expired' || (hasHoldTimer && remainingSeconds <= 0);
  const isUrgent =
    hasHoldTimer &&
    remainingSeconds > 0 &&
    remainingSeconds < URGENT_HOLD_THRESHOLD_SECONDS;

  const selectedCombos = combos.filter((c) => c.quantity > 0);
  const combosSubtotal = calculateCombosSubtotalVnd(combos);
  const totalVnd = calculateCheckoutTotalVnd(booking.seatsSubtotalVnd, combos);

  return (
    <div className="sky-page-enter space-y-6 py-6 pb-10">
      <BookingStepper activeStep={2} />

      <div className="space-y-1">
        <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-[32px]">
          Combo bắp nước &amp; Thông tin nhận vé
        </h1>
        <p className="text-sm text-muted-foreground tabular-nums">
          Mã đơn:{' '}
          <strong className="font-semibold tracking-wider text-foreground">
            {booking.bookingCode}
          </strong>{' '}
          · Dữ liệu mẫu
        </p>
      </div>

      {isExpired && (
        <div
          role="alert"
          className="flex flex-col justify-between gap-3 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 sm:mt-0"
              aria-hidden="true"
            />
            <p className="font-medium text-red-800">
              Phiên giữ ghế cho đơn này đã hết hạn. Vui lòng chọn lại ghế còn
              trống.
            </p>
          </div>
          <Button asChild className="shrink-0">
            <Link to={`/showtimes/${booking.showtimeId}/seats`}>
              Chọn lại ghế
            </Link>
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Cột trái: Combo + Form nhận vé */}
        <div className="min-w-0 flex-1 space-y-6">
          <section
            aria-label="Chọn combo bắp nước"
            className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold text-foreground">
                Chọn combo bắp nước
              </h2>
              <span className="text-sm text-muted-foreground">
                Tùy chọn, có thể bỏ qua
              </span>
            </div>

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
                      <p className="whitespace-nowrap pt-0.5 text-sm font-bold text-primary tabular-nums">
                        {formatVnd(combo.priceVnd)}
                      </p>
                    </div>
                  </div>

                  {/* Bộ đếm số lượng liền khối */}
                  <div className="inline-flex shrink-0 items-center self-start overflow-hidden rounded-lg border border-border bg-card sm:self-center">
                    <button
                      type="button"
                      aria-label={`Giảm số lượng ${combo.name}`}
                      disabled={isExpired || combo.quantity === 0}
                      onClick={() => updateComboQuantity(combo.id, -1)}
                      className="inline-flex h-11 w-11 items-center justify-center border-r border-border text-foreground transition-[background-color] duration-150 hover:bg-sky-50 disabled:opacity-40"
                    >
                      <Minus className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span
                      aria-live="polite"
                      className="inline-flex min-w-11 items-center justify-center px-2 text-base font-bold text-foreground tabular-nums"
                    >
                      {combo.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={`Tăng số lượng ${combo.name}`}
                      disabled={isExpired || combo.quantity >= 10}
                      onClick={() => updateComboQuantity(combo.id, 1)}
                      className="inline-flex h-11 w-11 items-center justify-center border-l border-border text-foreground transition-[background-color] duration-150 hover:bg-sky-50 disabled:opacity-40"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <section
            aria-label="Thông tin nhận vé"
            className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
          >
            <div className="space-y-1">
              <h2 className="text-xl font-semibold text-foreground">
                Thông tin nhận vé
              </h2>
              <p className="text-sm text-muted-foreground">
                Khách vãng lai không cần đăng nhập. Tài khoản đã đăng nhập sẽ tự
                điền sẵn thông tin liên hệ.
              </p>
            </div>

            <form
              id="checkout-recipient-form"
              onSubmit={(event) => void handleSubmit(onSubmit)(event)}
              noValidate
              className="space-y-4"
            >
              <div className="space-y-2">
                <label
                  htmlFor="recipient-full-name"
                  className="block text-sm font-semibold text-foreground"
                >
                  Họ và tên <span className="text-danger">*</span>
                </label>
                <Input
                  id="recipient-full-name"
                  type="text"
                  disabled={isExpired}
                  aria-invalid={Boolean(errors.fullName)}
                  {...register('fullName')}
                />
                {errors.fullName && (
                  <p role="alert" className="text-sm font-medium text-danger">
                    {errors.fullName.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="recipient-email"
                  className="block text-sm font-semibold text-foreground"
                >
                  Email nhận vé QR <span className="text-danger">*</span>
                </label>
                <Input
                  id="recipient-email"
                  type="email"
                  disabled={isExpired}
                  aria-invalid={Boolean(errors.email)}
                  {...register('email')}
                />
                <p className="text-sm text-muted-foreground">
                  Mã đặt chỗ và vé điện tử sẽ gửi về địa chỉ email này.
                </p>
                {errors.email && (
                  <p role="alert" className="text-sm font-medium text-danger">
                    {errors.email.message}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="recipient-phone"
                  className="block text-sm font-semibold text-foreground"
                >
                  Số điện thoại <span className="text-danger">*</span>
                </label>
                <Input
                  id="recipient-phone"
                  type="tel"
                  disabled={isExpired}
                  aria-invalid={Boolean(errors.phone)}
                  {...register('phone')}
                />
                {errors.phone && (
                  <p role="alert" className="text-sm font-medium text-danger">
                    {errors.phone.message}
                  </p>
                )}
              </div>

              {submitError && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800"
                >
                  {submitError}
                </p>
              )}
            </form>
          </section>
        </div>

        {/* Cột phải: Sidebar tóm tắt đơn */}
        <aside
          aria-label="Tóm tắt đơn đặt chỗ"
          className="w-full overflow-hidden rounded-2xl border border-border bg-card lg:sticky lg:top-24 lg:w-[360px] lg:shrink-0"
        >
          <div
            className={`border-b border-border px-5 py-4 ${
              isExpired
                ? 'bg-red-50 text-red-900'
                : isUrgent
                  ? 'bg-amber-50 text-amber-900'
                  : 'bg-sky-50 text-sky-950'
            }`}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {isExpired
                  ? 'Đã hết thời gian giữ ghế'
                  : 'Thời gian giữ ghế còn lại: '}
                {!isExpired && (
                  <span className="font-bold tabular-nums">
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
            <div className="space-y-1 border-b border-border pb-4 text-sm">
              <p className="text-base font-bold text-foreground">
                {booking.movieTitle}
              </p>
              <p className="text-muted-foreground">
                {booking.ageRating} · {booking.formatLabel}
              </p>
              <p className="text-muted-foreground">
                {booking.cinemaName} · {booking.roomName}
              </p>
              <p className="font-semibold text-foreground tabular-nums">
                {date} · {time}
              </p>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted-foreground">
                  Ghế ({booking.seats.map((s) => s.code).join(', ')})
                </span>
                <span className="shrink-0 font-semibold text-foreground tabular-nums">
                  {formatVnd(booking.seatsSubtotalVnd)}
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
                      {formatVnd(combo.quantity * combo.priceVnd)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span>Combo bắp nước</span>
                  <span className="tabular-nums">
                    {formatVnd(combosSubtotal)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-baseline justify-between gap-2 border-t border-border pt-4">
              <span className="text-sm font-medium text-muted-foreground">
                Tổng cộng
              </span>
              <span className="whitespace-nowrap text-xl font-extrabold text-foreground tabular-nums">
                {formatVnd(totalVnd)}
              </span>
            </div>

            <div className="space-y-2">
              <Button
                type="submit"
                form="checkout-recipient-form"
                disabled={isExpired || isSubmitting}
                className="w-full gap-2"
              >
                <span>
                  {isSubmitting
                    ? 'Đang chuyển thanh toán…'
                    : 'Tiếp tục thanh toán'}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>

              <Link
                to={`/showtimes/${booking.showtimeId}/seats`}
                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg text-sm font-semibold text-muted-foreground transition-[background-color,color] duration-150 hover:bg-sky-50 hover:text-foreground"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Quay lại chọn ghế</span>
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
