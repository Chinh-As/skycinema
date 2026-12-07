import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { fetchBookingsList } from '../bookings-api';
import { BookingStatusBadge } from '../components/booking-status-badge';
import {
  computeRemainingHoldSeconds,
  formatCountdown,
  formatShowtimeDateTime,
  formatVnd,
} from '../seat-map-logic';

const PAGE_SIZE = 4;

export default function BookingHistoryPage() {
  const [activeTab, setActiveTab] = useState<'upcoming' | 'history'>(
    'upcoming',
  );
  const [page, setPage] = useState(1);

  const allBookingsQuery = useQuery({
    queryKey: ['bookings-history-all'],
    queryFn: () => fetchBookingsList(),
  });

  if (allBookingsQuery.isPending) {
    return (
      <div className="space-y-4 py-6" role="status">
        <p className="text-sm font-semibold text-primary">
          Đang tải danh sách đặt chỗ…
        </p>
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-card" />
        <div className="h-28 animate-pulse rounded-2xl border border-border bg-card" />
      </div>
    );
  }

  if (allBookingsQuery.isError) {
    return (
      <section className="mx-auto my-8 max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-bold leading-snug text-foreground">
          Không thể tải lịch sử đặt chỗ
        </h1>
        <p className="text-base text-muted-foreground">
          Vui lòng thử lại sau ít phút.
        </p>
        <Button type="button" onClick={() => void allBookingsQuery.refetch()}>
          Thử lại
        </Button>
      </section>
    );
  }

  const allBookings = allBookingsQuery.data;
  const upcomingList = allBookings.filter(
    (b) =>
      b.status === 'confirmed' ||
      b.status === 'pending_payment' ||
      b.status === 'holding',
  );
  const historyList = allBookings.filter(
    (b) => b.status === 'cancelled' || b.status === 'expired',
  );

  const currentList = activeTab === 'upcoming' ? upcomingList : historyList;
  const totalPages = Math.max(1, Math.ceil(currentList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedBookings = currentList.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  const handleSelectTab = (tab: 'upcoming' | 'history') => {
    setActiveTab(tab);
    setPage(1);
  };

  return (
    <div className="sky-page-enter space-y-6 py-6 sm:py-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-[32px]">
            Vé và lịch sử đặt chỗ
          </h1>
          <p className="text-base text-muted-foreground">
            Theo dõi vé sắp chiếu, tiếp tục đơn đang chờ hoặc xem lịch sử hoàn
            tiền.
          </p>
        </div>

        <Button asChild className="shrink-0 gap-2 self-start sm:self-center">
          <Link to="/showtimes/demo-showtime-01/seats">
            <Ticket className="h-4 w-4" aria-hidden="true" />
            <span>Đặt vé mới</span>
          </Link>
        </Button>
      </div>

      {/* Bộ chuyển tab dạng segmented control liền khối */}
      <div
        role="tablist"
        aria-label="Phân loại đặt chỗ"
        className="inline-flex rounded-xl bg-sky-100/80 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'upcoming'}
          onClick={() => handleSelectTab('upcoming')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition-[background-color,color,box-shadow] duration-150 ${
            activeTab === 'upcoming'
              ? 'bg-card text-sky-950 shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Sắp tới ({upcomingList.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => handleSelectTab('history')}
          className={`min-h-10 rounded-lg px-4 text-sm font-semibold transition-[background-color,color,box-shadow] duration-150 ${
            activeTab === 'history'
              ? 'bg-card text-sky-950 shadow-xs'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          Lịch sử ({historyList.length})
        </button>
      </div>

      {pagedBookings.length === 0 ? (
        <section className="space-y-3 rounded-2xl border border-border bg-card p-8 text-center">
          <p className="text-base font-semibold text-foreground">
            Chưa có đơn đặt chỗ nào trong mục này
          </p>
          <p className="text-sm text-muted-foreground">
            Hãy chọn phim và suất chiếu phù hợp để bắt đầu đặt vé.
          </p>
          <div className="pt-1">
            <Button asChild>
              <Link to="/showtimes/demo-showtime-01/seats">Đặt vé mới</Link>
            </Button>
          </div>
        </section>
      ) : (
        <div className="space-y-4">
          {pagedBookings.map((booking) => {
            const { date, time } = formatShowtimeDateTime(booking.startsAtIso);
            const seatTotalCount = booking.seats.reduce(
              (sum, s) => sum + s.seatCount,
              0,
            );
            const remainingHold =
              booking.status === 'pending_payment'
                ? computeRemainingHoldSeconds(
                    booking.holdExpiresAtIso,
                    Date.now(),
                  )
                : 0;

            return (
              <article
                key={booking.bookingId}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 transition-[border-color] duration-150 hover:border-sky-300 md:flex-row md:items-center"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-bold tracking-wider text-primary tabular-nums">
                      {booking.bookingCode}
                    </span>
                    <BookingStatusBadge
                      status={booking.status}
                      extraText={
                        booking.status === 'pending_payment' &&
                        remainingHold > 0
                          ? `Còn ${formatCountdown(remainingHold)}`
                          : booking.status === 'cancelled'
                            ? 'Hoàn tiền giả lập'
                            : undefined
                      }
                    />
                  </div>

                  <h2 className="text-xl font-semibold text-foreground">
                    {booking.movieTitle}
                  </h2>

                  <p className="text-sm text-muted-foreground">
                    {booking.cinemaName} · {booking.roomName} ·{' '}
                    <strong className="font-semibold text-foreground tabular-nums">
                      {date} · {time}
                    </strong>
                  </p>

                  <p className="text-sm text-muted-foreground">
                    Ghế: {booking.seats.map((s) => s.code).join(', ')} (
                    {seatTotalCount} chỗ)
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-3 border-t border-border pt-3 md:items-end md:border-t-0 md:pt-0">
                  <div className="md:text-right">
                    <span className="block text-sm text-muted-foreground">
                      Tổng cộng
                    </span>
                    <span className="whitespace-nowrap text-xl font-extrabold text-foreground tabular-nums">
                      {formatVnd(booking.totalVnd)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    {booking.status === 'pending_payment' ? (
                      <>
                        <Button asChild>
                          <Link
                            to={`/payments?bookingId=${encodeURIComponent(booking.bookingId)}`}
                          >
                            Tiếp tục thanh toán
                          </Link>
                        </Button>
                        <Link
                          to={`/bookings/${booking.bookingId}`}
                          className="inline-flex min-h-10 items-center px-2 text-sm font-semibold text-primary hover:underline"
                        >
                          Chi tiết
                        </Link>
                      </>
                    ) : (
                      <Button asChild variant="outline">
                        <Link to={`/bookings/${booking.bookingId}`}>
                          {booking.status === 'confirmed'
                            ? 'Xem chi tiết vé'
                            : 'Chi tiết'}
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Phân trang */}
      {totalPages > 1 && (
        <div
          aria-label="Phân trang danh sách đặt chỗ"
          className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm"
        >
          <span className="text-muted-foreground tabular-nums">
            Trang {safePage} / {totalPages} ({currentList.length} đơn)
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-10 px-3"
            >
              Trước
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-10 px-3"
            >
              Sau
            </Button>
          </div>
        </div>
      )}

      {/* Gợi ý tra cứu khách vãng lai */}
      <aside className="flex flex-col justify-between gap-3 rounded-2xl bg-sky-100/60 px-5 py-4 sm:flex-row sm:items-center">
        <p className="text-sm text-foreground">
          Đặt vé không cần tài khoản? Khách vãng lai có thể tra cứu nhanh bằng
          mã đặt chỗ và email.
        </p>
        <Link
          to="/lookup"
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
        >
          <span>Tra cứu vé ngay</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </aside>
    </div>
  );
}
