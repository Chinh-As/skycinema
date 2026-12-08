import { Sparkles } from 'lucide-react';
import { useId } from 'react';
import { useReducedMotion } from '../../hooks/use-reduced-motion';
import { cn } from '../../lib/utils';
import {
  setMotionPaused,
  useMotionPaused,
} from '../../theme/motion-preference';

export function MotionToggle({ className }: { className?: string }) {
  const paused = useMotionPaused();
  const reduced = useReducedMotion();
  const labelId = useId();
  const on = !paused && !reduced;

  return (
    <div className={cn('flex min-h-11 items-center gap-3 px-3', className)}>
      <Sparkles
        aria-hidden="true"
        className="size-5 shrink-0 text-accent-foreground"
      />
      <span id={labelId} className="flex-1 text-sm leading-tight">
        Hiệu ứng chuyển động
        {reduced && (
          <span className="block text-xs text-muted-foreground">
            Đang tắt theo cài đặt thiết bị
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={labelId}
        disabled={reduced}
        onClick={() => setMotionPaused(!paused)}
        className="inline-flex min-h-11 items-center gap-2 rounded-control text-xs font-semibold text-foreground disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span aria-hidden="true" className="w-6 text-right">
          {on ? 'Bật' : 'Tắt'}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'relative h-6 w-10 rounded-full transition-colors duration-150',
            on ? 'bg-primary' : 'bg-field',
          )}
        >
          <span
            className={cn(
              'absolute top-1 left-1 size-4 rounded-full bg-white shadow transition-transform duration-150',
              on && 'translate-x-4',
            )}
          />
        </span>
      </button>
    </div>
  );
}
