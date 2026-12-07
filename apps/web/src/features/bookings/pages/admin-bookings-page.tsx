import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, QrCode } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table } from '@/components/ui/table';
import { DEMO_CINEMAS } from '@/mocks/bookings';
import { cancelBookingPreview, fetchBookingsList } from '../bookings-api';
import {
  canCancelBooking,
  type BookingRecord,
  type BookingStatus,
} from '../bookings-logic';
import { BookingStatusBadge } from '../components/booking-status-badge';
import { formatShowtimeDateTime, formatVnd } from '../seat-map-logic';

const PAGE_SIZE = 5;

export default function AdminBookingsPage() {
  const queryClient = useQueryClient();

  const [queryInput, setQueryInput] = useState('');
  const [statusInput, setStatusInput] = useState<BookingStatus | 'all'>('all');
  const [cinemaInput, setCinemaInput] = useState('all');

  const [appliedFilter, setAppliedFilter] = useState<{
    query: string;
    status: BookingStatus | 'all';
    cinemaId: string;
  }>({ query: '', status: 'all', cinemaId: 'all' });

  const [page, setPage] = useState(1);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(
    'demo-booking-01',
  );
  const [cancelTarget, setCancelTarget] = useState<BookingRecord | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const bookingsQuery = useQuery({
    queryKey: ['admin-bookings', appliedFilter],
    queryFn: () =>
      fetchBookingsList({
        query: appliedFilter.query,
        status: appliedFilter.status,
        cinemaId: appliedFilter.cinemaId,
      }),
  });

  const handleApplyFilter = () => {
    setAppliedFilter({
      query: queryInput,
      status: statusInput,
      cinemaId: cinemaInput,
    });
    setPage(1);
  };

  const handleResetFilter = () => {
    setQueryInput('');
    setStatusInput('all');
    setCinemaInput('all');
    setAppliedFilter({ query: '', status: 'all', cinemaId: 'all' });
    setPage(1);
  };

  const handleConfirmAdminCancel = async () => {
    if (!cancelTarget || isCancelling) return;
    setIsCancelling(true);
    setActionError(null);
    try {
      const res = await cancelBookingPreview(cancelTarget.bookingId);
      setCancelTarget(null);
      setActionMessage(
        `Đã cập nhật dữ liệu mẫu trong phiên xem trước: hủy đơn ${res.booking.bookingCode}${
          res.refundedVnd > 0
            ? ` (hoàn tiền giả lập ${formatVnd(res.refundedVnd)})`
            : ''
        }.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-bookings'] });
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Không thể hủy đặt chỗ.',
      );
    } finally {
      setIsCancelling(false);
    }
  };

  if (bookingsQuery.isPending) {
    return (
      <div className="space-y-4" role="status">
        <p className="text-sm font-semibold text-primary">
          Đang tải danh sách đặt chỗ…
        </p>
        <div className="h-64 animate-pulse rounded-2xl border border-border bg-card" />
      </div>
    );
  }

  if (bookingsQuery.isError) {
    return (
      <section className="space-y-4 rounded-2xl border border-border bg-card p-6">
        <h1 className="text-2xl font-bold text-foreground">Quản lý đặt chỗ</h1>
        <p className="text-sm text-danger">Không thể tải dữ liệu đặt chỗ.</p>
        <Button type="button" onClick={() => void bookingsQuery.refetch()}>
          Thử lại
        </Button>
      </section>
    );
  }

  const list = bookingsQuery.data;
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedList = list.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const selectedBooking =
    list.find((item) => item.bookingId === selectedBookingId) ??
    pagedList[0] ??
    null;

  return (
    <div className="sky-page-enter space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-3xl">
            Quản lý đặt chỗ
          </h1>
          <p className="text-sm text-muted-foreground">
            Theo dõi đơn đặt vé, kiểm tra lịch sử trạng thái và hủy đơn đủ điều
            kiện · Chế độ giao diện mẫu
          </p>
        </div>

        <Button
          asChild
          variant="outline"
          className="shrink-0 gap-2 self-start sm:self-center"
        >
          <Link to="/admin/check-in">
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>Soát vé check-in</span>
          </Link>
        </Button>
      </div>

      {actionMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-700/30 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <p className="text-emerald-900">{actionMessage}</p>
        </div>
      )}

      {/* Bộ lọc */}
      <section
        aria-label="Bộ lọc đặt chỗ"
        className="rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <div className="flex-1 space-y-1.5">
            <label
              htmlFor="admin-booking-query"
              className="block text-sm font-semibold text-foreground"
            >
              Tìm mã đặt chỗ, phim hoặc khách hàng
            </label>
            <Input
              id="admin-booking-query"
              type="text"
              placeholder="VD: SKC-20261220-8F2K hoặc Đào..."
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
            />
          </div>

          <div className="w-full space-y-1.5 lg:w-48">
            <label
              htmlFor="admin-booking-status"
              className="block text-sm font-semibold text-foreground"
            >
              Trạng thái
            </label>
            <select
              id="admin-booking-status"
              value={statusInput}
              onChange={(e) =>
                setStatusInput(e.target.value as BookingStatus | 'all')
              }
              className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="holding">Đang giữ ghế</option>
              <option value="pending_payment">Chờ thanh toán</option>
              <option value="confirmed">Đã xác nhận</option>
              <option value="cancelled">Đã hủy</option>
              <option value="expired">Hết hạn</option>
            </select>
          </div>

          <div className="w-full space-y-1.5 lg:w-52">
            <label
              htmlFor="admin-booking-cinema"
              className="block text-sm font-semibold text-foreground"
            >
              Cụm rạp
            </label>
            <select
              id="admin-booking-cinema"
              value={cinemaInput}
              onChange={(e) => setCinemaInput(e.target.value)}
              className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
            >
              <option value="all">Tất cả cụm rạp</option>
              {DEMO_CINEMAS.map((c) => (
                <option key={c.cinemaId} value={c.cinemaId}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" onClick={handleApplyFilter}>
              Áp dụng
            </Button>
            <button
              type="button"
              onClick={handleResetFilter}
              className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-sky-50 hover:text-foreground"
            >
              Đặt lại
            </button>
          </div>
        </div>
      </section>

      {/* Bảng danh sách + Panel chi tiết */}
      <div className="flex flex-col gap-6 2xl:flex-row 2xl:items-start">
        <div className="min-w-0 flex-1 space-y-3">
          {pagedList.length === 0 ? (
            <div className="space-y-3 rounded-2xl border border-border bg-card p-8 text-center">
              <p className="text-base font-semibold text-foreground">
                Không tìm thấy đơn đặt chỗ phù hợp
              </p>
              <p className="text-sm text-muted-foreground">
                Thử đặt lại bộ lọc để xem toàn bộ danh sách mẫu.
              </p>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleResetFilter}
                >
                  Đặt lại bộ lọc
                </Button>
              </div>
            </div>
          ) : (
            <Table className="[&_th]:px-2 [&_td]:px-2">
              <thead>
                <tr>
                  <th className="whitespace-nowrap">Mã đặt chỗ</th>
                  <th>Phim &amp; suất</th>
                  <th>Khách hàng</th>
                  <th className="whitespace-nowrap">Ghế</th>
                  <th className="whitespace-nowrap">Tổng tiền</th>
                  <th className="whitespace-nowrap">Trạng thái</th>
                  <th className="whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {pagedList.map((booking) => {
                  const { date, time } = formatShowtimeDateTime(
                    booking.startsAtIso,
                  );
                  const cancelEligible = canCancelBooking(
                    booking,
                    Date.now(),
                  ).allowed;
                  const isSelected =
                    selectedBooking?.bookingId === booking.bookingId;

                  return (
                    <tr
                      key={booking.bookingId}
                      className={isSelected ? 'bg-sky-50/80' : undefined}
                    >
                      <td className="whitespace-nowrap font-bold text-primary tabular-nums">
                        {booking.bookingCode}
                      </td>
                      <td>
                        <div className="font-semibold text-foreground">
                          {booking.movieTitle}
                        </div>
                        <div className="text-sm text-muted-foreground tabular-nums">
                          <span>{booking.cinemaName}</span>
                          <span className="block whitespace-nowrap">
                            {date} · {time}
                          </span>
                        </div>
                      </td>
                      <td className="text-sm text-foreground">
                        <div>{booking.customerNameMasked}</div>
                        <div className="text-muted-foreground">
                          {booking.customerEmailMasked}
                        </div>
                      </td>
                      <td className="font-semibold text-foreground">
                        {booking.seats.map((s) => s.code).join(', ')}
                      </td>
                      <td className="whitespace-nowrap font-bold text-foreground tabular-nums">
                        {formatVnd(booking.totalVnd)}
                      </td>
                      <td>
                        <BookingStatusBadge status={booking.status} />
                      </td>
                      <td>
                        <div className="flex flex-col items-start gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedBookingId(booking.bookingId)
                            }
                            className="inline-flex min-h-8 items-center whitespace-nowrap rounded-lg border border-border bg-card px-2.5 text-sm font-semibold text-foreground transition-[background-color] duration-150 hover:bg-sky-50"
                          >
                            Chi tiết
                          </button>
                          {cancelEligible && (
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(null);
                                setCancelTarget(booking);
                              }}
                              className="inline-flex min-h-8 items-center whitespace-nowrap rounded-lg border border-red-300 bg-card px-2.5 text-sm font-semibold text-danger transition-[background-color] duration-150 hover:bg-red-50"
                            >
                              Hủy
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-border pt-3 text-sm text-muted-foreground tabular-nums">
              <span>
                Trang {safePage} / {totalPages} · {list.length} đơn
              </span>
              <div className="flex gap-2">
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
        </div>

        {/* Panel chi tiết đơn với timeline dọc */}
        {selectedBooking && (
          <aside
            aria-label="Chi tiết đơn đang chọn"
            className="w-full space-y-5 rounded-2xl border border-border bg-card p-5 2xl:w-88 2xl:shrink-0"
          >
            <div className="space-y-2">
              <p className="text-sm font-semibold text-muted-foreground">
                Chi tiết vận hành
              </p>
              <h2 className="text-xl font-bold tracking-wider text-primary tabular-nums">
                {selectedBooking.bookingCode}
              </h2>
              <BookingStatusBadge status={selectedBooking.status} />
            </div>

            <div className="space-y-1.5 border-t border-border pt-4 text-sm text-muted-foreground">
              <p className="text-base font-semibold text-foreground">
                {selectedBooking.movieTitle}
              </p>
              <p>
                {selectedBooking.cinemaName} · {selectedBooking.roomName}
              </p>
              <p>Ghế: {selectedBooking.seats.map((s) => s.code).join(', ')}</p>
              <p>
                Check-in:{' '}
                <strong className="font-semibold text-foreground">
                  {selectedBooking.checkInStatus === 'checked_in'
                    ? 'Đã check-in'
                    : 'Chưa check-in'}
                </strong>
              </p>
              <p className="pt-1 font-bold text-foreground tabular-nums">
                Tổng bản chụp giá: {formatVnd(selectedBooking.totalVnd)}
              </p>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <p className="text-sm font-semibold text-foreground">
                Lịch sử trạng thái
              </p>
              <ol className="relative m-0 list-none space-y-3 border-l border-sky-200 pl-4 text-sm">
                {selectedBooking.statusHistory.map((entry) => (
                  <li
                    key={`${entry.atIso}-${entry.label}`}
                    className="relative"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-card"
                    />
                    <p className="font-medium text-foreground">{entry.label}</p>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {formatShowtimeDateTime(entry.atIso).time}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="border-t border-border pt-4">
              <Button asChild variant="outline" className="w-full">
                <Link
                  to={`/admin/showtimes/${selectedBooking.showtimeId}/audience`}
                >
                  Xem khán giả suất này
                </Link>
              </Button>
            </div>
          </aside>
        )}
      </div>

      {/* Dialog hủy đặt chỗ từ quản trị */}
      <Dialog
        open={cancelTarget !== null}
        onClose={() => {
          if (!isCancelling) setCancelTarget(null);
        }}
        title={
          cancelTarget
            ? `Hủy đặt chỗ ${cancelTarget.bookingCode}`
            : 'Hủy đặt chỗ'
        }
      >
        {cancelTarget && (
          <div className="space-y-4 text-sm text-muted-foreground">
            <div className="flex items-start gap-2.5 rounded-xl bg-red-50 p-3.5 text-red-800">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                aria-hidden="true"
              />
              <p className="text-red-800">
                Xác nhận hủy đơn của {cancelTarget.customerNameMasked} (ghế{' '}
                {cancelTarget.seats.map((s) => s.code).join(', ')}). Nếu đơn đã
                thanh toán, hệ thống sẽ hoàn tiền giả lập{' '}
                {formatVnd(cancelTarget.totalVnd)}.
              </p>
            </div>

            {actionError && (
              <p role="alert" className="text-sm font-medium text-danger">
                {actionError}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isCancelling}
                onClick={() => setCancelTarget(null)}
              >
                Giữ lại đơn
              </Button>
              <Button
                type="button"
                disabled={isCancelling}
                onClick={() => void handleConfirmAdminCancel()}
                className="bg-danger text-white hover:bg-red-800"
              >
                {isCancelling ? 'Đang hủy…' : 'Xác nhận hủy'}
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
