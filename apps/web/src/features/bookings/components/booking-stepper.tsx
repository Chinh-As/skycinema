import { Check } from 'lucide-react';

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
    <nav aria-label="Tiến trình đặt vé" className="border-b border-border pb-4">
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
                  className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
                    isCompleted
                      ? 'bg-emerald-700 text-white'
                      : isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'border border-border bg-card text-muted-foreground'
                  }`}
                >
                  {isCompleted ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    stepNumber
                  )}
                </span>
                <span
                  className={`truncate ${
                    isCompleted
                      ? 'font-semibold text-emerald-800'
                      : isActive
                        ? 'font-semibold text-primary'
                        : 'text-muted-foreground'
                  }`}
                >
                  {label}
                </span>
              </div>

              {index < STEPS.length - 1 && (
                <span
                  aria-hidden="true"
                  className={`hidden h-0.5 flex-1 rounded-full sm:block ${
                    isCompleted ? 'bg-emerald-700' : 'bg-slate-200'
                  }`}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
