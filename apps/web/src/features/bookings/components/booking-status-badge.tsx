import { Check, Clock, Lock, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { bookingStatusMeta, type BookingStatus } from '../bookings-logic';

interface BookingStatusBadgeProps {
  status: BookingStatus;
  extraText?: string;
}

const TONE_MAP = {
  confirmed: 'active',
  holding: 'draft',
  pending_payment: 'draft',
  expired: 'locked',
  cancelled: 'danger',
} as const;

export function BookingStatusBadge({
  status,
  extraText,
}: BookingStatusBadgeProps) {
  const meta = bookingStatusMeta(status);
  const tone = TONE_MAP[status];

  return (
    <Badge tone={tone} className="tabular-nums">
      {status === 'confirmed' && (
        <Check className="size-3.5 shrink-0" aria-hidden="true" />
      )}
      {status === 'holding' && (
        <Lock className="size-3.5 shrink-0" aria-hidden="true" />
      )}
      {status === 'pending_payment' && (
        <Clock className="size-3.5 shrink-0" aria-hidden="true" />
      )}
      {(status === 'expired' || status === 'cancelled') && (
        <XCircle className="size-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{extraText ? `${meta.label} · ${extraText}` : meta.label}</span>
    </Badge>
  );
}
