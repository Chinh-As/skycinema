import { useEffect, useRef } from 'react';
import { ArrowRight, Search, ShieldCheck } from 'lucide-react';
import {
  Form,
  Link,
  useActionData,
  useNavigate,
  useNavigation,
  type ActionFunctionArgs,
} from 'react-router';
import {
  lookupBookingRequestSchema,
  type LookupBookingSummary,
} from '@skycinema/contracts';
import { SkyBand } from '@/components/sky/sky-band';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { formatDate, formatPrice, formatTime } from '@/lib/format';
import { lookupGuestBooking } from '../bookings-api';
import { BookingStatusBadge } from '../components/booking-status-badge';

const SHORT_CODE_MESSAGE = 'Vui lòng nhập mã đặt chỗ (VD: SKC-20261220-8F2K).';
const DEFAULT_LOOKUP_ERROR = 'Không tìm thấy thông tin vé phù hợp.';

type LookupField = 'bookingCode' | 'email';

type TicketLookupActionData =
  | { kind: 'invalid'; fieldErrors: Partial<Record<LookupField, string>> }
  | { kind: 'error'; message: string }
  | { kind: 'success'; booking: LookupBookingSummary };

function readField(formData: FormData, name: LookupField): string {
  const value = formData.get(name);
  return typeof value === 'string' ? value : '';
}

// eslint-disable-next-line react-refresh/only-export-components -- route action colocated with its page
export async function ticketLookupAction({
  request,
}: ActionFunctionArgs): Promise<TicketLookupActionData> {
  const formData = await request.formData();
  const parsed = lookupBookingRequestSchema.safeParse({
    bookingCode: readField(formData, 'bookingCode'),
    email: readField(formData, 'email'),
  });

  if (!parsed.success) {
    const fieldErrors: Partial<Record<LookupField, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field !== 'bookingCode' && field !== 'email') continue;
      if (fieldErrors[field]) continue;
      fieldErrors[field] =
        field === 'bookingCode' && issue.code === 'too_small'
          ? SHORT_CODE_MESSAGE
          : issue.message;
    }
    return { kind: 'invalid', fieldErrors };
  }

  try {
    const booking = await lookupGuestBooking(
      parsed.data.bookingCode,
      parsed.data.email,
    );
    return { kind: 'success', booking };
  } catch (error) {
    return {
      kind: 'error',
      message: error instanceof Error ? error.message : DEFAULT_LOOKUP_ERROR,
    };
  }
}

export default function TicketLookupPage() {
  const actionData = useActionData<typeof ticketLookupAction>();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);

  const isSearching =
    navigation.state !== 'idle' && navigation.formMethod === 'POST';
  const visible = isSearching ? undefined : actionData;
  const fieldErrors = visible?.kind === 'invalid' ? visible.fieldErrors : {};
  const lookupError = visible?.kind === 'error' ? visible.message : null;
  const result = visible?.kind === 'success' ? visible.booking : null;

  useEffect(() => {
    if (!visible || visible.kind !== 'invalid') return;
    const first = (['bookingCode', 'email'] as const).find(
      (name) => visible.fieldErrors[name],
    );
    if (!first) return;
    const element = formRef.current?.elements.namedItem(first);
    if (element instanceof HTMLInputElement) element.focus();
  }, [visible]);

  const handleResetLookup = () => {
    formRef.current?.reset();
    void navigate('/lookup', { replace: true });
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
          </div>

          <section
            aria-label="Biểu mẫu tra cứu vé"
            className="space-y-5 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
          >
            <h2 className="font-display text-[24px] leading-tight text-foreground md:text-[26px]">
              Thông tin tra cứu
            </h2>

            <Form
              ref={formRef}
              method="post"
              noValidate
              className="space-y-4"
              onSubmit={(event) => {
                if (isSearching) event.preventDefault();
              }}
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field
                  label="Mã đặt chỗ"
                  required
                  error={fieldErrors.bookingCode}
                >
                  {(control) => (
                    <Input
                      {...control}
                      name="bookingCode"
                      type="text"
                      spellCheck={false}
                      autoComplete="off"
                      placeholder="SKC-20261220-8F2K…"
                    />
                  )}
                </Field>

                <Field label="Email đặt vé" required error={fieldErrors.email}>
                  {(control) => (
                    <Input
                      {...control}
                      name="email"
                      type="email"
                      autoComplete="email"
                      spellCheck={false}
                      placeholder="khachhang@skycinema.vn…"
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
              </div>
            </Form>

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
                  {result.status === 'confirmed'
                    ? 'Thông tin vé hợp lệ'
                    : 'Thông tin đặt chỗ'}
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
                  <dt className="text-muted-foreground">Phim</dt>
                  <dd className="m-0 mt-0.5 font-semibold text-foreground">
                    {result.movieTitle}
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
                    {result.seatCodes.join(', ')}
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
                    to={`/bookings/${result.id}`}
                    state={{ fromLookup: true }}
                  >
                    <span>
                      {result.status === 'confirmed'
                        ? 'Xem chi tiết vé & mã QR'
                        : 'Xem chi tiết đặt chỗ'}
                    </span>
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
