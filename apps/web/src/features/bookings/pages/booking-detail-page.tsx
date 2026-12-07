import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import {
  BookingNotFoundError,
  cancelBookingPreview,
  fetchBookingById,
} from '../bookings-api';
import { canCancelBooking } from '../bookings-logic';
import { BookingStatusBadge } from '../components/booking-status-badge';
import {
  formatShowtimeDateTime,
  formatVnd,
  seatTypeLabel,
} from '../seat-map-logic';

function SampleQrGraphic({ ticketCode }: { ticketCode: string }) {
  return (
    <div className="mx-auto flex w-fit flex-col items-center rounded-xl border border-border bg-white p-3.5">
      <svg
        width="160"
        height="160"
        viewBox="0 0 160 160"
        role="img"
        aria-label={`Mã QR vé mẫu ${ticketCode}`}
        className="text-slate-900"
      >
        <rect width="160" height="160" fill="#FFFFFF" />
        <rect x="12" y="12" width="40" height="40" fill="currentColor" />
        <rect x="18" y="18" width="28" height="28" fill="#FFFFFF" />
        <rect x="24" y="24" width="16" height="16" fill="currentColor" />

        <rect x="108" y="12" width="40" height="40" fill="currentColor" />
        <rect x="114" y="18" width="28" height="28" fill="#FFFFFF" />
        <rect x="120" y="24" width="16" height="16" fill="currentColor" />

        <rect x="12" y="108" width="40" height="40" fill="currentColor" />
        <rect x="18" y="114" width="28" height="28" fill="#FFFFFF" />
        <rect x="24" y="120" width="16" height="16" fill="currentColor" />

        <rect x="64" y="16" width="8" height="8" fill="currentColor" />
        <rect x="80" y="16" width="16" height="8" fill="currentColor" />
        <rect x="64" y="32" width="16" height="8" fill="currentColor" />
        <rect x="88" y="32" width="8" height="8" fill="currentColor" />
        <rect x="64" y="48" width="8" height="16" fill="currentColor" />
        <rect x="80" y="48" width="16" height="8" fill="currentColor" />

        <rect x="16" y="64" width="16" height="8" fill="currentColor" />
        <rect x="40" y="64" width="8" height="16" fill="currentColor" />
        <rect x="64" y="64" width="24" height="24" fill="#0369A1" />
        <rect x="70" y="70" width="12" height="12" fill="#FFFFFF" />
        <rect x="96" y="64" width="16" height="8" fill="currentColor" />
        <rect x="128" y="64" width="16" height="16" fill="currentColor" />

        <rect x="16" y="88" width="16" height="8" fill="currentColor" />
        <rect x="56" y="96" width="8" height="16" fill="currentColor" />
        <rect x="72" y="96" width="16" height="8" fill="currentColor" />
        <rect x="104" y="88" width="16" height="16" fill="currentColor" />
        <rect x="132" y="96" width="12" height="12" fill="currentColor" />

        <rect x="64" y="120" width="16" height="8" fill="currentColor" />
        <rect x="88" y="112" width="8" height="24" fill="currentColor" />
        <rect x="108" y="120" width="24" height="8" fill="currentColor" />
        <rect x="64" y="136" width="16" height="12" fill="currentColor" />
        <rect x="104" y="136" width="16" height="12" fill="currentColor" />
        <rect x="132" y="132" width="16" height="16" fill="currentColor" />
      </svg>
    </div>
  );
}

