import { Suspense, lazy, useCallback, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Search,
  Users,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AdminPageHeader } from '@/components/admin/admin-page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton, SkeletonGroup } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast-context';
import { cn } from '@/lib/utils';
import { useAuth } from '@/features/auth/auth-context';
import {
  confirmStaffCheckIn,
  fetchStaffShowtimes,
  fetchShowtimeAudience,
  validateStaffTicket,
} from '../bookings-api';
import type { TicketValidationResponse } from '@skycinema/contracts';
const LazyTicketQrScanner = lazy(() =>
  import('../components/ticket-qr-scanner').then((mod) => ({
    default: mod.TicketQrScanner,
  })),
);

interface CheckInLogEntry {
  id: string;
  tone: 'success' | 'danger' | 'warning';
  text: string;
}

type ValidationResult = TicketValidationResponse['data'];

const rejectionMessages: Record<
  Exclude<ValidationResult, { valid: true }>['reasonCode'],
  string
> = {
  TICKET_NOT_FOUND: 'Không tìm thấy mã vé.',
  TICKET_INVALID: 'Trạng thái vé không hợp lệ.',
  PAYMENT_NOT_CONFIRMED: 'Đơn chưa được xác nhận thanh toán.',
  TICKET_VOIDED: 'Vé đã bị vô hiệu hóa.',
  ALREADY_USED: 'Vé này đã được check-in.',
  WRONG_SHOWTIME: 'Vé không thuộc suất chiếu đang soát.',
  WRONG_CINEMA: 'Vé không thuộc cụm rạp đang soát.',
};

