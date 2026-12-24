import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Ticket } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SkyBand } from '@/components/sky/sky-band';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { Tabs, tabPanelProps } from '@/components/ui/tabs';
import { useDemoState } from '@/hooks/use-demo-state';
import { useAuth } from '@/features/auth/auth-context';
import { formatDate, formatPrice, formatTime } from '@/lib/format';
import { fetchBookingsList } from '../bookings-api';
import { BookingStatusBadge } from '../components/booking-status-badge';
import {
  computeRemainingHoldSeconds,
  formatCountdown,
} from '../seat-map-logic';

const DEFAULT_PAGE_SIZE = 4;

function TicketStubVisual() {
  return (
    <svg
      width="52"
      height="56"
      viewBox="0 0 52 56"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="2"
        y="2"
        width="48"
        height="52"
        rx="10"
        fill="var(--accent)"
        stroke="var(--border)"
      />
      <rect x="10" y="10" width="32" height="10" rx="3" fill="var(--primary)" />
      <circle cx="10" cy="30" r="2.5" fill="var(--highlight)" />
      <rect
        x="16"
        y="28.5"
        width="22"
        height="3"
        rx="1.5"
        fill="var(--highlight)"
      />
      <rect
        x="10"
        y="38"
        width="20"
        height="3"
        rx="1.5"
        fill="var(--muted-foreground)"
      />
      <rect x="10" y="44" width="14" height="3" rx="1.5" fill="var(--border)" />
    </svg>
  );
}

