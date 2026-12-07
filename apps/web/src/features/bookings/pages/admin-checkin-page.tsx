import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  QrCode,
  Search,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table } from '@/components/ui/table';
import { DEMO_SHOWTIME_OPTIONS } from '@/mocks/bookings';
import {
  checkTicketPreview,
  confirmCheckInPreview,
  fetchShowtimeAudience,
} from '../bookings-api';
import type { TicketValidationResult } from '../bookings-logic';
import { formatShowtimeDateTime } from '../seat-map-logic';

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
  const { showtimeId: routeShowtimeId } = useParams();
  const queryClient = useQueryClient();

  const [activeShowtimeId, setActiveShowtimeId] = useState(
    routeShowtimeId &&
      ['demo-showtime-01', 'demo-showtime-02'].includes(routeShowtimeId)
      ? routeShowtimeId
      : 'demo-showtime-01',
  );
  const activeCinemaId = 'demo-cinema-01';

  const [ticketCodeInput, setTicketCodeInput] = useState('TK-9A4F-7C2E');
  const [cameraActive, setCameraActive] = useState(false);
  const [validationResult, setValidationResult] =
    useState<TicketValidationResult | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmBanner, setConfirmBanner] = useState<string | null>(null);
  const [logs, setLogs] = useState<CheckInLogEntry[]>(INITIAL_SAMPLE_LOGS);

  const [audienceSearch, setAudienceSearch] = useState('');
  const [audienceFilter, setAudienceFilter] = useState<
    'all' | 'not_checked_in' | 'checked_in'
  >('all');

  const audienceQuery = useQuery({
    queryKey: ['admin-showtime-audience', activeShowtimeId],
    queryFn: () => fetchShowtimeAudience(activeShowtimeId),
  });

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
        setConfirmBanner(
          `Check-in thành công (giao diện mẫu) cho vé ${res.booking.ticketCode} · Ghế ${seatText}.`,
        );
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

  const audienceList = audienceQuery.data ?? [];
  const totalSoldSeats = audienceList.reduce(
    (sum, b) => sum + b.seats.reduce((sSum, seat) => sSum + seat.seatCount, 0),
    0,
  );
  const checkedInCount = audienceList.filter(
    (b) => b.checkInStatus === 'checked_in',
  ).length;
  const pendingCount = audienceList.length - checkedInCount;

  const filteredAudience = audienceList.filter((item) => {
    if (audienceFilter !== 'all' && item.checkInStatus !== audienceFilter) {
      return false;
    }
    const q = audienceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (item.ticketCode ?? '').toLowerCase().includes(q) ||
      item.bookingCode.toLowerCase().includes(q) ||
      item.seats.some((s) => s.code.toLowerCase().includes(q))
    );
  });

  const activeShowtimeMeta =
    DEMO_SHOWTIME_OPTIONS.find((s) => s.showtimeId === activeShowtimeId) ??
    DEMO_SHOWTIME_OPTIONS[0];

  return (
    <div className="sky-page-enter space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground sm:text-3xl">
            Soát vé &amp; Danh sách khán giả
          </h1>
          <p className="text-sm text-muted-foreground">
            Kiểm tra mã vé trước khi xác nhận vào rạp · Chế độ giao diện mẫu
          </p>
        </div>

        <Button
          asChild
          variant="outline"
          className="shrink-0 self-start sm:self-center"
        >
          <Link to="/admin/bookings">Danh sách đặt chỗ</Link>
        </Button>
      </div>

      {/* Thanh chọn suất chiếu & 3 chỉ số hợp nhất */}
      <section
        aria-label="Suất chiếu đang soát vé"
        className="flex flex-col justify-between gap-5 rounded-2xl border border-border bg-card p-5 lg:flex-row lg:items-center"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="checkin-showtime-select"
            className="block text-sm font-semibold text-foreground"
          >
            Suất chiếu đang vận hành (SkyCinema Nguyễn Trãi)
          </label>
          <select
            id="checkin-showtime-select"
            value={activeShowtimeId}
            onChange={(e) => {
              setActiveShowtimeId(e.target.value);
              setValidationResult(null);
              setConfirmBanner(null);
            }}
            className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm font-semibold text-foreground sm:w-auto"
          >
            <option value="demo-showtime-01">
              Đào, Phở và Piano · Phòng 03 · 20/12/2026 19:30
            </option>
            <option value="demo-showtime-02">
              Đào, Phở và Piano · Phòng 02 · 20/12/2026 21:45
            </option>
          </select>
          <p className="text-sm text-muted-foreground">
            {activeShowtimeMeta.label} · {activeShowtimeMeta.roomName}
          </p>
        </div>

        <div className="grid grid-cols-1 divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          <div className="py-2 sm:px-5 sm:py-0 sm:first:pl-0">
            <span className="block text-sm text-muted-foreground">
              Vé đã bán
            </span>
            <strong className="text-lg font-extrabold text-foreground tabular-nums">
              {audienceList.length} đơn ({totalSoldSeats} ghế)
            </strong>
          </div>
          <div className="py-2 sm:px-5 sm:py-0">
            <span className="block text-sm text-muted-foreground">
              Đã check-in
            </span>
            <strong className="text-lg font-extrabold text-success tabular-nums">
              {checkedInCount}
            </strong>
          </div>
          <div className="py-2 sm:px-5 sm:py-0 sm:last:pr-0">
            <span className="block text-sm text-muted-foreground">
              Chưa vào rạp
            </span>
            <strong className="text-lg font-extrabold text-warning tabular-nums">
              {pendingCount}
            </strong>
          </div>
        </div>
      </section>

      {confirmBanner && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-700/30 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <p className="text-emerald-900">{confirmBanner}</p>
        </div>
      )}

      {/* Khu 2 cột: Nhập/Quét vé + Kết quả kiểm tra */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <section
          aria-label="Kiểm tra và quét mã vé"
          className="space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
        >
          <h2 className="text-xl font-semibold text-foreground">
            Kiểm tra &amp; Xác nhận vé
          </h2>

          <div className="space-y-2">
            <label
              htmlFor="checkin-ticket-code"
              className="block text-sm font-semibold text-foreground"
            >
              Mã vé <span className="text-danger">*</span>
            </label>
            <Input
              id="checkin-ticket-code"
              type="text"
              value={ticketCodeInput}
              onChange={(e) => setTicketCodeInput(e.target.value)}
              placeholder="Nhập hoặc quét mã vé (VD: TK-9A4F-7C2E)"
              className="text-lg font-extrabold tracking-wider uppercase tabular-nums"
            />
          </div>

          <div className="flex flex-wrap gap-2.5">
            <Button
              type="button"
              disabled={isChecking}
              onClick={() => void handleCheckTicket()}
              className="gap-2"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{isChecking ? 'Đang kiểm tra…' : 'Kiểm tra vé'}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => setCameraActive((prev) => !prev)}
              className="gap-2"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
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
            <div className="space-y-2 rounded-xl border border-dashed border-primary/50 bg-sky-50/50 p-4 text-center text-sm text-muted-foreground">
              <QrCode
                className="mx-auto h-8 w-8 text-primary"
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

          {/* Chọn nhanh mã vé kiểm thử */}
          <div className="space-y-2 border-t border-border pt-4">
            <label
              htmlFor="checkin-quick-sample"
              className="block text-sm font-semibold text-foreground"
            >
              Chọn nhanh mã vé mẫu kiểm thử
            </label>
            <select
              id="checkin-quick-sample"
              value={
                QUICK_SAMPLE_TICKETS.some((t) => t.code === ticketCodeInput)
                  ? ticketCodeInput
                  : ''
              }
              onChange={(e) => {
                if (e.target.value) void handleCheckTicket(e.target.value);
              }}
              className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground"
            >
              <option value="">Chọn kịch bản kiểm tra…</option>
              {QUICK_SAMPLE_TICKETS.map((sample) => (
                <option key={sample.code} value={sample.code}>
                  {sample.label}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Bảng kết quả kiểm tra */}
        <section
          aria-label="Kết quả kiểm tra vé"
          className={`space-y-4 rounded-2xl border p-5 sm:p-6 ${
            validationResult === null
              ? 'border-border bg-card'
              : validationResult.ok
                ? 'border-emerald-700/40 bg-card'
                : 'border-red-700/40 bg-red-50/40'
          }`}
        >
          <h2 className="text-xl font-semibold text-foreground">
            Kết quả kiểm tra vé
          </h2>

          {validationResult === null ? (
            <p className="rounded-xl bg-surface-subtle p-6 text-center text-sm text-muted-foreground">
              Nhập mã vé và bấm Kiểm tra vé để xem trạng thái hợp lệ trước khi
              xác nhận check-in.
            </p>
          ) : validationResult.ok ? (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-700/30 bg-emerald-50 px-3 py-1 text-sm font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Vé hợp lệ, sẵn sàng check-in</span>
              </div>

              <dl className="m-0 space-y-2.5 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted-foreground">Ghế</dt>
                  <dd className="m-0 text-2xl font-extrabold text-primary tabular-nums">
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
                disabled={isConfirming}
                onClick={() => void handleConfirmCheckIn()}
                className="w-full bg-success text-white hover:bg-emerald-800"
              >
                {isConfirming
                  ? 'Đang xác nhận…'
                  : 'Xác nhận check-in (1 lần duy nhất)'}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-red-700/30 bg-red-100 px-3 py-1 text-sm font-semibold text-red-800">
                <XCircle className="h-4 w-4" aria-hidden="true" />
                <span>Từ chối check-in</span>
              </div>

              <p role="alert" className="text-base font-semibold text-red-900">
                {validationResult.message}
              </p>

              {validationResult.booking && (
                <div className="space-y-1 border-t border-red-200 pt-3 text-sm text-muted-foreground">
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
                  <p className="tabular-nums">
                    Rạp/Suất: {validationResult.booking.cinemaName} ·{' '}
                    {validationResult.booking.roomName} ·{' '}
                    {
                      formatShowtimeDateTime(
                        validationResult.booking.startsAtIso,
                      ).time
                    }
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  disabled
                  className="flex-1 disabled:border disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-600 disabled:opacity-100"
                >
                  Xác nhận check-in (bị khóa)
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setTicketCodeInput('');
                    setValidationResult(null);
                  }}
                  className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-primary hover:bg-sky-50"
                >
                  Kiểm tra mã khác
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Nhật ký soát vé gần nhất */}
      <section
        aria-label="Lịch sử soát vé gần nhất"
        className="space-y-3 rounded-2xl border border-border bg-card p-5"
      >
        <h2 className="text-xl font-semibold text-foreground">
          Lịch sử soát vé gần nhất
        </h2>
        <ul className="m-0 list-none divide-y divide-border p-0 text-sm">
          {logs.map((entry) => (
            <li
              key={entry.id}
              className={`flex items-center gap-2.5 py-2.5 font-medium ${
                entry.tone === 'success'
                  ? 'text-emerald-800'
                  : entry.tone === 'warning'
                    ? 'text-amber-900'
                    : 'text-red-800'
              }`}
            >
              {entry.tone === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : entry.tone === 'warning' ? (
                <AlertTriangle
                  className="h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
              ) : (
                <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>{entry.text}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Danh sách khán giả của suất */}
      <section
        aria-label="Danh sách khán giả suất chiếu"
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="text-xl font-semibold text-foreground">
            Danh sách khán giả suất chiếu
          </h2>

          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Input
              aria-label="Tìm mã vé hoặc ghế trong suất"
              type="text"
              placeholder="Tìm mã vé, mã đơn, ghế…"
              value={audienceSearch}
              onChange={(e) => setAudienceSearch(e.target.value)}
              className="w-full sm:w-56"
            />
            <select
              aria-label="Lọc trạng thái check-in"
              value={audienceFilter}
              onChange={(e) =>
                setAudienceFilter(
                  e.target.value as 'all' | 'not_checked_in' | 'checked_in',
                )
              }
              className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground sm:w-auto"
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="not_checked_in">Chưa check-in</option>
              <option value="checked_in">Đã check-in</option>
            </select>
          </div>
        </div>

        {filteredAudience.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Chưa có khán giả phù hợp bộ lọc.
          </p>
        ) : (
          <Table className="[&_th]:px-3 [&_td]:px-3">
            <thead>
              <tr>
                <th className="whitespace-nowrap">Ghế</th>
                <th className="whitespace-nowrap">Mã vé</th>
                <th className="whitespace-nowrap">Mã đơn</th>
                <th>Khách hàng (đã che)</th>
                <th className="whitespace-nowrap">Trạng thái check-in</th>
                <th className="whitespace-nowrap">Thời điểm</th>
              </tr>
            </thead>
            <tbody>
              {filteredAudience.map((row) => (
                <tr key={row.bookingId}>
                  <td className="whitespace-nowrap font-semibold text-foreground">
                    {row.seats.map((s) => s.code).join(', ')}
                  </td>
                  <td className="whitespace-nowrap font-bold tracking-wider text-primary tabular-nums">
                    {row.ticketCode ?? 'Chưa phát hành'}
                  </td>
                  <td className="whitespace-nowrap tracking-wider text-muted-foreground tabular-nums">
                    {row.bookingCode}
                  </td>
                  <td className="text-muted-foreground">
                    {row.customerNameMasked}
                  </td>
                  <td>
                    {row.checkInStatus === 'checked_in' ? (
                      <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-700/30 bg-emerald-50 px-3 py-0.5 text-sm font-semibold text-emerald-800">
                        <CheckCircle2
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>Đã check-in</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center whitespace-nowrap rounded-full border border-border bg-surface-subtle px-3 py-0.5 text-sm font-semibold text-muted-foreground">
                        Chưa check-in
                      </span>
                    )}
                  </td>
                  <td className="text-muted-foreground tabular-nums">
                    {row.checkedInAtIso
                      ? formatShowtimeDateTime(row.checkedInAtIso).time
                      : 'Chưa có'}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  );
}
