import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import {
  completePreview,
  createPreview,
  normalizePreview,
  parsePreview,
  PREVIEW_BOOKING_REF,
  PREVIEW_STORAGE_KEY,
  IS_PREVIEW_ENABLED,
  readPreview,
  type PreviewSnapshot,
  type PreviewStatus,
} from './demo-payment';
import { PaymentPreviewContext } from './payment-preview-context';
import { SkyBand } from '../../components/sky/sky-band';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { EmptyState } from '../../components/ui/empty-state';
import './payments.css';

import LivePayment from './live-payment';
export default function PaymentPreviewLayout({
  previewEnabled = IS_PREVIEW_ENABLED,
}: { previewEnabled?: boolean } = {}) {
  const [params] = useSearchParams();
  const ref = params.get('bookingRef') ?? params.get('bookingId');
  if (
    ref &&
    (/^SKC-/i.test(ref) ||
      /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(ref))
  )
    return <LivePayment key={ref} reference={ref} />;
  if (!previewEnabled) return <MissingBookingPaymentState />;
  return <PreviewLayout />;
}

function MissingBookingPaymentState() {
  return (
    <>
      <title>Thanh toán · SkyCinema</title>
      <SkyBand title="Thanh toán" />
      <div className="page-container py-12 md:py-16">
        <div
          role="alert"
          className="mx-auto max-w-xl rounded-panel border border-border bg-card shadow-panel"
        >
          <EmptyState
            variant="not-found"
            title="Không tìm thấy phiên thanh toán"
            description="Vui lòng mở trang thanh toán từ đơn đặt chỗ của bạn hoặc tra cứu vé bằng mã đặt chỗ."
            action={
              <>
                <Button asChild>
                  <Link to="/lookup">Tra cứu vé</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link to="/">Về trang chủ</Link>
                </Button>
              </>
            }
          />
        </div>
      </div>
    </>
  );
}
function PreviewLayout() {
  const [params] = useSearchParams();
  const { pathname, state } = useLocation();
  const ref = params.get('bookingRef');
  const validBooking = ref === null || ref === PREVIEW_BOOKING_REF;
  const [storageUnavailable, setStorageUnavailable] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [stored, setStored] = useState<PreviewSnapshot | null>(() => {
    if (!validBooking) return null;
    const fromNavigation = parsePreview(
      (state as { paymentPreview?: unknown } | null)?.paymentPreview,
    );
    if (fromNavigation) return fromNavigation;
    try {
      const saved = readPreview(window.sessionStorage);
      if (saved) return saved;
    } catch {
      /* Browsers may disallow session storage. Keep the in-memory preview usable. */
    }
    return pathname.endsWith('/result') ? null : createPreview();
  });
  const snapshot = stored ? normalizePreview(stored, now) : null;
  const status = snapshot?.status;

  useEffect(() => {
    if (validBooking && !stored && pathname === '/payments') {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStored(createPreview());
      setNow(Date.now());
    }
  }, [validBooking, stored, pathname]);

  useEffect(() => {
    if (status !== 'pending' || !validBooking) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [status, validBooking]);

  useEffect(() => {
    if (!stored || !validBooking) return;
    try {
      window.sessionStorage.setItem(
        PREVIEW_STORAGE_KEY,
        JSON.stringify(normalizePreview(stored, Date.now())),
      );
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStorageUnavailable(true);
    }
  }, [stored, status, validBooking]);

  function preview(next: PreviewStatus) {
    if (!validBooking) return;
    const at = Date.now();
    setNow(at);
    const fresh = createPreview(at, next);
    setStored(next === 'expired' ? { ...fresh, expiresAt: at } : fresh);
  }

  function complete(outcome: 'succeeded' | 'failed'): PreviewSnapshot | null {
    const at = Date.now();
    const next =
      stored && validBooking ? completePreview(stored, outcome, at) : null;
    setNow(at);
    setStored(next);
    if (next) {
      try {
        window.sessionStorage.setItem(
          PREVIEW_STORAGE_KEY,
          JSON.stringify(next),
        );
      } catch {
        setStorageUnavailable(true);
      }
    }
    return next;
  }

  return (
    <PaymentPreviewContext
      value={{
        snapshot,
        now,
        validBooking,
        storageUnavailable,
        preview,
        complete,
      }}
    >
      <div className="payment-preview">
        <title>{`${pathname.endsWith('/result') ? 'Kết quả thanh toán' : 'Thanh toán'} · SkyCinema`}</title>
        <SkyBand
          title={
            pathname.endsWith('/result') ? 'Kết quả thanh toán' : 'Thanh toán'
          }
        />
        <div className="page-container pb-12 pt-3 md:pb-16">
          <nav
            aria-label="Điều hướng thanh toán"
            className="payment-preview__breadcrumb"
          >
            <Link to="/">Trang chủ</Link>
            <span aria-hidden="true">/</span>
            <span>Thanh toán</span>
          </nav>
          <ol className="payment-preview__steps" aria-label="Các bước đặt vé">
            {['Chọn suất và ghế', 'Thông tin', 'Thanh toán', 'Kết quả'].map(
              (label, index) => (
                <li
                  key={label}
                  aria-current={
                    index === (pathname.endsWith('/result') ? 3 : 2)
                      ? 'step'
                      : undefined
                  }
                >
                  <span aria-hidden="true">{index + 1}</span>
                  <span>{label}</span>
                </li>
              ),
            )}
          </ol>
          <div className="payment-preview__notice">
            <Badge tone="highlight">Bản xem trước · Dữ liệu mẫu</Badge>
            <p>
              Chỉ dùng để xem thử. Không thu tiền, đặt ghế hoặc phát hành vé.
            </p>
          </div>
          {storageUnavailable && (
            <p role="status" className="mb-6 text-sm text-muted-foreground">
              Trình duyệt không lưu được phiên mẫu. Bạn vẫn có thể chuyển trang,
              nhưng kết quả có thể mất khi tải lại.
            </p>
          )}
          <Outlet />
        </div>
      </div>
    </PaymentPreviewContext>
  );
}
