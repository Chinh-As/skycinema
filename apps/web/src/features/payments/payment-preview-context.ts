import { createContext, useContext } from 'react';
import type { PreviewSnapshot, PreviewStatus } from './demo-payment';

export const PaymentPreviewContext = createContext<{
  snapshot: PreviewSnapshot | null;
  now: number;
  validBooking: boolean;
  storageUnavailable: boolean;
  preview: (status: PreviewStatus) => void;
  complete: (outcome: 'succeeded' | 'failed') => PreviewSnapshot | null;
} | null>(null);

export function usePaymentPreview() {
  const value = useContext(PaymentPreviewContext);
  if (!value) throw new Error('PaymentPreviewLayout is required');
  return value;
}
