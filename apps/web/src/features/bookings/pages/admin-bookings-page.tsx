import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  QrCode,
  Ticket,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { Select } from '@/components/ui/select';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { Table } from '@/components/ui/table';
import { useToast } from '@/components/ui/toast-context';
import { formatDate, formatPrice, formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAuth } from '@/features/auth/auth-context';
import type { StaffBookingListItem } from '@skycinema/contracts';
import {
  cancelBookingAdminRequest,
  fetchStaffBookings,
  refundBookingAdmin,
  retryBookingRefundAdmin,
} from '../bookings-api';
import { canCancelBooking, type BookingStatus } from '../bookings-logic';
import { BookingStatusBadge } from '../components/booking-status-badge';

const PAGE_SIZE = 5;

export default function AdminBookingsPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user, accessToken } = useAuth();
  const canRefund = user?.role === 'admin' || user?.role === 'manager';
  const [requiresRefundOnly, setRequiresRefundOnly] = useState(false);
  const [isRefunding, setIsRefunding] = useState(false);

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
    null,
  );
  const [clockNow] = useState(() => Date.now());
  const [cancelTarget, setCancelTarget] = useState<StaffBookingListItem | null>(
    null,
  );
  const [isCancelling, setIsCancelling] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const bookingsQuery = useQuery({
    queryKey: ['admin-bookings', user?.id ?? null, appliedFilter],
    queryFn: ({ signal }) =>
      fetchStaffBookings(
        {
          query: appliedFilter.query,
          status: appliedFilter.status,
          cinemaId: appliedFilter.cinemaId,
        },
        { accessToken, signal },
      ),
    enabled: Boolean(accessToken),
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
      const res = await cancelBookingAdminRequest(cancelTarget.bookingId, {
        accessToken,
      });
      setCancelTarget(null);
      const msg = `Đã hủy đơn ${cancelTarget.bookingCode}. Trạng thái hoàn tiền: ${res.refundStatus} · ${formatPrice(res.refundAmountVnd)}.`;
      setActionMessage(msg);
      toast({
        title: 'Đã hủy đơn',
        description: msg,
        variant: 'success',
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-bookings'] }),
        queryClient.invalidateQueries({
          queryKey: ['booking-detail', cancelTarget.bookingId],
        }),
      ]);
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
      <div className="grid grid-cols-1 gap-6">
        <title>Đặt chỗ · SkyCinema</title>
        <AdminPageHeader title="Đặt chỗ" sampleData={false} />
        <SkeletonGroup
          label="Đang tải danh sách đặt chỗ"
          className="grid gap-4"
        >
          <Skeleton className="h-24 w-full rounded-panel" />
          <Skeleton className="h-72 w-full rounded-panel" />
        </SkeletonGroup>
      </div>
    );
  }

  if (bookingsQuery.isError) {
    return (
      <div className="grid grid-cols-1 gap-6">
        <title>Đặt chỗ · SkyCinema</title>
        <AdminPageHeader title="Đặt chỗ" sampleData={false} />
        <div className="rounded-panel border border-border bg-card shadow-panel">
          <EmptyState
            variant="error"
            headingLevel={2}
            title="Không thể tải dữ liệu đặt chỗ"
            description="Vui lòng thử lại sau ít phút."
            action={
              <Button
                type="button"
                onClick={() => void bookingsQuery.refetch()}
              >
                Thử lại
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const { bookings: list, cinemas } = bookingsQuery.data;
  const filteredList = requiresRefundOnly
    ? list.filter((item) =>
        ['required', 'pending', 'failed'].includes(item.refundStatus ?? ''),
      )
    : list;
  const totalPages = Math.max(1, Math.ceil(filteredList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedList = filteredList.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );
  const selectedBooking =
    filteredList.find((item) => item.bookingId === selectedBookingId) ??
    pagedList[0] ??
    null;

  return (
    <div className="grid grid-cols-1 min-w-0 gap-6">
      <title>Đặt chỗ · SkyCinema</title>
      <AdminPageHeader
        title="Đặt chỗ"
        sampleData={false}
        actions={
          <Button asChild variant="outline">
            <Link to="/admin/check-in">
              <QrCode className="size-4" aria-hidden="true" />
              <span>Soát vé check-in</span>
            </Link>
          </Button>
        }
      />

      {actionMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-panel border border-status-active/30 bg-success-soft px-4 py-3 text-sm font-semibold text-success"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{actionMessage}</p>
        </div>
      )}

      <section
        aria-label="Bộ lọc đặt chỗ"
        className="rounded-panel border border-border bg-card p-5 shadow-panel"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <Field label="Tìm mã đặt chỗ hoặc phim" className="flex-1">
            {(control) => (
              <Input
                {...control}
                type="text"
                placeholder="SKC-20261220-8F2K hoặc Đào…"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
              />
            )}
          </Field>

          <Field label="Trạng thái" className="w-full lg:w-48">
            {(control) => (
              <Select
                {...control}
                value={statusInput}
                onChange={(e) =>
                  setStatusInput(e.target.value as BookingStatus | 'all')
                }
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="holding">Đang giữ ghế</option>
                <option value="pending_payment">Chờ thanh toán</option>
                <option value="confirmed">Đã xác nhận</option>
                <option value="cancelled">Đã hủy</option>
                <option value="expired">Hết hạn</option>
              </Select>
            )}
          </Field>

          <Field label="Cụm rạp" className="w-full lg:w-52">
            {(control) => (
              <Select
                {...control}
                value={cinemaInput}
                onChange={(e) => setCinemaInput(e.target.value)}
              >
                <option value="all">Tất cả cụm rạp</option>
                {cinemas.map((c) => (
                  <option key={c.cinemaId} value={c.cinemaId}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={requiresRefundOnly ? 'default' : 'outline'}
              aria-pressed={requiresRefundOnly}
              onClick={() => {
                setRequiresRefundOnly((prev) => !prev);
                setPage(1);
              }}
            >
              Cần hoàn tiền
            </Button>
            <Button type="button" onClick={handleApplyFilter}>
              Áp dụng
            </Button>
            <Button type="button" variant="ghost" onClick={handleResetFilter}>
              Đặt lại
            </Button>
          </div>
        </div>
      </section>

      <div className="flex min-w-0 flex-col gap-6 2xl:flex-row 2xl:items-start">
        <div className="min-w-0 flex-1 space-y-4">
          {pagedList.length === 0 ? (
            <div className="rounded-panel border border-border bg-card shadow-panel">
              <EmptyState
                variant="empty"
                headingLevel={2}
                title="Không tìm thấy đơn đặt chỗ phù hợp"
                description="Thử điều chỉnh bộ lọc để xem các đơn đặt chỗ khác."
                action={
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleResetFilter}
                  >
                    Đặt lại bộ lọc
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              <ul
                aria-label="Danh sách đơn đặt chỗ trên thiết bị di động"
                className="m-0 grid list-none gap-3 p-0 md:hidden"
              >
                {pagedList.map((booking) => {
                  const cancelEligible = canCancelBooking(
                    booking,
                    clockNow,
                  ).allowed;
                  return (
                    <li
                      key={booking.bookingId}
                      className="space-y-3 rounded-control border border-border bg-card p-4 text-sm shadow-panel"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 font-semibold tracking-wider text-highlight tabular-nums">
                          <span className="flex size-7 items-center justify-center rounded-control bg-accent">
                            <Ticket
                              className="size-4 text-highlight"
                              aria-hidden="true"
                            />
                          </span>
                          <span>{booking.bookingCode}</span>
                        </span>
                        <BookingStatusBadge status={booking.status} />
                      </div>
                      <div>
                        <p className="font-semibold text-foreground">
                          {booking.movieTitle}
                        </p>
                        <p className="text-muted-foreground tabular-nums">
                          {booking.cinemaName} ·{' '}
                          {formatDate(booking.startsAtIso)}{' '}
                          {formatTime(booking.startsAtIso)}
                        </p>
                      </div>
                      <p className="text-muted-foreground">
                        {booking.customerNameMasked}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-foreground">
                          Ghế: {booking.seats.map((s) => s.code).join(', ')}
                        </span>
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatPrice(booking.totalVnd)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setActionError(null);
                            setSelectedBookingId(booking.bookingId);
                          }}
                        >
                          Chi tiết
                        </Button>
                        <Button asChild variant="ghost">
                          <Link
                            to={`/admin/showtimes/${booking.showtimeId}/audience`}
                          >
                            Khán giả
                          </Link>
                        </Button>
                        {canRefund && cancelEligible && (
                          <Button
                            type="button"
                            variant="danger"
                            onClick={() => {
                              setActionError(null);
                              setCancelTarget(booking);
                            }}
                          >
                            Hủy
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="hidden md:block">
                <Table className="[&_td]:px-3 [&_th]:px-3">
                  <thead>
                    <tr>
                      <th scope="col" className="whitespace-nowrap">
                        Mã đặt chỗ
                      </th>
                      <th scope="col">Phim &amp; suất</th>
                      <th scope="col">Khách hàng</th>
                      <th scope="col" className="whitespace-nowrap">
                        Ghế
                      </th>
                      <th scope="col" className="whitespace-nowrap">
                        Tổng tiền
                      </th>
                      <th scope="col" className="whitespace-nowrap">
                        Trạng thái
                      </th>
                      <th scope="col" className="whitespace-nowrap">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedList.map((booking) => {
                      const cancelEligible = canCancelBooking(
                        booking,
                        clockNow,
                      ).allowed;
                      const isSelected =
                        selectedBooking?.bookingId === booking.bookingId;

                      return (
                        <tr
                          key={booking.bookingId}
                          className={cn(isSelected && 'bg-accent/55')}
                        >
                          <td className="whitespace-nowrap font-semibold text-highlight tabular-nums">
                            {booking.bookingCode}
                          </td>
                          <td>
                            <div className="font-semibold text-foreground">
                              {booking.movieTitle}
                            </div>
                            <div className="text-sm text-muted-foreground tabular-nums">
                              <span>{booking.cinemaName}</span>
                              <span className="block whitespace-nowrap">
                                {formatDate(booking.startsAtIso)} ·{' '}
                                {formatTime(booking.startsAtIso)}
                              </span>
                            </div>
                          </td>
                          <td className="text-sm text-foreground">
                            <div>{booking.customerNameMasked}</div>
                          </td>
                          <td className="font-semibold text-foreground">
                            {booking.seats.map((s) => s.code).join(', ')}
                          </td>
                          <td className="whitespace-nowrap font-semibold text-foreground tabular-nums">
                            {formatPrice(booking.totalVnd)}
                          </td>
                          <td>
                            <BookingStatusBadge status={booking.status} />
                          </td>
                          <td>
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                  setActionError(null);
                                  setSelectedBookingId(booking.bookingId);
                                }}
                              >
                                Chi tiết
                              </Button>
                              <Button asChild variant="ghost">
                                <Link
                                  to={`/admin/showtimes/${booking.showtimeId}/audience`}
                                >
                                  Khán giả
                                </Link>
                              </Button>
                              {canRefund && cancelEligible && (
                                <Button
                                  type="button"
                                  variant="danger"
                                  onClick={() => {
                                    setActionError(null);
                                    setCancelTarget(booking);
                                  }}
                                >
                                  Hủy
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </div>
            </>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            {totalPages > 1 && (
              <span className="text-sm text-muted-foreground tabular-nums">
                Trang {safePage} / {totalPages} · {filteredList.length} đơn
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

        {selectedBooking && (
          <aside
            aria-label="Chi tiết đơn đang chọn"
            className="w-full space-y-5 rounded-panel border border-border bg-card p-5 shadow-panel 2xl:w-88 2xl:shrink-0"
          >
            <div className="space-y-2">
              <p className="text-sm font-semibold text-muted-foreground">
                Chi tiết vận hành
              </p>
              <h2 className="font-display text-[22px] tracking-wide text-foreground tabular-nums">
                {selectedBooking.bookingCode}
              </h2>
              <BookingStatusBadge status={selectedBooking.status} />
              {selectedBooking.status === 'cancelled' &&
                selectedBooking.refundStatus && (
                  <p className="text-sm font-semibold text-foreground">
                    Hoàn tiền:{' '}
                    {
                      {
                        pending: 'đang xử lý',
                        failed: 'thất bại',
                        refunded: 'đã hoàn',
                        required: 'cần xử lý',
                        none: 'không yêu cầu',
                      }[selectedBooking.refundStatus]
                    }
                    {selectedBooking.refundAmountVnd !== undefined &&
                      ` · ${formatPrice(selectedBooking.refundAmountVnd)}`}
                  </p>
                )}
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
              <p className="pt-1 font-semibold text-foreground tabular-nums">
                Tổng bản chụp giá: {formatPrice(selectedBooking.totalVnd)}
              </p>
            </div>

            <div className="space-y-3 border-t border-border pt-4">
              <h3 className="font-sans text-sm font-semibold text-foreground">
                Lịch sử trạng thái
              </h3>
              <ol className="relative m-0 list-none space-y-3 border-l border-border pl-4 text-sm">
                {selectedBooking.statusHistory.map((entry) => (
                  <li
                    key={`${entry.atIso}-${entry.label}`}
                    className="relative"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-highlight ring-4 ring-card"
                    />
                    <p className="font-semibold text-foreground">
                      {entry.label}
                    </p>
                    <p className="text-sm text-muted-foreground tabular-nums">
                      {formatTime(entry.atIso)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-2 border-t border-border pt-4">
              {actionError && cancelTarget === null && (
                <p
                  role="alert"
                  className="rounded-control border border-destructive/30 bg-destructive-soft px-3 py-2 text-sm font-semibold text-destructive"
                >
                  {actionError}
                </p>
              )}
              {canRefund &&
                selectedBooking.status === 'cancelled' &&
                ['pending', 'failed'].includes(
                  selectedBooking.refundStatus ?? '',
                ) && (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={isRefunding}
                    onClick={() => {
                      setIsRefunding(true);
                      setActionError(null);
                      void retryBookingRefundAdmin(selectedBooking.bookingId, {
                        accessToken,
                      })
                        .then((result) => {
                          toast({
                            title:
                              result.refundStatus === 'refunded'
                                ? 'Đã hoàn tiền'
                                : 'Đang xử lý hoàn tiền',
                            description: `Trạng thái hoàn tiền: ${result.refundStatus}.`,
                            variant:
                              result.refundStatus === 'failed'
                                ? 'error'
                                : 'success',
                          });
                          return queryClient.invalidateQueries({
                            queryKey: ['admin-bookings'],
                          });
                        })
                        .catch((err) => {
                          const message =
                            err instanceof Error
                              ? err.message
                              : 'Không thể thử lại hoàn tiền.';
                          setActionError(message);
                          toast({
                            title: 'Thử lại hoàn tiền thất bại',
                            description: message,
                            variant: 'error',
                          });
                        })
                        .finally(() => setIsRefunding(false));
                    }}
                  >
                    {isRefunding ? 'Đang thử lại…' : 'Thử lại hoàn tiền'}
                  </Button>
                )}
              {canRefund &&
                selectedBooking.status === 'expired' &&
                selectedBooking.refundStatus === 'required' && (
                  <Button
                    type="button"
                    variant="danger"
                    className="w-full"
                    disabled={isRefunding}
                    onClick={() => {
                      setIsRefunding(true);
                      setActionError(null);
                      void refundBookingAdmin(
                        selectedBooking.bookingId,
                        {
                          reason:
                            selectedBooking.status === 'expired'
                              ? 'booking_expired'
                              : 'booking_cancelled',
                        },
                        { accessToken },
                      )
                        .then((res) => {
                          toast({
                            title: 'Đã hoàn tiền',
                            description: `Hoàn tiền ${formatPrice(res.amountVnd)} cho đơn ${selectedBooking.bookingCode}.`,
                            variant: 'info',
                          });
                          return queryClient.invalidateQueries({
                            queryKey: ['admin-bookings'],
                          });
                        })
                        .catch((err) => {
                          const message =
                            err instanceof Error
                              ? err.message
                              : 'Không thể thực hiện hoàn tiền.';
                          setActionError(message);
                          toast({
                            title: 'Hoàn tiền thất bại',
                            description: message,
                            variant: 'error',
                          });
                        })
                        .finally(() => setIsRefunding(false));
                    }}
                  >
                    {isRefunding ? 'Đang hoàn tiền…' : 'Hoàn tiền đơn'}
                  </Button>
                )}
              <Button asChild variant="outline" className="w-full">
                <Link
                  to={`/admin/showtimes/${selectedBooking.showtimeId}/audience`}
                >
                  <Users className="size-4" aria-hidden="true" />
                  <span>Xem khán giả của suất</span>
                </Link>
              </Button>
            </div>
          </aside>
        )}
      </div>

      <Dialog
        open={cancelTarget !== null}
        onClose={() => {
          if (!isCancelling) {
            setActionError(null);
            setCancelTarget(null);
          }
        }}
        title={
          cancelTarget
            ? `Hủy đặt chỗ ${cancelTarget.bookingCode}`
            : 'Hủy đặt chỗ'
        }
        footer={
          cancelTarget ? (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={isCancelling}
                onClick={() => {
                  setActionError(null);
                  setCancelTarget(null);
                }}
              >
                Giữ lại đơn
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={isCancelling}
                disabled={isCancelling}
                onClick={() => void handleConfirmAdminCancel()}
              >
                {isCancelling ? 'Đang hủy…' : 'Xác nhận hủy'}
              </Button>
            </>
          ) : undefined
        }
      >
        {cancelTarget && (
          <div className="space-y-4 text-sm text-muted-foreground">
            <div className="flex items-start gap-2.5 rounded-control bg-destructive-soft p-3.5 text-destructive">
              <AlertTriangle
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              <p>
                Xác nhận hủy đơn của {cancelTarget.customerNameMasked} (ghế{' '}
                {cancelTarget.seats.map((s) => s.code).join(', ')}). Nếu đơn đã
                thanh toán, hệ thống sẽ hoàn tiền giả lập{' '}
                {formatPrice(cancelTarget.totalVnd)}.
              </p>
            </div>

            {actionError && (
              <p
                role="alert"
                className="text-sm font-semibold text-destructive"
              >
                {actionError}
              </p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
