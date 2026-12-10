import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock3, ShieldCheck } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { Dialog } from '../../../components/ui/dialog';
import { Badge } from '../../../components/ui/badge';
import { EmptyState } from '../../../components/ui/empty-state';
import { formatPrice } from '../../../lib/format';
import { BookingSummary } from '../components/booking-summary';
import { PaymentPreviewControls } from '../components/payment-preview-controls';
import {
  formatCountdown,
  PREVIEW_BOOKING,
  PREVIEW_BOOKING_REF,
  STATUS_LABELS,
} from '../demo-payment';
import { usePaymentPreview } from '../payment-preview-context';

export default function PaymentPage() {
  const { snapshot, now, validBooking, preview, complete } =
    usePaymentPreview();
  const [confirmation, setConfirmation] = useState<
    'succeeded' | 'failed' | null
  >(null);
  const navigate = useNavigate();
  const resultUrl = `/payments/result?bookingRef=${PREVIEW_BOOKING_REF}`;
  if (!validBooking)
    return (
      <div
        role="alert"
        className="rounded-panel border border-border bg-card shadow-panel"
      >
        <EmptyState
          variant="not-found"
          title="Không tìm thấy đơn mẫu"
          description="Bản xem trước chỉ hỗ trợ mã SKY-DEMO-0001. Hãy mở phiên mẫu để thử luồng thanh toán."
          action={
            <Button asChild>
              <Link to={`/payments?bookingRef=${PREVIEW_BOOKING_REF}`}>
                Mở thanh toán mẫu
              </Link>
            </Button>
          }
        />
      </div>
    );
  const pending = snapshot?.status === 'pending';
  function confirm() {
    if (!confirmation) return;
    const next = complete(confirmation);
    setConfirmation(null);
    navigate(resultUrl, { state: { paymentPreview: next } });
  }
  return (
    <>
      <p className="mb-6 max-w-2xl text-base leading-7 text-muted-foreground">
        Kiểm tra thông tin đặt vé và chọn kết quả để trải nghiệm luồng thanh
        toán mô phỏng.
      </p>
      <div className="payment-preview__columns">
        <section
          className="payment-preview__card rounded-panel border border-border bg-card p-6 shadow-panel"
          aria-labelledby="payment-method-title"
        >
          <h2
            id="payment-method-title"
            className="font-display text-[26px] leading-tight md:text-[30px]"
          >
            Cổng thanh toán giả lập
          </h2>
          <p>
            Thử kết quả thành công hoặc thất bại. Bạn không cần nhập thông tin
            thẻ hay tài khoản ngân hàng.
          </p>
          <div className="payment-preview__method">
            <ShieldCheck aria-hidden="true" />
            <div>
              <strong>Thanh toán mô phỏng SkyCinema</strong>
              <p>Không có giao dịch ngân hàng</p>
            </div>
            <Badge tone="active">Đã chọn</Badge>
          </div>
          {pending ? (
            <div className="payment-preview__timer">
              <Clock3 aria-hidden="true" />
              <span>Thời gian còn lại của phiên mẫu</span>
              <strong aria-label="Thời gian còn lại">
                {formatCountdown(snapshot.expiresAt, now)}
              </strong>
            </div>
          ) : (
            <p role="status" className="payment-preview__state-note">
              Trạng thái mẫu:{' '}
              {snapshot ? STATUS_LABELS[snapshot.status] : 'Chưa bắt đầu'}.{' '}
              {snapshot?.status === 'expired'
                ? 'Phiên mẫu đã hết hạn; bắt đầu lượt mô phỏng mới để thử lại.'
                : 'Bạn có thể xem kết quả hoặc bắt đầu lượt mô phỏng mới.'}
            </p>
          )}
          <div className="payment-preview__pay-total">
            <span>Tổng tiền mẫu</span>
            <strong>{formatPrice(PREVIEW_BOOKING.totalVnd)}</strong>
          </div>
          <div className="payment-preview__actions payment-preview__actions--stack">
            <Button
              type="button"
              disabled={!pending}
              onClick={() => setConfirmation('succeeded')}
            >
              Mô phỏng thanh toán thành công
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!pending}
              onClick={() => setConfirmation('failed')}
            >
              Mô phỏng thanh toán thất bại
            </Button>
            {!pending && (
              <Button type="button" onClick={() => preview('pending')}>
                Bắt đầu lượt mô phỏng mới
              </Button>
            )}
            <Button asChild variant="outline">
              <Link to={resultUrl}>Xem kết quả mẫu</Link>
            </Button>
          </div>
          <p className="payment-preview__small">
            Đồng hồ chỉ phục vụ phiên mẫu. Bạn không cần nhập thông tin ngân
            hàng.
          </p>
        </section>
        <BookingSummary />
      </div>
      <PaymentPreviewControls />
      <Dialog
        open={confirmation !== null}
        onClose={() => setConfirmation(null)}
        title="Xác nhận mô phỏng thanh toán"
      >
        <p className="payment-preview__dialog-copy">
          Bạn muốn ghi nhận kết quả mẫu{' '}
          {confirmation === 'succeeded' ? 'thành công' : 'thất bại'}? Thao tác
          này không thu tiền và không tạo vé thật.
        </p>
        <Button type="button" onClick={confirm}>
          Xác nhận kết quả mẫu
        </Button>
      </Dialog>
    </>
  );
}
