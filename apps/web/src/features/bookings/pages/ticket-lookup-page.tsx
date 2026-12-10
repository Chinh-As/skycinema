import { useState } from 'react';
import { ArrowRight, Search, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { SkyBand } from '@/components/sky/sky-band';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { formatDate, formatPrice, formatTime } from '@/lib/format';
import { lookupGuestBooking } from '../bookings-api';
import type { BookingRecord } from '../bookings-logic';
import { BookingStatusBadge } from '../components/booking-status-badge';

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
    setFocus,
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
      let firstInvalid: keyof LookupFormValues | null = null;
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'bookingCode' || field === 'email') {
          if (!firstInvalid) firstInvalid = field;
          setError(field, { message: issue.message });
        }
      }
      if (firstInvalid) setFocus(firstInvalid);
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
    setValue('email', 'khachhang@skycinema.vn');
    setLookupError(null);
  };

  const handleResetLookup = () => {
    reset({ bookingCode: '', email: '' });
    setResult(null);
    setLookupError(null);
  };

  return (
    <>
      <title>Tra cứu vé · SkyCinema</title>
      <SkyBand title="Tra cứu vé" />

      <div className="page-container grid gap-6 py-6 md:gap-8 md:py-8">
        <div className="mx-auto grid w-full max-w-2xl gap-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-base text-muted-foreground">
              Nhập mã đặt chỗ và email đã dùng khi đặt vé. Khách vãng lai không
              cần đăng nhập tài khoản.
            </p>
            <Badge tone="highlight">Dữ liệu mẫu</Badge>
          </div>

          <section
            aria-label="Biểu mẫu tra cứu vé"
            className="space-y-5 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
          >
            <h2 className="font-display text-[24px] leading-tight text-foreground md:text-[26px]">
              Thông tin tra cứu
            </h2>

            <form
              onSubmit={(event) => void handleSubmit(onSubmit)(event)}
              noValidate
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  label="Mã đặt chỗ"
                  required
                  error={errors.bookingCode?.message}
                >
                  {(control) => (
                    <Input
                      {...control}
                      type="text"
                      spellCheck={false}
                      autoComplete="off"
                      placeholder="SKC-20261220-8F2K…"
                      {...register('bookingCode')}
                    />
                  )}
                </Field>

                <Field
                  label="Email đặt vé"
                  required
                  error={errors.email?.message}
                >
                  {(control) => (
                    <Input
                      {...control}
                      type="email"
                      autoComplete="email"
                      spellCheck={false}
                      placeholder="khachhang@skycinema.vn…"
                      {...register('email')}
                    />
                  )}
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" loading={isSearching}>
                  {!isSearching && (
                    <Search className="size-4" aria-hidden="true" />
                  )}
                  <span>{isSearching ? 'Đang tra cứu…' : 'Tra cứu vé'}</span>
                </Button>
                <Button type="button" variant="ghost" onClick={handleFillDemo}>
                  Điền dữ liệu mẫu
                </Button>
              </div>
            </form>

            <div className="flex items-start gap-2.5 border-t border-border pt-4 text-sm text-muted-foreground">
              <ShieldCheck
                className="mt-0.5 size-4 shrink-0 text-highlight"
                aria-hidden="true"
              />
              <p>
                Hệ thống giới hạn tần suất tra cứu để bảo vệ thông tin; dữ liệu
                cá nhân được che một phần và không đưa email hoặc mã truy cập
                lên địa chỉ đường dẫn.
              </p>
            </div>

            {lookupError && (
              <div
                role="alert"
                className="rounded-control bg-destructive-soft px-4 py-3 text-sm font-semibold text-destructive"
              >
                {lookupError}
              </div>
            )}
          </section>

          {result && (
            <section
              aria-label="Kết quả tra cứu vé"
              className="space-y-4 rounded-panel border border-border border-l-4 border-l-highlight bg-card p-5 shadow-panel sm:p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-[24px] leading-tight text-foreground md:text-[26px]">
                  Thông tin vé hợp lệ
                </h2>
                <BookingStatusBadge status={result.status} />
              </div>

              <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Mã đặt chỗ</dt>
                  <dd className="m-0 mt-0.5 font-semibold tracking-wider text-foreground tabular-nums">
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
                  <dt className="text-muted-foreground">
                    Phim &amp; định dạng
                  </dt>
                  <dd className="m-0 mt-0.5 font-semibold text-foreground">
                    {result.movieTitle} ({result.formatLabel})
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Rạp &amp; thời gian</dt>
                  <dd className="m-0 mt-0.5 font-semibold text-foreground tabular-nums">
                    {result.cinemaName} · {result.roomName} ·{' '}
                    {formatDate(result.startsAtIso)} ·{' '}
                    {formatTime(result.startsAtIso)}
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
                  <dd className="m-0 mt-0.5 whitespace-nowrap text-base font-semibold text-highlight tabular-nums">
                    {formatPrice(result.totalVnd)}
                  </dd>
                </div>
              </dl>

              <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <Button asChild>
                  <Link
                    to={`/bookings/${result.bookingId}`}
                    state={{ fromLookup: true }}
                  >
                    <span>Xem chi tiết vé &amp; mã QR</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleResetLookup}
                >
                  Tra cứu mã khác
                </Button>
              </div>
            </section>
          )}
        </div>
      </div>
    </>
  );
}
