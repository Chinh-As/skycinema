import { Check, Sun, Sunrise, Sunset } from 'lucide-react';
import { useId, type MouseEvent } from 'react';
import { cn } from '../../lib/utils';
import {
  SKY_MODES,
  SKY_MODE_LABELS,
  useSkyMode,
  type SkyMode,
} from '../../theme/sky-mode-context';

export const SKY_MODE_ICONS = { dawn: Sunrise, day: Sun, dusk: Sunset };

type SkyModeOptionsProps = {
  orientation?: 'vertical' | 'horizontal';
  legend?: string;
  legendHidden?: boolean;
  legendClassName?: string;
  onSelected?: (via: 'pointer' | 'keyboard') => void;
  className?: string;
};

export function SkyModeOptions({
  orientation = 'vertical',
  legend = 'Chế độ bầu trời',
  legendHidden = true,
  legendClassName,
  onSelected,
  className,
}: SkyModeOptionsProps) {
  const { mode, setMode } = useSkyMode();
  const name = useId();

  function select(next: SkyMode, event?: MouseEvent<HTMLLabelElement>) {
    const target = event?.currentTarget.getBoundingClientRect();
    setMode(
      next,
      target
        ? {
            x: target.left + target.width / 2,
            y: target.top + target.height / 2,
          }
        : undefined,
    );
    onSelected?.(event ? 'pointer' : 'keyboard');
  }

  return (
    <fieldset className={className}>
      <legend
        className={cn(
          'mb-2 text-sm font-semibold text-foreground',
          legendHidden && 'sr-only',
          legendClassName,
        )}
      >
        {legend}
      </legend>
      <div
        className={cn(
          'grid gap-1',
          orientation === 'horizontal' && 'grid-cols-3',
        )}
      >
        {SKY_MODES.map((option) => {
          const Icon = SKY_MODE_ICONS[option];
          const checked = option === mode;
          return (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
            <label
              key={option}
              onClick={(event) => {
                if (!checked) {
                  event.preventDefault();
                  select(option, event);
                }
              }}
              className={cn(
                'relative flex min-h-11 cursor-pointer items-center gap-3 rounded-control px-3 text-sm transition-colors duration-150 hover:bg-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring',
                orientation === 'horizontal' &&
                  'flex-col justify-center gap-1 py-2 text-center text-xs',
                checked && 'bg-accent font-semibold text-foreground',
              )}
            >
              <input
                type="radio"
                name={name}
                value={option}
                checked={checked}
                onChange={() => select(option)}
                className="sr-only"
              />
              <Icon
                aria-hidden="true"
                className="size-5 shrink-0 text-accent-foreground"
              />
              <span className={cn(orientation === 'vertical' && 'flex-1')}>
                {SKY_MODE_LABELS[option]}
              </span>
              {checked && orientation === 'vertical' && (
                <Check
                  aria-hidden="true"
                  className="size-4 text-accent-foreground"
                />
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
