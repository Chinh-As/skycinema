import { Button } from '../../../components/ui/button';
import { STATUS_LABELS, type PreviewStatus } from '../demo-payment';
import { usePaymentPreview } from '../payment-preview-context';

export function PaymentPreviewControls() {
  const { snapshot, preview, validBooking } = usePaymentPreview();
  if (!validBooking) return null;
  return (
    <section
      className="payment-preview__controls rounded-panel border border-border bg-card p-5"
      aria-labelledby="payment-preview-controls-title"
    >
      <h2 id="payment-preview-controls-title">Xem các trạng thái mẫu</h2>
      <p>Các nút dưới đây chỉ thay đổi bản xem trước trên trình duyệt.</p>
      <div className="payment-preview__actions">
        {(Object.keys(STATUS_LABELS) as PreviewStatus[]).map((status) => (
          <Button
            key={status}
            type="button"
            variant="outline"
            aria-pressed={snapshot?.status === status}
            onClick={() => preview(status)}
          >
            {STATUS_LABELS[status]}
          </Button>
        ))}
      </div>
    </section>
  );
}
