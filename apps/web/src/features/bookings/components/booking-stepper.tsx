import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

const STEPS = [
  'Chọn ghế',
  'Combo & Thông tin',
  'Thanh toán',
  'Nhận vé',
] as const;

interface BookingStepperProps {
  activeStep: 1 | 2 | 3 | 4;
}

export function BookingStepper({ activeStep }: BookingStepperProps) {
  return (
    <nav
      aria-label="Tiến trình đặt vé"
      className="rounded-panel border border-border bg-card/85 px-4 py-3.5 shadow-panel backdrop-blur-xs sm:px-6"
    >
      <ol className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-2.5 p-0 text-sm sm:flex sm:items-center sm:justify-between sm:gap-2">
        {STEPS.map((label, index) => {
          const stepNumber = index + 1;
          const isCompleted = stepNumber < activeStep;
          const isActive = stepNumber === activeStep;

          return (
            <li
              key={label}
              className="flex min-w-0 items-center gap-2 sm:flex-1 sm:last:flex-none"
            >
              <div className="flex min-w-0 items-center gap-2">
                <span
                  aria-current={isActive ? 'step' : undefined}
                  className={cn(
                    'inline-flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums motion-safe:transition-colors duration-150',
                    isCompleted && 'bg-accent text-accent-foreground',
                    isActive && 'bg-primary text-primary-foreground',
                    !isCompleted &&
                      !isActive &&
                      'border border-border bg-muted text-muted-foreground',
                  )}
                >
                  {isCompleted ? (
                    <Check className="size-4" aria-hidden="true" />
                  ) : (
                    stepNumber
                  )}
                </span>
                <span
                  className={cn(
                    'truncate',
                    isCompleted && 'font-semibold text-accent-foreground',
                    isActive && 'font-semibold text-foreground',
                    !isCompleted && !isActive && 'text-muted-foreground',
                  )}
                >
                  {label}
                </span>
              </div>

              {index < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'hidden h-0.5 flex-1 rounded-full sm:block',
                    isCompleted ? 'bg-highlight' : 'bg-border',
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
