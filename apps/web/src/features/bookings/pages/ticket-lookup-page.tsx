import { useState } from 'react';
import { ArrowRight, Search, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { lookupGuestBooking } from '../bookings-api';
import type { BookingRecord } from '../bookings-logic';
import { BookingStatusBadge } from '../components/booking-status-badge';
import { formatShowtimeDateTime, formatVnd } from '../seat-map-logic';

const lookupSchema = z.object({
  bookingCode: z
    .string()
    .trim()
    .min(4, 'Vui lòng nhập mã đặt chỗ (VD: SKC-20261220-8F2K).'),
  email: z.string().trim().email('Email đặt vé không đúng định dạng.'),
});

type LookupFormValues = z.infer<typeof lookupSchema>;

export default function TicketLookupPage() {
  const [result, setResult] = useState<BookingRecord | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    reset,
    formState: { errors },
  } = useForm<LookupFormValues>({
    defaultValues: {
      bookingCode: '',
      email: '',
    },
  });

  const onSubmit = async (rawValues: LookupFormValues) => {
    const parsed = lookupSchema.safeParse(rawValues);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'bookingCode' || field === 'email') {
          setError(field, { message: issue.message });
        }
      }
      return;
    }

    setIsSearching(true);
    setLookupError(null);
    try {
      const booking = await lookupGuestBooking(
        parsed.data.bookingCode,
        parsed.data.email,
      );
      setResult(booking);
    } catch (error) {
      setResult(null);
      setLookupError(
        error instanceof Error
          ? error.message
          : 'Không tìm thấy thông tin vé phù hợp.',
      );
    } finally {
      setIsSearching(false);
    }
  };

  const handleFillDemo = () => {
    setValue('bookingCode', 'SKC-20261220-8F2K');
    setValue('email', 'khachhang@example.com');
    setLookupError(null);
  };

  const handleResetLookup = () => {
    reset({ bookingCode: '', email: '' });
    setResult(null);
    setLookupError(null);
  };

  return (
    <div className="sky-page-enter mx-auto max-w-2xl space-y-6 py-6 sm:py-8">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-[32px]">
          Tra cứu vé đặt chỗ
        </h1>
        <p className="text-base text-muted-foreground">
          Nhập mã đặt chỗ và email đã dùng khi đặt vé. Khách vãng lai không cần
          đăng nhập tài khoản.
        </p>
      </div>

      <section
        aria-label="Biểu mẫu tra cứu vé"
        className="space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
      >
        <form
          onSubmit={(event) => void handleSubmit(onSubmit)(event)}
          noValidate
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="lookup-booking-code"
                className="block text-sm font-semibold text-foreground"
              >
                Mã đặt chỗ <span className="text-danger">*</span>
              </label>
              <Input
                id="lookup-booking-code"
                type="text"
                placeholder="VD: SKC-20261220-8F2K"
                aria-invalid={Boolean(errors.bookingCode)}
                {...register('bookingCode')}
              />
              {errors.bookingCode && (
                <p role="alert" className="text-sm font-medium text-danger">
                  {errors.bookingCode.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="lookup-email"
                className="block text-sm font-semibold text-foreground"
              >
                Email đặt vé <span className="text-danger">*</span>
              </label>
              <Input
                id="lookup-email"
                type="email"
                placeholder="VD: khachhang@example.com"
                aria-invalid={Boolean(errors.email)}
                {...register('email')}
              />
              {errors.email && (
                <p role="alert" className="text-sm font-medium text-danger">
                  {errors.email.message}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" disabled={isSearching} className="gap-2">
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{isSearching ? 'Đang tra cứu…' : 'Tra cứu vé'}</span>
            </Button>
            <button
              type="button"
              onClick={handleFillDemo}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline"
            >
              Điền dữ liệu mẫu
            </button>
          </div>
        </form>

        <div className="flex items-start gap-2.5 border-t border-border pt-4 text-sm text-muted-foreground">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-primary"
            aria-hidden="true"
          />
          <p>
            Hệ thống giới hạn tần suất tra cứu để bảo vệ thông tin; dữ liệu cá
            nhân được che một phần và không đưa email hoặc mã truy cập lên địa
            chỉ đường dẫn.
          </p>
        </div>

        {lookupError && (
          <div
            role="alert"
            className="rounded-xl bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {lookupError}
          </div>
        )}
      </section>

      {result && (
        <section
          aria-label="Kết quả tra cứu vé"
          className="space-y-4 rounded-2xl border border-border border-l-4 border-l-primary bg-card p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold text-foreground">
              Thông tin vé hợp lệ
            </h2>
            <BookingStatusBadge status={result.status} />
          </div>

          <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Mã đặt chỗ</dt>
              <dd className="m-0 mt-0.5 font-bold tracking-wider text-foreground tabular-nums">
                {result.bookingCode}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Khách hàng (đã che)</dt>
              <dd className="m-0 mt-0.5 font-semibold text-foreground">
                {result.customerNameMasked} · {result.customerEmailMasked}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Phim &amp; suất chiếu</dt>
              <dd className="m-0 mt-0.5 font-semibold text-foreground">
                {result.movieTitle} ({result.formatLabel})
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Rạp &amp; thời gian</dt>
              <dd className="m-0 mt-0.5 font-semibold text-foreground tabular-nums">
                {result.cinemaName} · {result.roomName} ·{' '}
                {formatShowtimeDateTime(result.startsAtIso).date} ·{' '}
                {formatShowtimeDateTime(result.startsAtIso).time}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ghế đã chọn</dt>
              <dd className="m-0 mt-0.5 font-semibold text-foreground">
                {result.seats.map((s) => s.code).join(', ')}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Tổng tiền</dt>
              <dd className="m-0 mt-0.5 whitespace-nowrap text-base font-extrabold text-primary tabular-nums">
                {formatVnd(result.totalVnd)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-4 border-t border-border pt-4">
            <Button asChild className="gap-2">
              <Link
                to={`/bookings/${result.bookingId}`}
                state={{ fromLookup: true }}
              >
                <span>Xem chi tiết vé &amp; mã QR</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <button
              type="button"
              onClick={handleResetLookup}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-muted-foreground hover:text-foreground"
            >
              Tra cứu mã khác
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
