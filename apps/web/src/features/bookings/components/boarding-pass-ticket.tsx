import { Plane, ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  AGE_RATINGS,
  AgeRatingBadge,
  type AgeRating,
} from '@/components/ui/age-rating-badge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  formatDate,
  formatPrice,
  formatTime,
  formatWeekday,
} from '@/lib/format';
import type { BookingStatus } from '../bookings-logic';
import { BookingStatusBadge } from './booking-status-badge';

export interface BoardingPassTicketProps {
  bookingId: string;
  bookingCode: string;
  ticketCode: string | null;
  status: BookingStatus;
  checkInStatus: 'not_checked_in' | 'checked_in';
  isSampleData: boolean;
  movieTitle: string;
  ageRating: string;
  format: string;
  cinemaName: string;
  roomName: string;
  startsAtIso: string;
  seatLabels: readonly string[];
  combos: readonly {
    id: string;
    name: string;
    quantity: number;
    unitPriceVnd: number;
    lineTotalVnd: number;
  }[];
  priceSnapshot: {
    ticketSubtotalVnd: number;
    comboSubtotalVnd: number;
    totalVnd: number;
  };
  maskedCustomer: {
    fullName: string;
    email: string;
    phone?: string;
  };
  visibility?: 'full' | 'masked';
  qrPayload: string | null;
}

function normalizeAgeRating(rating: string): AgeRating {
  return (AGE_RATINGS as readonly string[]).includes(rating)
    ? (rating as AgeRating)
    : 'P';
}

function BoardingPassQrGraphic({ payload }: { payload: string }) {
  return (
    <div className="mx-auto flex w-fit flex-col items-center rounded-panel border border-border bg-card p-3.5 shadow-panel">
      <svg
        width="160"
        height="160"
        viewBox="0 0 160 160"
        role="img"
        aria-label={`Mã QR vé điện tử ${payload}`}
        className="text-foreground"
      >
        <rect width="160" height="160" fill="var(--card)" />
        <rect x="12" y="12" width="40" height="40" fill="currentColor" />
        <rect x="18" y="18" width="28" height="28" fill="var(--card)" />
        <rect x="24" y="24" width="16" height="16" fill="currentColor" />

        <rect x="108" y="12" width="40" height="40" fill="currentColor" />
        <rect x="114" y="18" width="28" height="28" fill="var(--card)" />
        <rect x="120" y="24" width="16" height="16" fill="currentColor" />

        <rect x="12" y="108" width="40" height="40" fill="currentColor" />
        <rect x="18" y="114" width="28" height="28" fill="var(--card)" />
        <rect x="24" y="120" width="16" height="16" fill="currentColor" />

        <rect x="64" y="16" width="8" height="8" fill="currentColor" />
        <rect x="80" y="16" width="16" height="8" fill="currentColor" />
        <rect x="64" y="32" width="16" height="8" fill="currentColor" />
        <rect x="88" y="32" width="8" height="8" fill="currentColor" />
        <rect x="64" y="48" width="8" height="16" fill="currentColor" />
        <rect x="80" y="48" width="16" height="8" fill="currentColor" />

        <rect x="16" y="64" width="16" height="8" fill="currentColor" />
        <rect x="40" y="64" width="8" height="16" fill="currentColor" />
        <rect x="64" y="64" width="24" height="24" fill="var(--highlight)" />
        <rect x="70" y="70" width="12" height="12" fill="var(--card)" />
        <rect x="96" y="64" width="16" height="8" fill="currentColor" />
        <rect x="128" y="64" width="16" height="16" fill="currentColor" />

        <rect x="16" y="88" width="16" height="8" fill="currentColor" />
        <rect x="56" y="96" width="8" height="16" fill="currentColor" />
        <rect x="72" y="96" width="16" height="8" fill="currentColor" />
        <rect x="104" y="88" width="16" height="16" fill="currentColor" />
        <rect x="132" y="96" width="12" height="12" fill="currentColor" />

        <rect x="64" y="120" width="16" height="8" fill="currentColor" />
        <rect x="88" y="112" width="8" height="24" fill="currentColor" />
        <rect x="108" y="120" width="24" height="8" fill="currentColor" />
        <rect x="64" y="136" width="16" height="12" fill="currentColor" />
        <rect x="104" y="136" width="16" height="12" fill="currentColor" />
        <rect x="132" y="132" width="16" height="16" fill="currentColor" />
      </svg>
    </div>
  );
}