export default function BookingDetailPage() {
  const { id = 'demo-booking-01' } = useParams();
  const location = useLocation();
  const queryClient = useQueryClient();

  const fromLookup =
    typeof location.state === 'object' &&
    location.state !== null &&
    'fromLookup' in location.state &&
    Boolean((location.state as { fromLookup?: boolean }).fromLookup);

  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelSuccessMessage, setCancelSuccessMessage] = useState<
    string | null
  >(null);

  const bookingQuery = useQuery({
    queryKey: ['booking-detail', id],
    queryFn: () => fetchBookingById(id),
    retry: false,
  });

  if (bookingQuery.isPending) {
    return (
      <div className="space-y-4 py-6" role="status">
        <p className="text-sm font-semibold text-primary">
          Đang tải chi tiết đặt chỗ…
        </p>
        <div className="h-64 animate-pulse rounded-2xl border border-border bg-card" />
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
            : 'Không thể tải chi tiết đặt chỗ'}
        </h1>
        <p className="text-base text-muted-foreground">
          {bookingQuery.error instanceof Error
            ? bookingQuery.error.message
            : 'Vui lòng thử lại sau.'}
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link to={fromLookup ? '/lookup' : '/bookings'}>
              {fromLookup ? 'Tra cứu vé khác' : 'Về lịch sử đặt chỗ'}
            </Link>
          </Button>
          {!isNotFound && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void bookingQuery.refetch()}
            >
              Thử lại
            </Button>
          )}
        </div>
      </section>
    );
  }

  const booking = bookingQuery.data;
  const { date, time } = formatShowtimeDateTime(booking.startsAtIso);
  const cancelCheck = canCancelBooking(booking, Date.now());
  const isConfirmed = booking.status === 'confirmed';

  const handleConfirmCancel = async () => {
    if (isCancelling) return;
    setIsCancelling(true);
    setCancelError(null);
    try {
      const res = await cancelBookingPreview(booking.bookingId);
      queryClient.setQueryData(['booking-detail', id], res.booking);
      await queryClient.invalidateQueries({
        queryKey: ['bookings-history-all'],
      });
      setIsCancelOpen(false);
      setCancelSuccessMessage(
        res.refundedVnd > 0
          ? `Đã hủy đặt chỗ ${res.booking.bookingCode} trong phiên xem trước. Hoàn tiền giả lập toàn bộ: ${formatVnd(res.refundedVnd)}.`
          : `Đã hủy đặt chỗ ${res.booking.bookingCode} và giải phóng ghế trong phiên xem trước.`,
      );
    } catch (error) {
      setCancelError(
        error instanceof Error ? error.message : 'Không thể hủy đặt chỗ.',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="sky-page-enter space-y-6 py-6 sm:py-8">
      <div className="space-y-3">
        <Link
          to={fromLookup ? '/lookup' : '/bookings'}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{fromLookup ? 'Tra cứu vé khác' : 'Về lịch sử đặt chỗ'}</span>
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight tabular-nums text-foreground sm:text-[32px]">
            Chi tiết đặt chỗ {booking.bookingCode}
          </h1>
          <BookingStatusBadge
            status={booking.status}
            extraText={
              isConfirmed
                ? booking.checkInStatus === 'checked_in'
                  ? 'Đã check-in'
                  : 'Chưa check-in'
                : undefined
            }
          />
        </div>
      </div>

      {cancelSuccessMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-700/30 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <p className="text-emerald-900">{cancelSuccessMessage}</p>
        </div>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Cột trái: Thẻ vé điện tử QR thiết kế kiểu vé rạp */}
        <section
          aria-label="Vé điện tử QR"
          className="flex-1 overflow-hidden rounded-2xl border border-border bg-card"
        >
          {isConfirmed && booking.ticketCode ? (
            <>
              {/* Phần đầu vé nền xanh nhạt */}
              <div className="space-y-3 bg-sky-50/90 p-5 sm:p-6">
                <div className="space-y-1">
                  <h2 className="text-xl font-bold text-foreground">
                    {booking.movieTitle}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {booking.ageRating} · {booking.formatLabel}
                  </p>
                </div>

                <div className="flex flex-wrap items-baseline justify-between gap-4 pt-1">
                  <div className="space-y-0.5 text-sm">
                    <p className="font-semibold text-foreground">
                      {booking.cinemaName} · {booking.roomName}
                    </p>
                    <p className="font-semibold text-primary tabular-nums">
                      {date} · {time}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <span className="block text-sm text-muted-foreground">
                      Ghế
                    </span>
                    <span className="text-2xl font-extrabold text-primary tabular-nums">
                      {booking.seats.map((s) => s.code).join(', ')}
                    </span>
                  </div>
                </div>
              </div>

              {/* Đường xé vé đục lỗ */}
              <div className="relative flex items-center bg-card py-2">
                <span
                  aria-hidden="true"
                  className="-ml-3 h-6 w-6 shrink-0 rounded-full border border-border bg-background"
                />
                <div className="w-full border-t-2 border-dashed border-sky-200" />
                <span
                  aria-hidden="true"
                  className="-mr-3 h-6 w-6 shrink-0 rounded-full border border-border bg-background"
                />
              </div>

              {/* Phần mã QR và hướng dẫn check-in */}
              <div className="space-y-5 px-5 pb-6 pt-2 sm:px-6">
                <SampleQrGraphic ticketCode={booking.ticketCode} />

                <div className="space-y-1 text-center">
                  <span className="block text-sm text-muted-foreground">
                    Mã vé điện tử
                  </span>
                  <p className="text-2xl font-extrabold tracking-widest text-foreground tabular-nums">
                    {booking.ticketCode}
                  </p>
                  <p className="text-sm font-medium text-amber-800">
                    Vé xem trước dùng dữ liệu mẫu, chưa có giá trị vào rạp
                  </p>
                </div>

                <div className="space-y-1 border-t border-border pt-4 text-sm text-muted-foreground">
                  <p className="font-semibold text-foreground">
                    Hướng dẫn check-in
                  </p>
                  <p>
                    Xuất trình mã QR hoặc mã vé dạng chữ tại quầy soát vé trước
                    giờ chiếu 15 phút. Mỗi vé chỉ check-in một lần duy nhất.
                  </p>
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4 p-6 text-center sm:p-8">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-surface-subtle text-muted-foreground">
                <ShieldAlert className="h-7 w-7" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-semibold text-foreground">
                Không có vé QR hợp lệ
              </h2>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">
                {booking.status === 'pending_payment'
                  ? 'Đơn đặt chỗ đang chờ thanh toán. Vé QR chỉ được phát hành sau khi thanh toán xác nhận thành công.'
                  : 'Đơn đặt chỗ đã hủy hoặc hết hạn giữ ghế nên mã vé QR không còn hiệu lực.'}
              </p>
              {booking.status === 'pending_payment' && (
                <div className="pt-1">
                  <Button asChild>
                    <Link
                      to={`/payments?bookingId=${encodeURIComponent(booking.bookingId)}`}
                    >
                      Thanh toán ngay
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Cột phải: Chi tiết thanh toán & Chính sách hủy */}
        <section
          aria-label="Chi tiết đơn và chính sách hủy"
          className="flex-1 space-y-5 rounded-2xl border border-border bg-card p-5 sm:p-6"
        >
          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-foreground">
              Chi tiết thanh toán &amp; bản chụp giá
            </h2>
            <p className="text-sm text-muted-foreground">
              Khách hàng: {booking.customerNameMasked} (
              {booking.customerEmailMasked})
            </p>

            <ul className="m-0 list-none divide-y divide-border p-0 text-sm">
              {booking.seats.map((seat) => (
                <li
                  key={seat.code}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <span className="text-muted-foreground">
                    Ghế {seat.code} · {seatTypeLabel(seat.type)}
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-semibold text-foreground tabular-nums">
                    {formatVnd(seat.priceVnd)}
                  </span>
                </li>
              ))}
              {booking.combos.map((combo) => (
                <li
                  key={combo.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <span className="text-muted-foreground">
                    {combo.quantity} × {combo.name}
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-semibold text-foreground tabular-nums">
                    {formatVnd(combo.quantity * combo.priceVnd)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="flex items-baseline justify-between gap-2 border-t border-border pt-4">
              <span className="text-sm font-medium text-muted-foreground">
                Tổng cộng (thanh toán giả lập)
              </span>
              <span className="shrink-0 whitespace-nowrap text-xl font-extrabold text-foreground tabular-nums">
                {formatVnd(booking.totalVnd)}
              </span>
            </div>
          </div>

          <div className="space-y-1.5 border-t border-border pt-4 text-sm text-muted-foreground">
            <p className="font-semibold text-foreground">
              Chính sách hủy đặt chỗ
            </p>
            <p>
              Đơn đã thanh toán chỉ được hủy trước giờ chiếu ít nhất 60 phút,
              chưa check-in và được hoàn tiền giả lập toàn bộ. Đơn chưa thanh
              toán khi hủy sẽ giải phóng ghế ngay.
            </p>
            {!cancelCheck.allowed && cancelCheck.reason && (
              <p className="pt-1 font-medium text-amber-900">
                {cancelCheck.reason}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
            {cancelCheck.allowed && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCancelError(null);
                  setIsCancelOpen(true);
                }}
                className="border-red-700 text-red-700 hover:border-red-800 hover:bg-red-50"
              >
                Hủy đặt chỗ
              </Button>
            )}
            <Link
              to={fromLookup ? '/lookup' : '/bookings'}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold text-primary hover:underline"
            >
              {fromLookup ? 'Tra cứu vé khác' : 'Về lịch sử đặt chỗ'}
            </Link>
          </div>
        </section>
      </div>

      {/* Hộp thoại Xác nhận hủy đặt chỗ */}
      <Dialog
        open={isCancelOpen}
        onClose={() => {
          if (!isCancelling) setIsCancelOpen(false);
        }}
        title={`Xác nhận hủy đặt chỗ ${booking.bookingCode}`}
      >
        <div className="space-y-4 text-sm text-muted-foreground">
          <div className="space-y-1 border-b border-border pb-3">
            <p className="text-base font-bold text-foreground">
              {booking.movieTitle}
            </p>
            <p>
              {booking.cinemaName} · {booking.roomName} · {date} · {time}
            </p>
            <p>Ghế: {booking.seats.map((s) => s.code).join(', ')}</p>
            {booking.combos.length > 0 && (
              <p>
                Combo:{' '}
                {booking.combos
                  .map((c) => `${c.quantity} × ${c.name}`)
                  .join(', ')}
              </p>
            )}
          </div>

          <div className="space-y-1 rounded-xl bg-sky-50 p-3.5">
            <p className="font-semibold text-emerald-800">
              Đủ điều kiện hủy (trước giờ chiếu từ 60 phút và chưa check-in).
            </p>
            <p className="text-base font-bold text-foreground tabular-nums">
              {cancelCheck.isPaidRefund
                ? `Số tiền hoàn giả lập toàn bộ: ${formatVnd(booking.totalVnd)}`
                : 'Đơn chưa thanh toán sẽ giải phóng ghế ngay lập tức.'}
            </p>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl bg-red-50 p-3.5 text-red-800">
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
              aria-hidden="true"
            />
            <p className="text-red-800">
              Hành động này không thể hoàn tác. Các ghế sẽ được giải phóng ngay
              lập tức và mã vé QR hiện tại sẽ vô hiệu.
            </p>
          </div>

          {cancelError && (
            <p role="alert" className="text-sm font-medium text-danger">
              {cancelError}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isCancelling}
              onClick={() => setIsCancelOpen(false)}
            >
              Giữ lại đơn
            </Button>
            <Button
              type="button"
              disabled={isCancelling}
              onClick={() => void handleConfirmCancel()}
              className="bg-danger text-white hover:bg-red-800"
            >
              {isCancelling ? 'Đang xử lý…' : 'Xác nhận hủy đặt chỗ'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
