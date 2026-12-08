import { MotionToggle } from '../../components/sky/motion-toggle';
import { Popover } from '../../components/ui/popover';
import {
  SKY_MODE_ICONS,
  SkyModeOptions,
} from '../../components/sky/sky-mode-options';
import { SKY_MODE_LABELS, useSkyMode } from '../../theme/sky-mode-context';

export function SkyModeMenu() {
  const { mode } = useSkyMode();
  const Icon = SKY_MODE_ICONS[mode];

  return (
    <Popover
      panelClassName="w-72"
      renderTrigger={(trigger) => (
        <button
          {...trigger}
          type="button"
          aria-label={`Chế độ bầu trời: ${SKY_MODE_LABELS[mode]}`}
          className="inline-flex size-11 items-center justify-center rounded-control transition-colors duration-150 hover:bg-current/10"
        >
          <Icon aria-hidden="true" className="size-5" />
        </button>
      )}
    >
      {(close) => (
        <>
          <SkyModeOptions
            onSelected={(via) => {
              if (via === 'pointer') close();
            }}
          />
          <div className="my-1 border-t border-border" />
          <MotionToggle />
        </>
      )}
    </Popover>
  );
}