export default function BookingHistoryPage() {
  const [activeTab, setActiveTab] = useState<'upcoming' | 'history'>(
    'upcoming',
  );
  const [page, setPage] = useState(1);
  const demo = useDemoState();
  const { user } = useAuth();
  const pageSize = demo.pageSize ?? DEFAULT_PAGE_SIZE;

  const allBookingsQuery = useQuery({
    queryKey: ['bookings-history-all', user?.id ?? null],
    queryFn: () => fetchBookingsList(),
  });

  if (demo.state === 'loading' || allBookingsQuery.isPending) {
    return (
      <>
        <title>Vé của tôi · SkyCinema</title>
        <SkyBand title="Vé của tôi" />
        <div className="page-container py-6 md:py-8">
          <SkeletonGroup
            label="Đang tải danh sách đặt chỗ"
            className="grid gap-4"
          >
            <Skeleton className="h-12 w-64 rounded-control" />
            <Skeleton className="h-32 w-full rounded-panel" />
            <Skeleton className="h-32 w-full rounded-panel" />
          </SkeletonGroup>
        </div>
      </>
    );
  }

  if (demo.state === 'error' || allBookingsQuery.isError) {
    return (
      <>
        <title>Vé của tôi · SkyCinema</title>
        <SkyBand title="Vé của tôi" />
        <div className="page-container py-8">
          <div className="rounded-panel border border-border bg-card shadow-panel">
            <EmptyState
              variant="error"
              headingLevel={2}
              title="Không thể tải lịch sử đặt chỗ"
              description="Vui lòng thử lại sau ít phút."
              action={
                <Button
                  type="button"
                  onClick={() => void allBookingsQuery.refetch()}
                >
                  Thử lại
                </Button>
              }
            />
          </div>
        </div>
      </>
    );
  }

  const allBookings = demo.state === 'empty' ? [] : allBookingsQuery.data;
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
  const totalPages = Math.max(1, Math.ceil(currentList.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedBookings = currentList.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const handleSelectTab = (tab: 'upcoming' | 'history') => {
    setActiveTab(tab);
    setPage(1);
  };

  return (
    <>
      <title>Vé của tôi · SkyCinema</title>
      <SkyBand title="Vé của tôi" />

      <div className="page-container grid gap-5 py-5 md:gap-8 md:py-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="highlight">Dữ liệu mẫu</Badge>
            </div>
            <p className="text-base text-muted-foreground">
              Theo dõi vé sắp chiếu, tiếp tục đơn đang chờ hoặc xem lịch sử hoàn
              tiền.
            </p>
          </div>

          <Button asChild className="shrink-0 self-start sm:self-center">
            <Link to="/showtimes/demo-showtime-01/seats">
              <Ticket className="size-4" aria-hidden="true" />
              <span>Đặt vé mới</span>
            </Link>
          </Button>
        </div>

        <Tabs
          idBase="my-bookings"
          label="Phân loại đặt chỗ"
          variant="underline"
          value={activeTab}
          onValueChange={handleSelectTab}
          items={[
            { value: 'upcoming', label: `Sắp tới (${upcomingList.length})` },
            { value: 'history', label: `Lịch sử (${historyList.length})` },
          ]}
        />

        <div
          {...tabPanelProps('my-bookings', activeTab)}
          className="grid gap-4"
        >
          {pagedBookings.length === 0 ? (
            <div className="rounded-panel border border-border bg-card shadow-panel">
              <EmptyState
                variant="empty"
                headingLevel={2}
                title="Chưa có đơn đặt chỗ nào trong mục này"
                description="Hãy chọn phim và suất chiếu phù hợp để bắt đầu đặt vé."
                action={
                  <Button asChild>
                    <Link to="/showtimes/demo-showtime-01/seats">
                      Đặt vé mới
                    </Link>
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="grid gap-4">
              {pagedBookings.map((booking) => {
                const seatTotalCount = booking.seats.reduce(
                  (sum, s) => sum + s.seatCount,
                  0,
                );
                const remainingHold =
                  booking.status === 'pending_payment'
                    ? computeRemainingHoldSeconds(
                        booking.holdExpiresAtIso,
                        // eslint-disable-next-line react-hooks/purity
                        Date.now(),
                      )
                    : 0;

                return (
                  <article
                    key={booking.bookingId}
                    className="flex flex-col justify-between gap-4 rounded-panel border border-border bg-card p-4 shadow-panel motion-safe:transition-colors duration-150 hover:border-highlight sm:p-5 md:flex-row md:items-center"
                  >
                    <div className="flex min-w-0 items-start gap-3.5">
                      <TicketStubVisual />
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="text-sm font-semibold tracking-wider text-highlight tabular-nums">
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

                        <h2 className="font-display text-[22px] leading-tight text-foreground">
                          {booking.movieTitle}
                        </h2>

                        <p className="text-sm text-muted-foreground">
                          {booking.cinemaName} · {booking.roomName} ·{' '}
                          <strong className="font-semibold text-foreground tabular-nums">
                            {formatDate(booking.startsAtIso)} ·{' '}
                            {formatTime(booking.startsAtIso)}
                          </strong>
                        </p>

                        <p className="text-sm text-muted-foreground">
                          Ghế: {booking.seats.map((s) => s.code).join(', ')} (
                          {seatTotalCount} chỗ)
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-start gap-3 border-t border-border pt-3 md:items-end md:border-t-0 md:pt-0">
                      <div className="md:text-right">
                        <span className="block text-sm text-muted-foreground">
                          Tổng cộng
                        </span>
                        <span className="whitespace-nowrap text-xl font-semibold text-foreground tabular-nums">
                          {formatPrice(booking.totalVnd)}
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
                            <Button asChild variant="link">
                              <Link to={`/bookings/${booking.bookingId}`}>
                                Chi tiết
                              </Link>
                            </Button>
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

          <div className="flex flex-wrap items-center justify-between gap-3">
            {totalPages > 1 && (
              <span className="text-sm text-muted-foreground tabular-nums">
                Trang {safePage} / {totalPages} · {currentList.length} đơn
              </span>
            )}
            <Pagination
              page={safePage}
              pageCount={totalPages}
              onPageChange={setPage}
              label="Phân trang danh sách đặt chỗ"
            />
          </div>
        </div>

        <aside className="flex flex-col justify-between gap-3 rounded-panel border border-border bg-accent/65 px-5 py-4 sm:flex-row sm:items-center">
          <p className="text-sm text-foreground">
            Đặt vé không cần tài khoản? Khách vãng lai có thể tra cứu nhanh bằng
            mã đặt chỗ và email.
          </p>
          <Button
            asChild
            variant="link"
            className="shrink-0 self-start sm:self-center"
          >
            <Link to="/lookup">
              <span>Tra cứu vé ngay</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          </Button>
        </aside>
      </div>
    </>
  );
}
