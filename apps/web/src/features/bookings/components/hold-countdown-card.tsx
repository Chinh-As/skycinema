import { cn } from '@/lib/utils';
import {
  HOLD_DURATION_SECONDS,
  URGENT_HOLD_THRESHOLD_SECONDS,
  formatCountdown,
} from '../seat-map-logic';

interface HoldCountdownCardProps {
  remainingSeconds: number;
  totalSeconds?: number;
  isExpired?: boolean;
  subtitle?: string;
  className?: string;
}

const CIRCLE_RADIUS = 19;
const CIRCLE_CIRCUMFERENCE = 2 * Math.PI * CIRCLE_RADIUS;

export function HoldCountdownCard({
  remainingSeconds,
  totalSeconds = HOLD_DURATION_SECONDS,
  isExpired = false,
  subtitle = 'Hạn tối đa 5 phút, ngừng bán trước suất 15 phút.',
  className,
}: HoldCountdownCardProps) {
  const safeTotal = Math.max(1, totalSeconds);
  const safeRemaining = isExpired ? 0 : Math.max(0, remainingSeconds);
  const progress = Math.min(1, safeRemaining / safeTotal);
  const dashOffset = CIRCLE_CIRCUMFERENCE * (1 - progress);
  // Both hands represent the displayed duration, never time since mount.
  // The same remaining time therefore has the same face on every step.
  const secondHandAngle = (safeRemaining % 60) * 6;
  const minuteHandAngle = (safeRemaining / 60) * 30;
  const isUrgent =
    !isExpired &&
    safeRemaining > 0 &&
    safeRemaining < URGENT_HOLD_THRESHOLD_SECONDS;

  const statusLabel = isExpired
    ? 'Đã hết thời gian giữ ghế'
    : isUrgent
      ? 'Sắp hết thời gian giữ ghế'
      : 'Thời gian giữ ghế còn lại';

  const ringStroke = isExpired
    ? 'var(--destructive)'
    : isUrgent
      ? 'var(--status-draft)'
      : 'var(--primary)';

  return (
    <div
      className={cn(
        'flex items-center gap-3.5 px-5 py-4',
        isExpired
          ? 'bg-destructive-soft text-destructive'
          : isUrgent
            ? 'bg-status-draft-soft text-status-draft'
            : 'bg-accent text-accent-foreground',
        isUrgent && 'hold-clock-urgent',
        isExpired && 'hold-clock-paused',
        className,
      )}
    >
      <svg
        width="44"
        height="44"
        viewBox="0 0 44 44"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle
          cx="22"
          cy="22"
          r={CIRCLE_RADIUS}
          fill="var(--card)"
          stroke="var(--border)"
          strokeWidth="3"
        />
        <circle
          cx="22"
          cy="22"
          r={CIRCLE_RADIUS}
          fill="none"
          stroke={ringStroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={CIRCLE_CIRCUMFERENCE}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 22 22)"
          className="motion-safe:transition-[stroke-dashoffset,stroke] duration-500 ease-linear"
        />
        <line
          x1="22"
          y1="6.5"
          x2="22"
          y2="9.5"
          stroke="var(--muted-foreground)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <line
          x1="37.5"
          y1="22"
          x2="34.5"
          y2="22"
          stroke="var(--muted-foreground)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <line
          x1="22"
          y1="37.5"
          x2="22"
          y2="34.5"
          stroke="var(--muted-foreground)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <line
          x1="6.5"
          y1="22"
          x2="9.5"
          y2="22"
          stroke="var(--muted-foreground)"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <line
          x1="22"
          y1="22"
          x2="22"
          y2="13.5"
          stroke={ringStroke}
          strokeWidth="2"
          strokeLinecap="round"
          className="hold-clock-minute-hand"
          transform={`rotate(${minuteHandAngle} 22 22)`}
        />
        <line
          x1="22"
          y1="22"
          x2="22"
          y2="10.5"
          stroke={ringStroke}
          strokeWidth="1.25"
          strokeLinecap="round"
          className="hold-clock-second-hand"
          transform={`rotate(${secondHandAngle} 22 22)`}
        />
        <circle cx="22" cy="22" r="2" fill={ringStroke} />
      </svg>

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <span className="text-sm font-semibold">{statusLabel}</span>
          <span className="text-xl leading-none font-semibold tabular-nums">
            {formatCountdown(safeRemaining)}
          </span>
        </div>
        {subtitle && (
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        )}
        {isUrgent && (
          <span role="status" className="sr-only">
            Cảnh báo: thời gian giữ ghế còn dưới 1 phút.
          </span>
        )}
        {isExpired && (
          <span role="status" className="sr-only">
            Phiên giữ ghế đã hết hạn.
          </span>
        )}
      </div>
    </div>
  );
}