export default function AdminCheckInPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { accessToken, user } = useAuth();

  const [activeShowtimeId, setActiveShowtimeId] = useState('');

  const [ticketCodeInput, setTicketCodeInput] = useState('');
  const ticketCodeInputRef = useRef(ticketCodeInput);
  const updateTicketCodeInput = useCallback((value: string) => {
    ticketCodeInputRef.current = value;
    setTicketCodeInput(value);
  }, []);
  const [cameraActive, setCameraActive] = useState(false);
  const [validationResult, setValidationResult] =
    useState<ValidationResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmBanner, setConfirmBanner] = useState<string | null>(null);
  const [logs, setLogs] = useState<CheckInLogEntry[]>([]);

  const showtimeOptionsQuery = useQuery({
    queryKey: ['staff-showtimes', user?.id ?? null],
    queryFn: () => fetchStaffShowtimes({ accessToken }),
    enabled: Boolean(accessToken),
  });
  const showtimeOptions = showtimeOptionsQuery.data ?? [];
  const selectedShowtimeId =
    activeShowtimeId || showtimeOptions[0]?.showtimeId || '';
  const audienceQuery = useQuery({
    queryKey: ['admin-showtime-audience', user?.id ?? null, selectedShowtimeId],
    queryFn: () => fetchShowtimeAudience(selectedShowtimeId, { accessToken }),
    enabled: Boolean(accessToken) && Boolean(selectedShowtimeId),
  });

  const handleCheckTicket = useCallback(
    async (codeOverride?: string) => {
      const code = codeOverride ?? ticketCodeInputRef.current;
      if (codeOverride !== undefined) updateTicketCodeInput(codeOverride);
      if (!selectedShowtimeId || !code.trim()) return;
      setIsChecking(true);
      setConfirmBanner(null);
      try {
        const res = await validateStaffTicket(selectedShowtimeId, code, {
          accessToken,
        });
        setValidationResult(res);
        if (!res.valid) {
          setLogs((prev) => [
            {
              id: `${Date.now()}`,
              tone: res.reasonCode === 'WRONG_SHOWTIME' ? 'warning' : 'danger',
              text: `${code.trim().toUpperCase()}: ${rejectionMessages[res.reasonCode]}`,
            },
            ...prev.slice(0, 5),
          ]);
        }
      } catch (error) {
        toast({
          title: 'Không thể kiểm tra vé',
          description:
            error instanceof Error ? error.message : 'Vui lòng thử lại.',
          variant: 'error',
        });
      } finally {
        setIsChecking(false);
      }
    },
    [accessToken, selectedShowtimeId, toast, updateTicketCodeInput],
  );

  const handleConfirmCheckIn = async () => {
    if (!validationResult?.valid || isConfirming) return;
    setIsConfirming(true);
    try {
      const res = await confirmStaffCheckIn(
        selectedShowtimeId,
        validationResult.ticket.ticketCode,
        { accessToken },
      );
      const seatText = res.seatCodes.join(', ');
      const msg = `Check-in thành công cho vé ${res.ticketCode} · Ghế ${seatText}.`;
      setConfirmBanner(msg);
      toast({
        title: 'Xác nhận check-in thành công',
        description: msg,
        variant: 'success',
      });
      setLogs((prev) => [
        {
          id: `${Date.now()}`,
          tone: 'success',
          text: `Check-in thành công: ${res.ticketCode} · Ghế ${seatText}`,
        },
        ...prev.slice(0, 5),
      ]);
      await queryClient.invalidateQueries({
        queryKey: [
          'admin-showtime-audience',
          user?.id ?? null,
          selectedShowtimeId,
        ],
      });
      setValidationResult(null);
    } catch (error) {
      toast({
        title: 'Không thể xác nhận check-in',
        description:
          error instanceof Error ? error.message : 'Vui lòng kiểm tra lại vé.',
        variant: 'error',
      });
    } finally {
      setIsConfirming(false);
    }
  };

  const onTicketCode = useCallback(
    (ticketCode: string) => {
      setCameraActive(false);
      void handleCheckTicket(ticketCode);
    },
    [handleCheckTicket],
  );

  if (showtimeOptionsQuery.isError || audienceQuery.isError) {
    return (
      <div className="grid min-w-0 gap-6">
        <title>Soát vé · SkyCinema</title>
        <AdminPageHeader title="Soát vé" />
        <div className="rounded-panel border border-border bg-card shadow-panel">
          <EmptyState
            variant="error"
            headingLevel={2}
            title="Không thể tải dữ liệu suất chiếu"
            description="Vui lòng thử tải lại dữ liệu suất chiếu trước khi soát vé."
            action={
              <Button
                type="button"
                onClick={() => {
                  if (showtimeOptionsQuery.isError) {
                    void showtimeOptionsQuery.refetch();
                  }
                  if (audienceQuery.isError) {
                    void audienceQuery.refetch();
                  }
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

  const audienceList = audienceQuery.data ?? [];
  const totalSoldSeats = audienceList.reduce(
    (sum, ticket) => sum + ticket.seatCodes.length,
    0,
  );
  const checkedInCount = audienceList.filter(
    (b) => b.checkInStatus === 'checked_in',
  ).length;
  const pendingCount = audienceList.length - checkedInCount;

  const activeShowtimeMeta =
    showtimeOptions.find((s) => s.showtimeId === selectedShowtimeId) ??
    showtimeOptions[0];

  return (
    <div className="grid min-w-0 gap-6">
      <title>Soát vé · SkyCinema</title>
      <AdminPageHeader
        title="Soát vé"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {selectedShowtimeId ? (
              <Button asChild variant="outline">
                <Link to={`/admin/showtimes/${selectedShowtimeId}/audience`}>
                  <Users className="size-4" aria-hidden="true" />
                  <span>Xem khán giả của suất</span>
                </Link>
              </Button>
            ) : (
              <Button type="button" variant="outline" disabled>
                <Users className="size-4" aria-hidden="true" />
                <span>Xem khán giả của suất</span>
              </Button>
            )}
            <Button asChild variant="ghost">
              <Link to="/admin/bookings">Đặt chỗ</Link>
            </Button>
          </div>
        }
      />

      <section
        aria-label="Suất chiếu đang soát vé"
        className="flex min-w-0 flex-col justify-between gap-5 rounded-panel border border-border bg-card p-5 shadow-panel lg:flex-row lg:items-center"
      >
        <div className="min-w-0 space-y-1.5">
          <Field label="Suất chiếu đang vận hành">
            {(control) => (
              <Select
                {...control}
                className="w-full min-w-0"
                value={selectedShowtimeId}
                onChange={(e) => {
                  setActiveShowtimeId(e.target.value);
                  setValidationResult(null);
                  setConfirmBanner(null);
                }}
              >
                {showtimeOptions
                  .filter(
                    (option) => option.showtimeId !== 'demo-showtime-closed',
                  )
                  .map((option) => (
                    <option key={option.showtimeId} value={option.showtimeId}>
                      {option.movieTitle} · {option.cinemaName} ·{' '}
                      {option.roomName} ·{' '}
                      {new Date(option.startsAtIso).toLocaleString('vi-VN')}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <p className="text-sm text-muted-foreground">
            {activeShowtimeMeta?.movieTitle} · {activeShowtimeMeta?.cinemaName}{' '}
            · {activeShowtimeMeta?.roomName}
          </p>
        </div>

        {showtimeOptionsQuery.isPending ||
        (Boolean(selectedShowtimeId) && audienceQuery.isPending) ? (
          <SkeletonGroup
            label="Đang tải thống kê suất chiếu"
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            <Skeleton className="h-12 w-32 rounded-control" />
            <Skeleton className="h-12 w-24 rounded-control" />
            <Skeleton className="h-12 w-24 rounded-control" />
          </SkeletonGroup>
        ) : (
          <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="py-2 sm:px-5 sm:py-0 sm:first:pl-0">
              <span className="block text-sm text-muted-foreground">
                Vé đã bán
              </span>
              <strong className="text-lg font-semibold text-foreground tabular-nums">
                {audienceList.length} vé ({totalSoldSeats} ghế)
              </strong>
            </div>
            <div className="py-2 sm:px-5 sm:py-0">
              <span className="block text-sm text-muted-foreground">
                Đã check-in
              </span>
              <strong className="text-lg font-semibold text-success tabular-nums">
                {checkedInCount}
              </strong>
            </div>
            <div className="py-2 sm:px-5 sm:py-0 sm:last:pr-0">
              <span className="block text-sm text-muted-foreground">
                Chưa vào rạp
              </span>
              <strong className="text-lg font-semibold text-status-draft tabular-nums">
                {pendingCount}
              </strong>
            </div>
          </div>
        )}
      </section>

      {confirmBanner && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-panel border border-status-active/30 bg-success-soft px-4 py-3 text-sm font-semibold text-success"
        >
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          <p>{confirmBanner}</p>
        </div>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <section
          aria-label="Kiểm tra và quét mã vé"
          className="min-w-0 space-y-4 rounded-panel border border-border bg-card p-5 shadow-panel sm:p-6"
        >
          <h2 className="font-sans text-lg font-semibold text-foreground">
            Kiểm tra &amp; Quét mã vé
          </h2>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleCheckTicket();
            }}
            className="space-y-4"
          >
            <Field label="Mã vé" required>
              {(control) => (
                <Input
                  {...control}
                  type="text"
                  spellCheck={false}
                  autoComplete="off"
                  value={ticketCodeInput}
                  onChange={(e) => updateTicketCodeInput(e.target.value)}
                  placeholder="TK-9A4F-7C2E…"
                  className="text-lg font-semibold tracking-wider uppercase tabular-nums"
                />
              )}
            </Field>

            <div className="flex flex-wrap gap-2.5">
              <Button type="submit" loading={isChecking} disabled={isChecking}>
                {!isChecking && (
                  <Search className="size-4" aria-hidden="true" />
                )}
                <span>{isChecking ? 'Đang kiểm tra…' : 'Kiểm tra vé'}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => setCameraActive((prev) => !prev)}
              >
                <Camera className="size-4" aria-hidden="true" />
                <span>
                  {cameraActive ? 'Tắt camera quét QR' : 'Bật camera quét QR'}
                </span>
              </Button>
            </div>
          </form>

          {!cameraActive ? (
            <p className="text-sm text-muted-foreground">
              Camera chỉ được mở sau khi nhân viên chủ động bấm nút.
            </p>
          ) : (
            <Suspense
              fallback={
                <p role="status" className="text-sm text-muted-foreground">
                  Đang tải trình quét mã QR…
                </p>
              }
            >
              <LazyTicketQrScanner
                onTicketCode={onTicketCode}
                onClose={() => setCameraActive(false)}
              />
            </Suspense>
          )}
        </section>

        <section
          aria-label="Kết quả kiểm tra vé"
          className={cn(
            'min-w-0 space-y-4 rounded-panel border bg-card p-5 shadow-panel sm:p-6',
            validationResult === null
              ? 'border-border'
              : validationResult.valid
                ? 'border-status-active/40'
                : 'border-destructive/40 bg-destructive-soft/35',
          )}
        >
          <h2 className="font-sans text-lg font-semibold text-foreground">
            Kết quả kiểm tra vé
          </h2>

          {validationResult === null ? (
            <p className="rounded-control bg-muted p-6 text-center text-sm text-muted-foreground">
              Nhập mã vé và bấm Kiểm tra vé để xem trạng thái hợp lệ trước khi
              xác nhận check-in.
            </p>
          ) : validationResult.valid ? (
            <div className="space-y-4">
              <Badge tone="active">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>Vé hợp lệ, sẵn sàng check-in</span>
              </Badge>

              <dl className="m-0 space-y-2.5 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted-foreground">Ghế</dt>
                  <dd className="m-0 text-2xl font-semibold text-highlight tabular-nums">
                    {validationResult.ticket.seatCodes.join(', ')}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Mã đơn / Mã vé</dt>
                  <dd className="m-0 font-semibold tracking-wider text-foreground tabular-nums">
                    {validationResult.ticket.bookingCode} ·{' '}
                    {validationResult.ticket.ticketCode}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Phim &amp; phòng</dt>
                  <dd className="m-0 font-semibold text-foreground">
                    {
                      showtimeOptions.find(
                        (option) => option.showtimeId === selectedShowtimeId,
                      )?.movieTitle
                    }
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Khách hàng</dt>
                  <dd className="m-0 font-semibold text-foreground">
                    {validationResult.ticket.customerName}
                  </dd>
                </div>
              </dl>

              <Button
                type="button"
                loading={isConfirming}
                disabled={isConfirming}
                onClick={() => void handleConfirmCheckIn()}
                className="w-full"
              >
                {isConfirming
                  ? 'Đang xác nhận…'
                  : 'Xác nhận check-in (1 lần duy nhất)'}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <Badge tone="danger">
                <XCircle className="size-3.5" aria-hidden="true" />
                <span>Từ chối check-in</span>
              </Badge>

              <p
                role="alert"
                className="text-base font-semibold text-destructive"
              >
                {rejectionMessages[validationResult.reasonCode]}
              </p>

              {validationResult.ticket && (
                <div className="space-y-1 border-t border-destructive/20 pt-3 text-sm text-muted-foreground">
                  <p>
                    Đơn:{' '}
                    <strong className="font-semibold text-foreground tabular-nums">
                      {validationResult.ticket.bookingCode}
                    </strong>{' '}
                    · Ghế:{' '}
                    <strong className="font-semibold text-foreground">
                      {validationResult.ticket.seatCodes.join(', ')}
                    </strong>
                  </p>
                  <p>
                    Rạp/Suất:{' '}
                    {
                      showtimeOptions.find(
                        (option) => option.showtimeId === selectedShowtimeId,
                      )?.cinemaName
                    }
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" disabled className="flex-1">
                  Xác nhận check-in (bị khóa)
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    updateTicketCodeInput('');
                    setValidationResult(null);
                  }}
                >
                  Kiểm tra mã khác
                </Button>
              </div>
            </div>
          )}
        </section>
      </div>

      <section
        aria-label="Lịch sử soát vé gần nhất"
        className="min-w-0 space-y-3 rounded-panel border border-border bg-card p-5 shadow-panel"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-sans text-lg font-semibold text-foreground">
            Lịch sử soát vé gần nhất
          </h2>
          {selectedShowtimeId && (
            <Button
              asChild
              variant="link"
              size="sm"
              className="min-h-11 sm:min-h-9"
            >
              <Link to={`/admin/showtimes/${selectedShowtimeId}/audience`}>
                Mở toàn bộ danh sách khán giả suất này
              </Link>
            </Button>
          )}
        </div>

        <ul className="m-0 list-none divide-y divide-border p-0 text-sm">
          {logs.map((entry) => (
            <li
              key={entry.id}
              className="flex flex-wrap items-center gap-2.5 py-2.5 text-foreground"
            >
              {entry.tone === 'success' ? (
                <CheckCircle2
                  className="size-4 shrink-0 text-success"
                  aria-hidden="true"
                />
              ) : entry.tone === 'warning' ? (
                <AlertTriangle
                  className="size-4 shrink-0 text-status-draft"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  className="size-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
              )}
              <Badge
                tone={
                  entry.tone === 'success'
                    ? 'active'
                    : entry.tone === 'warning'
                      ? 'draft'
                      : 'danger'
                }
              >
                {entry.tone === 'success'
                  ? 'Hợp lệ'
                  : entry.tone === 'warning'
                    ? 'Cảnh báo'
                    : 'Từ chối'}
              </Badge>
              <span className="font-semibold">{entry.text}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
