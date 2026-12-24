import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  QrCode,
  Ticket,
  Users,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { Table } from '@/components/ui/table';
import { formatDate, formatTime } from '@/lib/format';
import { useAuth } from '@/features/auth/auth-context';
import { fetchStaffShowtimes, fetchShowtimeAudience } from '../bookings-api';

export default function AdminAudiencePage() {
  const { showtimeId = '' } = useParams();
  const navigate = useNavigate();
  const { accessToken, user } = useAuth();

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'ALL' | 'CHECKED_IN' | 'NOT_CHECKED_IN'
  >('ALL');

  const audienceQuery = useQuery({
    queryKey: ['admin-showtime-audience', user?.id ?? null, showtimeId],
    queryFn: () => fetchShowtimeAudience(showtimeId, { accessToken }),
    enabled: Boolean(accessToken) && Boolean(showtimeId),
  });
  const showtimeOptionsQuery = useQuery({
    queryKey: ['staff-showtimes', user?.id ?? null],
    queryFn: () => fetchStaffShowtimes({ accessToken }),
    enabled: Boolean(accessToken),
  });
  const showtimeOptions = showtimeOptionsQuery.data ?? [];

  const summary = useMemo(() => {
    const showtime = showtimeOptions.find(
      (item) => item.showtimeId === showtimeId,
    );
    if (!showtime || !audienceQuery.data) return null;
    const attendees = audienceQuery.data.map((ticket) => ({
      ticketCode: ticket.ticketCode,
      bookingCode: ticket.bookingCode,
      seatCodes: ticket.seatCodes,
      maskedHolderName: ticket.customerName,
      checkInStatus:
        ticket.checkInStatus === 'checked_in'
          ? ('CHECKED_IN' as const)
          : ('NOT_CHECKED_IN' as const),
      checkedInAtIso: ticket.checkedInAtIso ?? undefined,
    }));
    const totalTickets = attendees.length;
    const checkedInCount = attendees.filter(
      (item) => item.checkInStatus === 'CHECKED_IN',
    ).length;
    return {
      showtimeId,
      movieTitle: showtime.movieTitle,
      cinemaName: showtime.cinemaName,
      roomName: showtime.roomName,
      startsAtIso: showtime.startsAtIso,
      totalTickets,
      checkedInCount,
      pendingCount: totalTickets - checkedInCount,
      checkInRatePercent: totalTickets
        ? Math.round((checkedInCount * 100) / totalTickets)
        : 0,
      attendees,
    };
  }, [audienceQuery.data, showtimeId, showtimeOptions]);

  const filteredAttendees = useMemo(() => {
    if (!summary) return [];
    const q = searchQuery.trim().toLowerCase();
    return summary.attendees.filter((row) => {
      if (statusFilter !== 'ALL' && row.checkInStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.ticketCode.toLowerCase().includes(q) ||
        row.bookingCode.toLowerCase().includes(q) ||
        row.maskedHolderName.toLowerCase().includes(q) ||
        row.seatCodes.some((code) => code.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, statusFilter, summary]);

  const isAudienceNotFound =
    audienceQuery.error !== null &&
    typeof audienceQuery.error === 'object' &&
    'status' in audienceQuery.error &&
    audienceQuery.error.status === 404;

  if (
    (audienceQuery.isError && !isAudienceNotFound) ||
    showtimeOptionsQuery.isError
  ) {
    return (
      <div className="grid gap-6">
        <title>Khán giả của suất · SkyCinema</title>
        <AdminPageHeader title="Khán giả của suất" />
        <div className="rounded-panel border border-border bg-card shadow-panel">
          <EmptyState
            variant="error"
            headingLevel={2}
            title="Không thể tải danh sách khán giả"
            description="Vui lòng thử lại sau ít phút."
            action={
              <Button
                type="button"
                onClick={() => {
                  if (audienceQuery.isError) void audienceQuery.refetch();
                  if (showtimeOptionsQuery.isError)
                    void showtimeOptionsQuery.refetch();
                }}
              >
                Thử lại
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  if (audienceQuery.isPending || showtimeOptionsQuery.isPending) {
    return (
      <div className="grid gap-6">
        <title>Khán giả của suất · SkyCinema</title>
        <AdminPageHeader title="Khán giả của suất" />
        <SkeletonGroup
          label="Đang tải danh sách khán giả"
          className="grid gap-4"
        >
          <Skeleton className="h-28 w-full rounded-panel" />
          <Skeleton className="h-64 w-full rounded-panel" />
        </SkeletonGroup>
      </div>
    );
  }

  const isKnownShowtime =
    showtimeOptions.some((opt) => opt.showtimeId === showtimeId) ||
    summary !== null;

  if (!isKnownShowtime) {
    return (
      <div className="grid min-w-0 gap-6">
        <title>Khán giả của suất · SkyCinema</title>
        <AdminPageHeader title="Khán giả của suất" />
        <div className="rounded-panel border border-border bg-card shadow-panel">
          <EmptyState
            variant="not-found"
            headingLevel={2}
            title="Không tìm thấy suất chiếu"
            description={`Không tìm thấy danh sách khán giả cho mã suất chiếu "${showtimeId}".`}
            action={
              <Button asChild>
                <Link to="/admin/check-in">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Quay lại soát vé</span>
                </Link>
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-6">
      <title>Khán giả của suất · SkyCinema</title>
      <AdminPageHeader
        title="Khán giả của suất"
        actions={
          <Button asChild variant="outline">
            <Link to="/admin/check-in">
              <QrCode className="size-4" aria-hidden="true" />
              <span>Quay lại soát vé</span>
            </Link>
          </Button>
        }
      />

      <section
        aria-label="Thông tin suất chiếu và thống kê vào rạp"
        className="grid min-w-0 gap-5 rounded-panel border border-border bg-card p-5 shadow-panel lg:grid-cols-[1fr_auto] lg:items-center"
      >
        <div className="min-w-0 space-y-2">
          <Field label="Chọn suất chiếu cần xem">
            {(control) => (
              <Select
                {...control}
                className="w-full min-w-0"
                value={showtimeId}
                onChange={(e) =>
                  navigate(`/admin/showtimes/${e.target.value}/audience`)
                }
              >
                {showtimeOptions
                  .filter((opt) => opt.showtimeId !== 'demo-showtime-closed')
                  .map((opt) => (
                    <option key={opt.showtimeId} value={opt.showtimeId}>
                      {opt.movieTitle} · {opt.cinemaName} · {opt.roomName} ·{' '}
                      {formatDate(opt.startsAtIso)}{' '}
                      {formatTime(opt.startsAtIso)}
                    </option>
                  ))}
              </Select>
            )}
          </Field>

          {summary && (
            <p className="text-sm text-muted-foreground tabular-nums">
              <strong className="font-semibold text-foreground">
                {summary.movieTitle}
              </strong>{' '}
              · {summary.cinemaName} · {summary.roomName} ·{' '}
              {formatDate(summary.startsAtIso)}{' '}
              {formatTime(summary.startsAtIso)}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-control border border-border bg-muted px-4 py-3">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Ticket className="size-4 text-highlight" aria-hidden="true" />
              <span>Tổng vé</span>
            </span>
            <strong className="mt-1 block text-lg font-semibold text-foreground tabular-nums">
              {summary?.totalTickets ?? 0}
            </strong>
          </div>
          <div className="rounded-control border border-border border-l-4 border-l-status-active bg-card px-4 py-3">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <CheckCircle2
                className="size-4 text-success"
                aria-hidden="true"
              />
              <span>Đã vào rạp</span>
            </span>
            <strong className="mt-1 block text-lg font-semibold text-foreground tabular-nums">
              {summary?.checkedInCount ?? 0}
            </strong>
          </div>
          <div className="rounded-control border border-border border-l-4 border-l-status-draft bg-card px-4 py-3">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Clock className="size-4 text-status-draft" aria-hidden="true" />
              <span>Chưa vào</span>
            </span>
            <strong className="mt-1 block text-lg font-semibold text-foreground tabular-nums">
              {summary?.pendingCount ?? 0}
            </strong>
          </div>
          <div className="rounded-control border border-border border-l-4 border-l-highlight bg-card px-4 py-3">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Users className="size-4 text-highlight" aria-hidden="true" />
              <span>Tỷ lệ vào rạp</span>
            </span>
            <strong className="mt-1 block text-lg font-semibold text-foreground tabular-nums">
              {summary?.checkInRatePercent ?? 0}%
            </strong>
          </div>
        </div>
      </section>

      <section
        aria-label="Bộ lọc và danh sách khán giả"
        className="min-w-0 space-y-4 rounded-panel border border-border bg-card p-5 shadow-panel"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <Field label="Tìm mã vé, mã đơn, ghế hoặc khách" className="flex-1">
            {(control) => (
              <Input
                {...control}
                type="text"
                placeholder="TK-9A4F, SKC-..., E5…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            )}
          </Field>

          <Field label="Trạng thái soát vé" className="w-full sm:w-56">
            {(control) => (
              <Select
                {...control}
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(
                    e.target.value as 'ALL' | 'CHECKED_IN' | 'NOT_CHECKED_IN',
                  )
                }
              >
                <option value="ALL">Tất cả trạng thái</option>
                <option value="NOT_CHECKED_IN">Chưa check-in</option>
                <option value="CHECKED_IN">Đã check-in</option>
              </Select>
            )}
          </Field>
        </div>

        {filteredAttendees.length === 0 ? (
          <EmptyState
            variant="empty"
            headingLevel={2}
            title="Chưa có khán giả phù hợp"
            description="Không có vé nào khớp bộ lọc hiện tại cho suất chiếu này."
            action={
              <Button asChild variant="outline">
                <Link to="/admin/check-in">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Về quầy soát vé</span>
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            <ul
              aria-label="Danh sách khán giả trên thiết bị di động"
              className="m-0 grid list-none gap-3 p-0 md:hidden"
            >
              {filteredAttendees.map((row) => (
                <li
                  key={row.ticketCode}
                  className="space-y-2 rounded-control border border-border bg-background p-4 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 font-semibold text-foreground">
                      <span className="flex size-7 items-center justify-center rounded-control bg-accent">
                        <Ticket
                          className="size-4 text-highlight"
                          aria-hidden="true"
                        />
                      </span>
                      <span>Ghế {row.seatCodes.join(', ')}</span>
                    </span>
                    {row.checkInStatus === 'CHECKED_IN' ? (
                      <Badge tone="active">
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        <span>Đã check-in</span>
                      </Badge>
                    ) : (
                      <Badge tone="neutral">Chưa check-in</Badge>
                    )}
                  </div>
                  <p className="font-semibold tracking-wider text-highlight tabular-nums">
                    {row.ticketCode}
                  </p>
                  <p className="text-muted-foreground tabular-nums">
                    Đơn: {row.bookingCode} · {row.maskedHolderName}
                  </p>
                  <p className="text-muted-foreground tabular-nums">
                    {row.checkedInAtIso
                      ? `Vào rạp: ${formatDate(row.checkedInAtIso)} ${formatTime(row.checkedInAtIso)}`
                      : 'Chưa vào rạp'}
                  </p>
                </li>
              ))}
            </ul>

            <div className="hidden md:block">
              <Table className="[&_td]:px-3 [&_th]:px-3">
                <thead>
                  <tr>
                    <th scope="col" className="whitespace-nowrap">
                      Ghế
                    </th>
                    <th scope="col" className="whitespace-nowrap">
                      Mã vé
                    </th>
                    <th scope="col" className="whitespace-nowrap">
                      Mã đơn
                    </th>
                    <th scope="col">Khách hàng</th>
                    <th scope="col" className="whitespace-nowrap">
                      Trạng thái check-in
                    </th>
                    <th scope="col" className="whitespace-nowrap">
                      Thời điểm
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAttendees.map((row) => (
                    <tr key={row.ticketCode}>
                      <td className="whitespace-nowrap font-semibold text-foreground">
                        {row.seatCodes.join(', ')}
                      </td>
                      <td className="whitespace-nowrap font-semibold tracking-wider text-highlight tabular-nums">
                        {row.ticketCode}
                      </td>
                      <td className="whitespace-nowrap tracking-wider text-muted-foreground tabular-nums">
                        {row.bookingCode}
                      </td>
                      <td className="text-muted-foreground">
                        {row.maskedHolderName}
                      </td>
                      <td>
                        {row.checkInStatus === 'CHECKED_IN' ? (
                          <Badge tone="active">
                            <CheckCircle2
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            <span>Đã check-in</span>
                          </Badge>
                        ) : (
                          <Badge tone="neutral">Chưa check-in</Badge>
                        )}
                      </td>
                      <td className="text-muted-foreground tabular-nums">
                        {row.checkedInAtIso
                          ? `${formatDate(row.checkedInAtIso)} ${formatTime(row.checkedInAtIso)}`
                          : 'Chưa có'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
