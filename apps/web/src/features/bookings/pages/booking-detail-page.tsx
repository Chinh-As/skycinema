import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { SkyBand } from '@/components/sky/sky-band';
import { useAuth } from '@/features/auth/auth-context';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import { formatDate, formatPrice, formatTime } from '@/lib/format';
import {
  BookingNotFoundError,
  cancelBookingRequest,
  cancelBookingPreview,
  createBookingPayment,
  fetchBookingById,
  retryBookingRefund,
} from '../bookings-api';
import { usePaymentDeadline } from '../use-payment-deadline';
import { canCancelBooking } from '../bookings-logic';
import { ticketCategoryLabel } from '../seat-map-logic';
import { BoardingPassTicket } from '../components/boarding-pass-ticket';

export default function BookingDetailPage() {
  const { bookingId, id } = useParams();
  const resolvedId = bookingId ?? id ?? 'demo-booking-01';
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { accessToken } = useAuth();
  const [isPaying, setIsPaying] = useState(false);
  const paymentStartingRef = useRef(false);
  const [isRetryingRefund, setIsRetryingRefund] = useState(false);

  const fromLookup =
    typeof location.state === 'object' &&
    location.state !== null &&
    'fromLookup' in location.state &&
    Boolean((location.state as { fromLookup?: boolean }).fromLookup);

  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelState, setCancelState] = useState<{
    id: string;
    isOpen: boolean;
    error: string | null;
    successMessage: string | null;
  }>({
    id: resolvedId,
    isOpen: false,
    error: null,
    successMessage: null,
  });
  const isCancelOpen =
    cancelState.id === resolvedId ? cancelState.isOpen : false;
  const cancelError = cancelState.id === resolvedId ? cancelState.error : null;
  const cancelSuccessMessage =
    cancelState.id === resolvedId ? cancelState.successMessage : null;
  const setIsCancelOpen = (open: boolean) =>
    setCancelState((prev) =>
      prev.id === resolvedId
        ? { ...prev, isOpen: open }
        : { id: resolvedId, isOpen: open, error: null, successMessage: null },
    );
  const setCancelError = (error: string | null) =>
    setCancelState((prev) =>
      prev.id === resolvedId
        ? { ...prev, error }
        : { id: resolvedId, isOpen: false, error, successMessage: null },
    );
  const setCancelSuccessMessage = (successMessage: string | null) =>
    setCancelState((prev) =>
      prev.id === resolvedId
        ? { ...prev, successMessage }
        : { id: resolvedId, isOpen: false, error: null, successMessage },
    );

  const bookingQuery = useQuery({
    queryKey: ['booking-detail', resolvedId, Boolean(accessToken)],
    queryFn: ({ signal }) =>
      fetchBookingById(resolvedId, { accessToken, signal }),
    staleTime: 0,
    refetchOnMount: 'always',
    retry: false,
  });

  const paymentWindow = usePaymentDeadline(
    bookingQuery.data,
    bookingQuery.dataUpdatedAt,
    bookingQuery.refetch,
  );
  if (bookingQuery.isPending) {
    return (
      <>
        <title>Chi tiết vé · SkyCinema</title>
        <SkyBand title="Chi tiết vé" />
        <div className="page-container py-6 md:py-8">
          <SkeletonGroup
            label="Đang tải chi tiết đặt chỗ"
            className="grid gap-4"
          >
            <Skeleton className="h-72 w-full rounded-panel" />
            <Skeleton className="h-40 w-full rounded-panel" />
          </SkeletonGroup>
        </div>
      </>
    );
  }

  if (bookingQuery.isError) {
    const isNotFound = bookingQuery.error instanceof BookingNotFoundError;
    return (
      <>
        <title>Chi tiết vé · SkyCinema</title>
        <SkyBand title="Chi tiết vé" />
        <div className="page-container py-8">
          <div className="rounded-panel border border-border bg-card shadow-panel">
            <EmptyState
              variant={isNotFound ? 'not-found' : 'error'}
              headingLevel={2}
              title={
                isNotFound
                  ? 'Không tìm thấy đơn đặt chỗ'
                  : 'Không thể tải chi tiết đặt chỗ'
              }
              description={
                bookingQuery.error instanceof Error
                  ? bookingQuery.error.message
                  : 'Vui lòng thử lại sau.'
              }
              action={
                <>
                  <Button asChild>
                    <Link to={fromLookup ? '/lookup' : '/bookings'}>
                      {fromLookup ? 'Tra cứu vé khác' : 'Về danh sách vé'}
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
                </>
              }
            />
          </div>
        </div>
      </>
    );
  }

  const booking = bookingQuery.data;
  // eslint-disable-next-line react-hooks/purity
  const nowMs = Date.now();
  const referenceNowMs = nowMs + paymentWindow.offset;
  const cancelCheck = canCancelBooking(booking, referenceNowMs);
  const canRetryPayment =
    booking.visibility === 'full' && paymentWindow.isOpen();

  const handleContinuePayment = async () => {
    if (
      !canRetryPayment ||
      !paymentWindow.isOpen() ||
      paymentStartingRef.current
    )
      return;
    paymentStartingRef.current = true;
    setIsPaying(true);
    try {
      const payment = await createBookingPayment(booking.bookingId, {
        accessToken,
      });
      let targetPath = `/payments?bookingRef=${encodeURIComponent(booking.bookingCode)}`;
      try {
        const parsedUrl = new URL(payment.checkoutUrl, window.location.origin);
        if (parsedUrl.pathname.startsWith('/')) {
          targetPath = `${parsedUrl.pathname}${parsedUrl.search}`;
        }
      } catch {
        // Keep the local booking reference when the checkout URL is invalid.
      }
      navigate(targetPath);
    } catch (error) {
      toast({
        title: 'Không thể khởi tạo thanh toán',
        description:
          error instanceof Error ? error.message : 'Vui lòng thử lại.',
        variant: 'error',
      });
    } finally {
      paymentStartingRef.current = false;
      setIsPaying(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (isCancelling) return;
    setIsCancelling(true);
    setCancelError(null);
    try {
      let message: string;
      if (booking.demoMode) {
        const res = await cancelBookingPreview(booking.bookingId);
        queryClient.setQueryData(
          ['booking-detail', resolvedId, Boolean(accessToken)],
          res.booking,
        );
        message =
          res.refundedVnd > 0
            ? `Đã hủy đặt chỗ ${res.booking.bookingCode}. Hoàn tiền giả lập toàn bộ: ${formatPrice(res.refundedVnd)}.`
            : `Đã hủy đặt chỗ ${res.booking.bookingCode} và giải phóng ghế.`;
      } else {
        const res = await cancelBookingRequest(booking.bookingId, {
          accessToken,
        });
        await bookingQuery.refetch();
        message =
          res.refundStatus === 'none'
            ? `Đã hủy đơn ${booking.bookingCode} và giải phóng ghế.`
            : res.refundStatus === 'refunded'
              ? `Đã hủy đơn ${booking.bookingCode}; hoàn tiền ${formatPrice(res.refundAmountVnd)} thành công.`
              : res.refundStatus === 'failed'
                ? `Đơn ${booking.bookingCode} đã hủy; hoàn tiền thất bại và có thể thử lại.`
                : `Đơn ${booking.bookingCode} đã hủy; yêu cầu hoàn tiền đang được xử lý.`;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['bookings-history-all'] }),
        queryClient.invalidateQueries({
          queryKey: ['showtime-seat-map', booking.showtimeId],
        }),
        queryClient.invalidateQueries({ queryKey: ['live-payment'] }),
      ]);
      setIsCancelOpen(false);
      setCancelSuccessMessage(message);
      toast({
        title: 'Đã hủy đặt chỗ',
        description: message,
        variant: booking.demoMode ? 'info' : 'success',
      });
    } catch (error) {
      setCancelError(
        error instanceof Error ? error.message : 'Không thể hủy đặt chỗ.',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  const handleRetryRefund = async () => {
    if (isRetryingRefund) return;
    setIsRetryingRefund(true);
    try {
      const result = await retryBookingRefund(booking.bookingId, {
        accessToken,
      });
      await bookingQuery.refetch();
      toast({
        title:
          result.refundStatus === 'refunded'
            ? 'Đã hoàn tiền'
            : 'Đang xử lý hoàn tiền',
        description:
          result.refundStatus === 'failed'
            ? 'Payment vẫn báo lỗi; bạn có thể thử lại sau.'
            : `Trạng thái hoàn tiền: ${result.refundStatus}.`,
        variant: result.refundStatus === 'failed' ? 'error' : 'success',
      });
    } catch (error) {
      toast({
        title: 'Không thể thử lại hoàn tiền',
        description:
          error instanceof Error ? error.message : 'Vui lòng thử lại sau.',
        variant: 'error',
      });
    } finally {
      setIsRetryingRefund(false);
    }
  };

  return (
    <>
      <title>Chi tiết vé · {booking.bookingCode} · SkyCinema</title>
      <SkyBand title="Chi tiết vé" />

      <div className="page-container grid gap-6 py-6 md:gap-8 md:py-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="min-h-11 sm:min-h-9"
          >
            <Link to={fromLookup ? '/lookup' : '/bookings'}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>{fromLookup ? 'Tra cứu vé khác' : 'Về vé của tôi'}</span>
            </Link>
          </Button>
        </div>

        {cancelSuccessMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-panel border border-status-active/30 bg-success-soft px-4 py-3 text-sm font-semibold text-success"
          >
            <CheckCircle2
              className="mt-0.5 size-5 shrink-0"
              aria-hidden="true"
            />
            <p>{cancelSuccessMessage}</p>
          </div>
        )}

        <BoardingPassTicket
          bookingCode={booking.bookingCode}
          ticketCode={booking.ticketCode}
          status={booking.status}
          checkInStatus={booking.checkInStatus}
          isSampleData={booking.demoMode}
          movieTitle={booking.movieTitle}
          ageRating={booking.ageRating}
          format={booking.formatLabel}
          cinemaName={booking.cinemaName}
          roomName={booking.roomName}
          startsAtIso={booking.startsAtIso}
          seatLabels={booking.seats.map(
            (s) =>
              s.code +
              ' · ' +
              ticketCategoryLabel(s.seatCount, Boolean(s.isStudent)),
          )}
          combos={booking.combos.map((c) => ({
            id: c.id,
            name: c.name,
            quantity: c.quantity,
            unitPriceVnd: c.priceVnd,
            lineTotalVnd: c.quantity * c.priceVnd,
          }))}
          priceSnapshot={{
            ticketSubtotalVnd: booking.seatsSubtotalVnd,
            comboSubtotalVnd: booking.combosSubtotalVnd,
            totalVnd: booking.totalVnd,
          }}
          visibility={booking.visibility ?? 'masked'}
          maskedCustomer={{
            fullName: booking.customerNameMasked,
            email: booking.customerEmailMasked,
            phone: booking.customerPhoneDisplay,
          }}
          qrPayload={booking.qrPayload ?? booking.ticketCode}
          tickets={booking.tickets}
          onContinuePayment={
            canRetryPayment ? () => void handleContinuePayment() : undefined
          }
          isPaying={isPaying}
        />

        <section
          aria-label="Chính sách hủy và thao tác"
          className="flex flex-col justify-between gap-4 rounded-panel border border-border bg-card p-5 shadow-panel sm:flex-row sm:items-center sm:p-6"
        >
          <div className="space-y-1 text-sm text-muted-foreground">
            <h3 className="font-sans text-lg font-semibold text-foreground">
              Chính sách hủy đặt chỗ
            </h3>
            <p>
              Đơn đã thanh toán chỉ được hủy trước giờ chiếu ít nhất 60 phút,
              chưa check-in và được hoàn tiền giả lập toàn bộ. Đơn chưa thanh
              toán khi hủy sẽ giải phóng ghế ngay.
            </p>
            <p>
              Nếu rạp không thể phục vụ do sự cố, quản lý rạp sẽ hủy suất, vô
              hiệu vé và hoàn toàn bộ tiền vé cùng combo, kể cả sát giờ chiếu
              hoặc vé đã check-in. Giới hạn 60 phút chỉ áp dụng khi khách tự
              hủy. Bạn sẽ nhận email thông báo; thanh toán/hoàn tiền hiện là mô
              phỏng.
            </p>
            {!cancelCheck.allowed && cancelCheck.reason && (
              <p className="pt-1 font-semibold text-status-draft">
                {cancelCheck.reason}
              </p>
            )}
            {booking.status === 'cancelled' &&
              booking.refundStatus &&
              booking.refundStatus !== 'none' && (
                <p className="pt-1 font-semibold text-foreground">
                  Trạng thái hoàn tiền: {booking.refundStatus} ·{' '}
                  {formatPrice(booking.refundAmountVnd ?? 0)}
                </p>
              )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-3">
            {booking.status === 'pending_payment' &&
              booking.visibility === 'full' &&
              !canRetryPayment && (
                <p role="status">
                  Đã hết thời gian thanh toán. Vui lòng kiểm tra trạng thái đơn.
                </p>
              )}
            {canRetryPayment && (
              <Button
                type="button"
                loading={isPaying}
                disabled={isPaying}
                onClick={() => void handleContinuePayment()}
              >
                Tiếp tục thanh toán
              </Button>
            )}
            {!booking.demoMode &&
              booking.status === 'cancelled' &&
              ['pending', 'failed'].includes(booking.refundStatus ?? '') && (
                <Button
                  type="button"
                  variant="outline"
                  loading={isRetryingRefund}
                  disabled={isRetryingRefund}
                  onClick={() => void handleRetryRefund()}
                >
                  Thử lại hoàn tiền
                </Button>
              )}
            {(booking.demoMode ||
              booking.status === 'confirmed' ||
              booking.status === 'pending_payment') &&
              cancelCheck.allowed &&
              booking.visibility === 'full' && (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => {
                    setCancelError(null);
                    setIsCancelOpen(true);
                  }}
                >
                  Hủy đặt chỗ
                </Button>
              )}
          </div>
        </section>

        <Dialog
          open={isCancelOpen}
          onClose={() => {
            if (!isCancelling) setIsCancelOpen(false);
          }}
          title={`Xác nhận hủy đặt chỗ ${booking.bookingCode}`}
          footer={
            <>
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
                variant="danger"
                loading={isCancelling}
                disabled={isCancelling}
                onClick={() => void handleConfirmCancel()}
              >
                {isCancelling ? 'Đang xử lý…' : 'Xác nhận hủy đặt chỗ'}
              </Button>
            </>
          }
        >
          <div className="space-y-4 text-sm text-muted-foreground">
            <div className="space-y-1 border-b border-border pb-3">
              <p className="text-base font-semibold text-foreground">
                {booking.movieTitle}
              </p>
              <p className="tabular-nums">
                {booking.cinemaName} · {booking.roomName} ·{' '}
                {formatDate(booking.startsAtIso)} ·{' '}
                {formatTime(booking.startsAtIso)}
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

            <div className="space-y-1 rounded-control bg-accent p-3.5 text-accent-foreground">
              <p className="font-semibold">
                {cancelCheck.isPaidRefund
                  ? 'Đủ điều kiện hủy (trước giờ chiếu từ 60 phút và chưa check-in).'
                  : 'Đơn chưa thanh toán sẽ giải phóng ghế ngay lập tức.'}
              </p>
              {cancelCheck.isPaidRefund && (
                <p className="text-base font-semibold text-foreground tabular-nums">
                  Số tiền hoàn toàn bộ: {formatPrice(booking.totalVnd)}
                </p>
              )}
            </div>

            <div className="flex items-start gap-2.5 rounded-control bg-destructive-soft p-3.5 text-destructive">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <p>
                Hành động này không thể hoàn tác. Các ghế sẽ được giải phóng
                ngay lập tức và mã vé QR hiện tại sẽ vô hiệu.
              </p>
            </div>

            {cancelError && (
              <p
                role="alert"
                className="text-sm font-semibold text-destructive"
              >
                {cancelError}
              </p>
            )}
          </div>
        </Dialog>
      </div>
    </>
  );
}
