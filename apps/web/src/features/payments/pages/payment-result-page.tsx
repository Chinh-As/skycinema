import { Link } from 'react-router-dom';
import { CircleCheck, CircleX, Clock3 } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Badge } from '../../../components/ui/badge';
import { BookingSummary } from '../components/booking-summary';
import { PaymentPreviewControls } from '../components/payment-preview-controls';
import { PREVIEW_BOOKING_REF, STATUS_LABELS } from '../demo-payment';
import { usePaymentPreview } from '../payment-preview-context';

const COPY = {
  pending: {
    title: 'Đang chờ thanh toán',
    description:
      'Phiên mẫu chưa có kết quả. Quay lại cổng giả lập để chọn thành công hoặc thất bại.',
    icon: Clock3,
  },
  succeeded: {
    title: 'Thanh toán mô phỏng thành công',
    description:
      'Luồng giao diện đã hoàn tất. Đây là dữ liệu mẫu, chưa xác nhận đặt chỗ hoặc phát hành vé QR.',
    icon: CircleCheck,
  },
  failed: {
    title: 'Thanh toán mô phỏng thất bại',
    description:
      'Lượt mô phỏng chưa thành công. Bạn có thể bắt đầu lượt mẫu mới để thử lại.',
    icon: CircleX,
  },
  expired: {
    title: 'Phiên thanh toán mẫu đã hết hạn',
    description:
      'Đồng hồ mẫu đã kết thúc. Bắt đầu lượt mô phỏng mới để tiếp tục trải nghiệm.',
    icon: Clock3,
  },
};

export default function PaymentResultPage() {
  const { snapshot, validBooking } = usePaymentPreview();
  const copy = validBooking && snapshot ? COPY[snapshot.status] : null;
  const Icon = copy?.icon ?? Clock3;
  return (
    <>
      <div className="payment-preview__columns">
        <section
          className="payment-preview__card payment-preview__result rounded-panel border border-border bg-card p-6 shadow-panel"
          data-status={validBooking ? snapshot?.status : undefined}
        >
          <div
            className={`payment-preview__result-icon ${snapshot?.status === 'succeeded' ? 'bg-success-soft text-success' : snapshot?.status === 'failed' ? 'bg-destructive-soft text-destructive' : snapshot?.status === 'expired' ? 'bg-status-draft-soft text-status-draft' : 'bg-accent text-accent-foreground'}`}
          >
            <Icon size={40} aria-hidden="true" />
          </div>
          {validBooking && snapshot && (
            <Badge
              tone={
                snapshot.status === 'succeeded'
                  ? 'active'
                  : snapshot.status === 'failed'
                    ? 'danger'
                    : snapshot.status === 'expired'
                      ? 'draft'
                      : 'highlight'
              }
            >
              {STATUS_LABELS[snapshot.status]}
            </Badge>
          )}
          <div role="status">
            <h2 className="font-display text-[30px] leading-tight md:text-[34px]">
              {copy?.title ??
                (validBooking
                  ? 'Chưa có kết quả thanh toán mẫu'
                  : 'Không tìm thấy đơn mẫu')}
            </h2>
            <p>
              {copy?.description ??
                'Mở trang thanh toán mẫu để bắt đầu phiên xem thử.'}
            </p>
          </div>
          <div className="payment-preview__actions">
            <Button asChild>
              <Link to={`/payments?bookingRef=${PREVIEW_BOOKING_REF}`}>
                {snapshot && validBooking
                  ? 'Quay lại cổng mô phỏng'
                  : 'Mở thanh toán mẫu'}
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link to="/">Về trang chủ</Link>
            </Button>
          </div>
          <p className="payment-preview__small">
            Đây là bản xem trước, chưa có vé thật để tải xuống.
          </p>
        </section>
        {validBooking && snapshot && <BookingSummary />}
      </div>
      <PaymentPreviewControls />
    </>
  );
}
