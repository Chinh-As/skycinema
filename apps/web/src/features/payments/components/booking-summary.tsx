import { CalendarDays, MapPin, Ticket } from 'lucide-react';
import { Badge } from '../../../components/ui/badge';
import { formatDate, formatPrice, formatTime } from '../../../lib/format';
import { PREVIEW_BOOKING, PREVIEW_BOOKING_REF } from '../demo-payment';

export function BookingSummary() {
  const booking = PREVIEW_BOOKING;
  return (
    <aside
      className="payment-preview__card payment-preview__ticket rounded-panel border border-border bg-card p-6 shadow-panel"
      aria-labelledby="payment-summary-title"
    >
      <div className="payment-preview__ticket-label">
        <Ticket aria-hidden="true" className="size-5" />
        <h2 id="payment-summary-title">Tóm tắt đặt vé</h2>
        <Badge>Dữ liệu mẫu</Badge>
      </div>
      <div className="payment-preview__movie">
        <span className="payment-preview__movie-icon">
          <Ticket size={28} aria-hidden="true" />
        </span>
        <div>
          <h3>{booking.movieTitle}</h3>
          <p>{booking.format}</p>
          <Badge tone="highlight">2 ghế VIP</Badge>
        </div>
      </div>
      <div className="payment-preview__showtime">
        <MapPin aria-hidden="true" className="size-4" />
        <div>
          <strong>{booking.cinemaName}</strong>
          <p>{booking.roomName}</p>
        </div>
      </div>
      <div className="payment-preview__showtime">
        <CalendarDays aria-hidden="true" className="size-4" />
        <div>
          <strong>
            {formatDate(booking.startsAt)} · {formatTime(booking.startsAt)}
          </strong>
          <p>Giờ Việt Nam</p>
        </div>
      </div>
      <dl className="payment-preview__details">
        <div>
          <dt>Mã mẫu</dt>
          <dd>{PREVIEW_BOOKING_REF}</dd>
        </div>
        <div>
          <dt>Ghế đã chọn</dt>
          <dd>{booking.seatCodes.join(', ')}</dd>
        </div>
      </dl>
      <dl className="payment-preview__details payment-preview__prices">
        <div>
          <dt>2 ghế VIP</dt>
          <dd>{formatPrice(booking.seatsAmountVnd)}</dd>
        </div>
        <div>
          <dt>{booking.comboName}</dt>
          <dd>{formatPrice(booking.combosAmountVnd)}</dd>
        </div>
        <div className="payment-preview__total">
          <dt>Tổng thanh toán mẫu</dt>
          <dd>{formatPrice(booking.totalVnd)}</dd>
        </div>
      </dl>
      <p className="payment-preview__small">
        Thông tin minh họa để duyệt giao diện, chưa phải đơn đặt vé thật.
      </p>
    </aside>
  );
}