export function BoardingPassTicket({
  bookingId,
  bookingCode,
  ticketCode,
  status,
  checkInStatus,
  isSampleData,
  movieTitle,
  ageRating,
  format,
  cinemaName,
  roomName,
  startsAtIso,
  seatLabels,
  combos,
  priceSnapshot,
  maskedCustomer,
  visibility = 'masked',
  qrPayload,
}: BoardingPassTicketProps) {
  const isConfirmed =
    status === 'confirmed' && Boolean(ticketCode && qrPayload);

  return (
    <article
      aria-label="Thẻ lên máy bay vé điện tử"
      className="overflow-hidden rounded-panel border border-border bg-card shadow-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 bg-primary px-5 py-4 text-primary-foreground sm:px-6">
        <div className="flex items-center gap-2.5">
          <Plane className="size-5 shrink-0" aria-hidden="true" />
          <span className="font-display text-lg tracking-wide">
            SkyCinema Boarding Pass
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSampleData && <Badge tone="highlight">Dữ liệu mẫu</Badge>}
          <BookingStatusBadge
            status={status}
            extraText={
              status === 'confirmed'
                ? checkInStatus === 'checked_in'
                  ? 'Đã check-in'
                  : 'Chưa check-in'
                : undefined
            }
          />
        </div>
      </div>

      <div className="grid md:grid-cols-[1fr_auto]">
        <div className="space-y-5 p-5 sm:p-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <AgeRatingBadge rating={normalizeAgeRating(ageRating)} />
              <Badge tone="neutral">{format}</Badge>
              <span className="text-sm text-muted-foreground tabular-nums">
                Mã đặt chỗ: {bookingCode}
              </span>
            </div>

            <h2 className="font-display text-[26px] leading-tight text-foreground">
              {movieTitle}
            </h2>
          </div>

          <dl className="m-0 grid grid-cols-2 gap-4 rounded-control bg-muted p-4 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Cụm rạp &amp; phòng</dt>
              <dd className="m-0 mt-1 font-semibold text-foreground">
                {cinemaName} · {roomName}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Ngày &amp; giờ chiếu</dt>
              <dd className="m-0 mt-1 font-semibold text-foreground tabular-nums">
                {formatWeekday(startsAtIso)} {formatDate(startsAtIso)} ·{' '}
                {formatTime(startsAtIso)}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-muted-foreground">Ghế</dt>
              <dd className="m-0 mt-1 text-lg font-semibold text-highlight tabular-nums">
                {seatLabels.join(', ')}
              </dd>
            </div>
          </dl>

          <div className="space-y-2 border-t border-border pt-4 text-sm">
            <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
              <span>
                {visibility === 'full' ? 'Hành khách:' : 'Hành khách (đã che):'}
              </span>
              <span className="font-semibold text-foreground">
                {maskedCustomer.fullName} · {maskedCustomer.email}
                {maskedCustomer.phone ? ` · ${maskedCustomer.phone}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
              <span>Tiền vé ({seatLabels.length} mục ghế)</span>
              <span className="font-semibold text-foreground tabular-nums">
                {formatPrice(priceSnapshot.ticketSubtotalVnd)}
              </span>
            </div>
            {combos.length > 0 && (
              <div className="flex flex-wrap justify-between gap-2 text-muted-foreground">
                <span>
                  Combo:{' '}
                  {combos
                    .map((combo) => `${combo.quantity} × ${combo.name}`)
                    .join(', ')}
                </span>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatPrice(priceSnapshot.comboSubtotalVnd)}
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-2">
              <span className="font-semibold text-muted-foreground">
                Tổng bản chụp giá
              </span>
              <span className="text-lg font-semibold text-foreground tabular-nums">
                {formatPrice(priceSnapshot.totalVnd)}
              </span>
            </div>
          </div>
        </div>

        <div className="relative flex items-center justify-center border-t border-dashed border-field bg-accent/35 p-5 md:w-72 md:border-t-0 md:border-l sm:p-6">
          {isConfirmed && qrPayload && ticketCode ? (
            <div className="space-y-4 text-center">
              <BoardingPassQrGraphic payload={qrPayload} />

              <div className="space-y-1">
                <span className="block text-sm font-semibold tracking-wide text-muted-foreground uppercase">
                  Mã vé điện tử
                </span>
                <p className="text-xl font-semibold tracking-widest text-foreground tabular-nums">
                  {ticketCode}
                </p>
                {isSampleData && (
                  <p className="text-xs font-semibold text-status-draft">
                    Vé xem trước dùng dữ liệu mẫu
                  </p>
                )}
              </div>

              <p className="text-xs leading-relaxed text-muted-foreground">
                Xuất trình mã QR hoặc mã vé tại quầy trước giờ chiếu 15 phút.
                Mỗi vé chỉ check-in một lần.
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-card text-muted-foreground shadow-panel">
                <ShieldAlert className="size-6" aria-hidden="true" />
              </div>
              <h3 className="font-sans text-base font-semibold text-foreground">
                Không có vé QR hợp lệ
              </h3>
              <p className="text-sm text-muted-foreground">
                {status === 'pending_payment'
                  ? 'Vé QR chỉ phát hành sau khi thanh toán thành công.'
                  : 'Đơn đã hủy hoặc hết hạn giữ ghế nên mã vé không còn hiệu lực.'}
              </p>
              {status === 'pending_payment' && (
                <Button asChild size="sm" className="min-h-11 sm:min-h-9">
                  <Link
                    to={`/payments?bookingId=${encodeURIComponent(bookingId)}`}
                  >
                    Thanh toán ngay
                  </Link>
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
