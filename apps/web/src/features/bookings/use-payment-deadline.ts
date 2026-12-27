import { useEffect, useState } from 'react';
import { computeServerClockOffsetMs } from './seat-map-logic';

interface PaymentWindow {
  bookingId: string;
  status: string;
  serverNowIso?: string | null;
  holdExpiresAtIso?: string | null;
}

// Use the server's remaining duration. A pending response arriving after
// expiry must not re-enable a payment link while Core reconciles the order.
export function usePaymentDeadline(
  booking: PaymentWindow | undefined,
  receivedAt: number,
  refresh: () => Promise<unknown>,
) {
  const [expiredKey, setExpiredKey] = useState<string>();
  const offset = computeServerClockOffsetMs(
    booking?.serverNowIso ?? undefined,
    receivedAt,
  );
  const deadline = booking?.holdExpiresAtIso
    ? Date.parse(booking.holdExpiresAtIso) - offset
    : 0;
  const key =
    booking?.status === 'pending_payment' &&
    Number.isFinite(deadline) &&
    deadline > 0
      ? booking.bookingId + '/' + booking.holdExpiresAtIso
      : undefined;
  useEffect(() => {
    if (!key || expiredKey === key) return;
    const delay = deadline - Date.now();
    if (delay > 2_147_483_647) return;
    const timer = window.setTimeout(
      () => {
        setExpiredKey(key);
        void refresh();
      },
      Math.max(0, delay),
    );
    return () => window.clearTimeout(timer);
  }, [deadline, expiredKey, key, refresh]);
  const isOpen = () =>
    Boolean(key && key !== expiredKey && Date.now() < deadline);
  return { isOpen, offset, deadline };
}
