import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  QrCode,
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
import {
  checkTicketPreview,
  confirmCheckInPreview,
  fetchShowtimeAudience,
  loadPreviewShowtimeOptions,
} from '../bookings-api';
import type { TicketValidationResult } from '../bookings-logic';

interface CheckInLogEntry {
  id: string;
  tone: 'success' | 'danger' | 'warning';
  text: string;
}

const INITIAL_SAMPLE_LOGS: CheckInLogEntry[] = [
  {
    id: 'sample-used',
    tone: 'danger',
    text: 'Đã dùng (mẫu): TK-3B7D-1K9M · Ghế E3, E4 · Đã check-in lúc 19:12',
  },
  {
    id: 'sample-showtime',
    tone: 'warning',
    text: 'Sai suất chiếu (mẫu): TK-8H1K-2M4P · Vé thuộc Phòng 02 · 21:45',
  },
  {
    id: 'sample-cinema',
    tone: 'danger',
    text: 'Sai cụm rạp (mẫu): TK-5P9Q-4L2N · Vé thuộc SkyCinema Quận 1',
  },
];

const QUICK_SAMPLE_TICKETS = [
  { code: 'TK-9A4F-7C2E', label: 'TK-9A4F-7C2E (Hợp lệ)' },
  { code: 'TK-3B7D-1K9M', label: 'TK-3B7D-1K9M (Đã dùng)' },
  { code: 'TK-8H1K-2M4P', label: 'TK-8H1K-2M4P (Sai suất)' },
  { code: 'TK-5P9Q-4L2N', label: 'TK-5P9Q-4L2N (Sai cụm rạp)' },
] as const;

