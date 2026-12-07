import { Check, Clock, Lock, XCircle } from 'lucide-react';
import { bookingStatusMeta, type BookingStatus } from '../bookings-logic';

interface BookingStatusBadgeProps {
  status: BookingStatus;
  extraText?: string;
}

export function BookingStatusBadge({
  status,
  extraText,
}: BookingStatusBadgeProps) {
  const meta = bookingStatusMeta(status);

  const toneClasses =
    meta.tone === 'success'
      ? 'border-emerald-700/30 bg-emerald-50 text-emerald-800'
      : meta.tone === 'warning'
        ? 'border-amber-700/35 bg-amber-50 text-amber-900'
        : meta.tone === 'danger'
          ? 'border-red-700/30 bg-red-50 text-red-800'
          : 'border-slate-300 bg-slate-100 text-slate-700';

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-0.5 text-sm font-semibold tabular-nums ${toneClasses}`}
    >
      {status === 'confirmed' && (
        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      {status === 'holding' && (
        <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      {status === 'pending_payment' && (
        <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      {(status === 'expired' || status === 'cancelled') && (
        <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{extraText ? `${meta.label} · ${extraText}` : meta.label}</span>
    </span>
  );
}
