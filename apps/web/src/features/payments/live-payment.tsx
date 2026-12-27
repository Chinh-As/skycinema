import { useState, useEffect, useRef } from 'react';
import { BoardingPassQrGraphic } from '../bookings/components/boarding-pass-qr';
import { HoldCountdownCard } from '../bookings/components/hold-countdown-card';
import {
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
} from '../bookings/seat-map-logic';
import { simulateBookingPayment } from '../bookings/bookings-api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useLocation } from 'react-router';
import { SkyBand } from '../../components/sky/sky-band';
import { Button } from '../../components/ui/button';
import { formatPrice } from '../../lib/format';
import { useAuth } from '../auth/auth-context';
import {
  fetchBookingById,
  fetchBookingPaymentStatus,
} from '../bookings/bookings-api';

export default function LivePayment({ reference }: { reference: string }) {
  const { accessToken } = useAuth();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const serverClockOffsetMsRef = useRef(0);
  const invalidatedBookingIdRef = useRef<string | null>(null);
  const query = useQuery({
    queryKey: ['live-payment', reference, Boolean(accessToken)],
    queryFn: async ({ signal }) => {
      const options = { signal, accessToken };
      const booking = await fetchBookingById(reference, options);
      const transaction =
        booking.status === 'pending_payment' && booking.paymentTransactionRef
          ? await fetchBookingPaymentStatus(
              booking.bookingId,
              booking.paymentTransactionRef,
              options,
            )
          : null;
      return { booking, transaction };
    },
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) =>
      state.status === 'error' ||
      state.data?.booking.status !== 'pending_payment' ||
      state.data.transaction?.status === 'failed' ||
      state.data.transaction?.status === 'expired'
        ? false
        : 3000,
  });
  const [now, setNow] = useState(Date.now);
  const serverNowIso = query.data?.booking.serverNowIso ?? undefined;
  const expires = query.data?.booking.holdExpiresAtIso;
  const deadline = expires ? Date.parse(expires) : 0;
  const waiting = query.data?.transaction?.status === 'pending';
  const currentBookingId = query.data?.booking.bookingId;
  const currentShowtimeId = query.data?.booking.showtimeId;
  const currentStatus = query.data?.booking.status;
  useEffect(() => {
    if (serverNowIso) {
      serverClockOffsetMsRef.current = computeServerClockOffsetMs(
        serverNowIso,
        Date.now(),
      );
    }
  }, [serverNowIso]);
  useEffect(() => {
    if (
      currentBookingId &&
      currentStatus &&
      currentStatus !== 'pending_payment' &&
      invalidatedBookingIdRef.current !== currentBookingId
    ) {
      invalidatedBookingIdRef.current = currentBookingId;
      void queryClient.invalidateQueries({ queryKey: ['booking-detail'] });
      void queryClient.invalidateQueries({
        queryKey: ['bookings-history-all'],
      });
      if (currentShowtimeId) {
        void queryClient.invalidateQueries({
          queryKey: ['showtime-seat-map', currentShowtimeId],
        });
      }
    }
  }, [currentBookingId, currentShowtimeId, currentStatus, queryClient]);
  useEffect(() => {
    if (!waiting) return;
    // Sync the countdown immediately so a fresh deadline never renders stale.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    if (deadline > 0 && Date.now() + serverClockOffsetMsRef.current >= deadline)
      return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (deadline > 0 && current + serverClockOffsetMsRef.current >= deadline)
        clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [waiting, deadline]);
  const simulation = useMutation({
    mutationFn: async (status: 'succeeded' | 'failed') => {
      const current = query.data;
      if (!current?.transaction) throw Error('Thiếu giao dịch');
      await simulateBookingPayment(
        current.booking.bookingId,
        current.transaction.paymentTransactionId,
        status,
        accessToken,
      );
    },
    onSettled: async () => {
      await query.refetch();
      void queryClient.invalidateQueries({ queryKey: ['booking-detail'] });
      void queryClient.invalidateQueries({
        queryKey: ['bookings-history-all'],
      });
      const showtimeId = query.data?.booking.showtimeId;
      if (showtimeId) {
        void queryClient.invalidateQueries({
          queryKey: ['showtime-seat-map', showtimeId],
        });
      }
    },
  });
  const { reset: resetSimulation } = simulation;
  const paymentTransactionId = query.data?.transaction?.paymentTransactionId;
  useEffect(() => {
    resetSimulation();
  }, [reference, paymentTransactionId, resetSimulation]);
  if (query.isPending)
    return (
      <p role="status" className="page-container py-10">
        Đang kiểm tra đơn đặt vé…
      </p>
    );
  if (query.isError)
    return (
      <div className="page-container space-y-4 py-10">
        <p role="alert">Chưa đọc được đơn. Hãy kiểm tra lại phiên đặt vé.</p>
        <Button onClick={() => void query.refetch()}>Thử lại</Button>{' '}
        <Link to="/lookup">Tra cứu vé</Link>
      </div>
    );
  const { booking, transaction } = query.data;
  const pending = booking.status === 'pending_payment';
  const failed = pending && transaction?.status === 'failed';
  const expired =
    booking.status === 'expired' || transaction?.status === 'expired';
  const finished = !pending || failed || expired;
  if (finished && !pathname.endsWith('/result'))
    return (
      <Navigate
        replace
        to={
          '/payments/result?bookingRef=' +
          encodeURIComponent(booking.bookingCode)
        }
      />
    );
  let title = 'Đang chờ thanh toán';
  if (booking.status === 'confirmed') title = 'Đặt vé thành công';
  else if (booking.status === 'cancelled') title = 'Đơn đã hủy';
  else if (booking.status === 'expired' || transaction?.status === 'expired')
    title = 'Đã hết hạn thanh toán';
  else if (failed) title = 'Thanh toán thất bại';
  else if (transaction?.status === 'succeeded') title = 'Đang xác nhận đặt vé';
  return (
    <>
      <SkyBand title={title} />
      <div className="page-container py-8">
        <section className="mx-auto max-w-xl space-y-4 rounded-panel border border-border bg-card p-6 shadow-panel">
          <p role="status" className="text-muted-foreground">
            {booking.bookingCode} · {title}
          </p>
          <h2 className="font-display text-2xl">{booking.movieTitle}</h2>
          <p>
            {booking.cinemaName} · {booking.roomName}
          </p>
          <p>Ghế {booking.seats.map((seat) => seat.code).join(', ')}</p>
          <p>
            Suất chiếu{' '}
            {new Date(booking.startsAtIso).toLocaleString('vi-VN', {
              timeZone: 'Asia/Ho_Chi_Minh',
            })}
          </p>
          {booking.combos?.map((item) => (
            <p key={item.id}>
              {item.quantity} × {item.name} ·{' '}
              {formatPrice(item.priceVnd * item.quantity)}
            </p>
          ))}
          {booking.status === 'confirmed' && booking.qrPayload && (
            <BoardingPassQrGraphic payload={booking.qrPayload} />
          )}
          <p className="text-xl font-semibold">
            Tổng tiền {formatPrice(booking.totalVnd)}
          </p>
          {!finished && booking.holdExpiresAtIso && (
            <p>
              Hạn giữ ghế{' '}
              {new Date(booking.holdExpiresAtIso).toLocaleTimeString('vi-VN', {
                timeZone: 'Asia/Ho_Chi_Minh',
              })}
              . Trang tự cập nhật khi có kết quả.
            </p>
          )}
          {waiting && deadline > 0 && (
            <HoldCountdownCard
              remainingSeconds={computeRemainingHoldSeconds(
                booking.holdExpiresAtIso,
                // eslint-disable-next-line react-hooks/refs
                now + serverClockOffsetMsRef.current,
              )}
              isExpired={expired}
              subtitle="Trang tự cập nhật khi có kết quả thanh toán."
              className="rounded-control border border-border"
            />
          )}
          {waiting && transaction?.gateway === 'momo_sandbox' && (
            <div className="space-y-3">
              <p>
                MoMo Sandbox — giao dịch thử nghiệm, không sử dụng tiền thật.
                Trang tự kiểm tra kết quả từ máy chủ.
              </p>
              {transaction.gatewayCheckoutUrl &&
              (() => {
                try {
                  const url = new URL(transaction.gatewayCheckoutUrl);
                  return (
                    url.origin === 'https://test-payment.momo.vn' &&
                    !url.username &&
                    !url.password
                  );
                } catch {
                  return false;
                }
              })() ? (
                <Button asChild>
                  <a href={transaction.gatewayCheckoutUrl} rel="noreferrer">
                    Mở MoMo Sandbox
                  </a>
                </Button>
              ) : (
                <p role="status">Đang khởi tạo giao dịch MoMo Sandbox…</p>
              )}
            </div>
          )}
          {waiting &&
            transaction?.gateway !== 'momo_sandbox' &&
            booking.canSimulatePayment &&
            // eslint-disable-next-line react-hooks/refs
            deadline > now + serverClockOffsetMsRef.current && (
              <div className="space-y-3">
                <p>Thanh toán thử nghiệm, không trừ tiền.</p>
                <div className="flex flex-wrap gap-3">
                  <Button
                    disabled={simulation.isPending || simulation.isSuccess}
                    onClick={() => simulation.mutate('succeeded')}
                  >
                    Xác nhận thanh toán
                  </Button>
                  <Button
                    variant="outline"
                    disabled={simulation.isPending || simulation.isSuccess}
                    onClick={() => simulation.mutate('failed')}
                  >
                    Mô phỏng thất bại
                  </Button>
                </div>
                {simulation.isError && (
                  <p role="alert">
                    Chưa xác nhận được giao dịch. Hãy kiểm tra lại trạng thái
                    đơn.
                  </p>
                )}
              </div>
            )}
          <Button asChild>
            <Link to={'/bookings/' + encodeURIComponent(booking.bookingId)}>
              {booking.ticketCode
                ? 'Xem vé điện tử'
                : failed
                  ? 'Quay lại đơn để thử lại'
                  : 'Xem chi tiết đơn'}
            </Link>
          </Button>
        </section>
      </div>
    </>
  );
}