export default function AdminCheckInPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [activeShowtimeId, setActiveShowtimeId] = useState('demo-showtime-01');
  const activeCinemaId = 'demo-cinema-01';

  const [ticketCodeInput, setTicketCodeInput] = useState('TK-9A4F-7C2E');
  const [cameraActive, setCameraActive] = useState(false);
  const [validationResult, setValidationResult] =
    useState<TicketValidationResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmBanner, setConfirmBanner] = useState<string | null>(null);
  const [logs, setLogs] = useState<CheckInLogEntry[]>(INITIAL_SAMPLE_LOGS);

  const audienceQuery = useQuery({
    queryKey: ['admin-showtime-audience', activeShowtimeId],
    queryFn: () => fetchShowtimeAudience(activeShowtimeId),
  });
  const showtimeOptionsQuery = useQuery({
    queryKey: ['preview-showtime-options'],
    queryFn: loadPreviewShowtimeOptions,
    staleTime: Infinity,
  });
  const showtimeOptions = showtimeOptionsQuery.data ?? [];

  const handleCheckTicket = async (codeOverride?: string) => {
    const code = codeOverride ?? ticketCodeInput;
    if (codeOverride !== undefined) setTicketCodeInput(codeOverride);
    setIsChecking(true);
    setConfirmBanner(null);
    try {
      const res = await checkTicketPreview(
        code,
        activeShowtimeId,
        activeCinemaId,
      );
      setValidationResult(res);
      if (!res.ok) {
        setLogs((prev) => [
          {
            id: `${Date.now()}`,
            tone: res.reason === 'WRONG_SHOWTIME' ? 'warning' : 'danger',
            text: `${code.trim().toUpperCase() || '(trống)'}: ${res.message}`,
          },
          ...prev.slice(0, 5),
        ]);
      }
    } finally {
      setIsChecking(false);
    }
  };

  const handleConfirmCheckIn = async () => {
    if (!validationResult?.ok || isConfirming) return;
    setIsConfirming(true);
    try {
      const res = await confirmCheckInPreview(
        validationResult.booking.ticketCode ?? ticketCodeInput,
        activeShowtimeId,
        activeCinemaId,
      );
      setValidationResult(res);
      if (res.ok) {
        const seatText = res.booking.seats.map((s) => s.code).join(', ');
        const msg = `Check-in thành công (giao diện mẫu) cho vé ${res.booking.ticketCode} · Ghế ${seatText}.`;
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
            text: `Check-in thành công: ${res.booking.ticketCode} · Ghế ${seatText}`,
          },
          ...prev.slice(0, 5),
        ]);
        await queryClient.invalidateQueries({
          queryKey: ['admin-showtime-audience', activeShowtimeId],
        });
      }
    } finally {
      setIsConfirming(false);
    }
  };

  if (audienceQuery.isError) {
    return (
      <div className="grid min-w-0 gap-6">
        <title>Soát vé · SkyCinema</title>
        <AdminPageHeader title="Soát vé" sampleData />
        <div className="rounded-panel border border-border bg-card shadow-panel">
          <EmptyState
            variant="error"
            headingLevel={2}
            title="Không thể tải dữ liệu suất chiếu"
            description="Vui lòng thử tải lại dữ liệu suất chiếu trước khi soát vé."
            action={
              <Button
                type="button"
                onClick={() => void audienceQuery.refetch()}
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
    (sum, b) => sum + b.seats.reduce((sSum, seat) => sSum + seat.seatCount, 0),
    0,
  );
  const checkedInCount = audienceList.filter(
    (b) => b.checkInStatus === 'checked_in',
  ).length;
  const pendingCount = audienceList.length - checkedInCount;

  const activeShowtimeMeta =
    showtimeOptions.find((s) => s.showtimeId === activeShowtimeId) ??
    showtimeOptions[0];

  return (
    <div className="grid min-w-0 gap-6">
      <title>Soát vé · SkyCinema</title>
      <AdminPageHeader
        title="Soát vé"
        sampleData
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline">
              <Link to={`/admin/showtimes/${activeShowtimeId}/audience`}>
                <Users className="size-4" aria-hidden="true" />
                <span>Xem khán giả của suất</span>
              </Link>
            </Button>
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
          <Field label="Suất chiếu đang vận hành (SkyCinema Nguyễn Trãi)">
            {(control) => (
              <Select
                {...control}
                className="w-full min-w-0"
                value={activeShowtimeId}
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
                      {option.label} · {option.roomName} · {option.timeLabel}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <p className="text-sm text-muted-foreground">
            {activeShowtimeMeta?.label} · {activeShowtimeMeta?.roomName}
          </p>
        </div>

        {audienceQuery.isPending ? (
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
                {audienceList.length} đơn ({totalSoldSeats} ghế)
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

          <Field label="Mã vé" required>
            {(control) => (
              <Input
                {...control}
                type="text"
                spellCheck={false}
                autoComplete="off"
                value={ticketCodeInput}
                onChange={(e) => setTicketCodeInput(e.target.value)}
                placeholder="TK-9A4F-7C2E…"
                className="text-lg font-semibold tracking-wider uppercase tabular-nums"
              />
            )}
          </Field>

          <div className="flex flex-wrap gap-2.5">
            <Button
              type="button"
              loading={isChecking}
              disabled={isChecking}
              onClick={() => void handleCheckTicket()}
            >
              {!isChecking && <Search className="size-4" aria-hidden="true" />}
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

          {!cameraActive ? (
            <p className="text-sm text-muted-foreground">
              Camera đang tắt mặc định, chỉ bật khi nhân viên bấm nút mở quét
              QR.
            </p>
          ) : (
            <div className="space-y-2 rounded-control border border-dashed border-highlight/50 bg-accent/50 p-4 text-center text-sm text-muted-foreground">
              <QrCode
                className="mx-auto size-8 text-highlight"
                aria-hidden="true"
              />
              <p className="font-semibold text-foreground">
                Khung xem trước camera quét QR (mẫu)
              </p>
              <p>
                Trong bản tích hợp trình duyệt, camera chỉ xin quyền sau thao
                tác bấm nút của nhân viên.
              </p>
            </div>
          )}

          <div className="border-t border-border pt-4">
            <Field label="Chọn nhanh mã vé mẫu kiểm thử">
              {(control) => (
                <Select
                  {...control}
                  className="w-full min-w-0"
                  value={
                    QUICK_SAMPLE_TICKETS.some((t) => t.code === ticketCodeInput)
                      ? ticketCodeInput
                      : ''
                  }
                  onChange={(e) => {
                    if (e.target.value) void handleCheckTicket(e.target.value);
                  }}
                >
                  <option value="">Chọn kịch bản kiểm tra…</option>
                  {QUICK_SAMPLE_TICKETS.map((sample) => (
                    <option key={sample.code} value={sample.code}>
                      {sample.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </section>

        <section
          aria-label="Kết quả kiểm tra vé"
          className={cn(
            'min-w-0 space-y-4 rounded-panel border bg-card p-5 shadow-panel sm:p-6',
            validationResult === null
              ? 'border-border'
              : validationResult.ok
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
          ) : validationResult.ok ? (
            <div className="space-y-4">
              <Badge tone="active">
                <CheckCircle2 className="size-3.5" aria-hidden="true" />
                <span>Vé hợp lệ, sẵn sàng check-in</span>
              </Badge>

              <dl className="m-0 space-y-2.5 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted-foreground">Ghế</dt>
                  <dd className="m-0 text-2xl font-semibold text-highlight tabular-nums">
                    {validationResult.booking.seats
                      .map((s) => s.code)
                      .join(', ')}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Mã đơn / Mã vé</dt>
                  <dd className="m-0 font-semibold tracking-wider text-foreground tabular-nums">
                    {validationResult.booking.bookingCode} ·{' '}
                    {validationResult.booking.ticketCode}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Phim &amp; phòng</dt>
                  <dd className="m-0 font-semibold text-foreground">
                    {validationResult.booking.movieTitle} ·{' '}
                    {validationResult.booking.roomName}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-muted-foreground">Khách hàng (đã che)</dt>
                  <dd className="m-0 font-semibold text-foreground">
                    {validationResult.booking.customerNameMasked}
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
                {validationResult.message}
              </p>

              {validationResult.booking && (
                <div className="space-y-1 border-t border-destructive/20 pt-3 text-sm text-muted-foreground">
                  <p>
                    Đơn:{' '}
                    <strong className="font-semibold text-foreground tabular-nums">
                      {validationResult.booking.bookingCode}
                    </strong>{' '}
                    · Ghế:{' '}
                    <strong className="font-semibold text-foreground">
                      {validationResult.booking.seats
                        .map((s) => s.code)
                        .join(', ')}
                    </strong>
                  </p>
                  <p>
                    Rạp/Suất: {validationResult.booking.cinemaName} ·{' '}
                    {validationResult.booking.roomName}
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
                    setTicketCodeInput('');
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
          <Button
            asChild
            variant="link"
            size="sm"
            className="min-h-11 sm:min-h-9"
          >
            <Link to={`/admin/showtimes/${activeShowtimeId}/audience`}>
              Mở toàn bộ danh sách khán giả suất này
            </Link>
          </Button>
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
