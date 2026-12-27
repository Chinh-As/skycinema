import { Tabs } from '../../../components/ui/tabs';
import { cn } from '../../../lib/utils';
import { RELEASE_TABS } from '../movie-filters';
import type { ReleaseState } from '../types';

type ReleaseTabsProps = {
  value: ReleaseState;
  onValueChange: (value: ReleaseState) => void;
  counts: Record<ReleaseState, number | undefined>;
  idBase: string;
};

export function ReleaseTabs({
  value,
  onValueChange,
  counts,
  idBase,
}: ReleaseTabsProps) {
  const items = RELEASE_TABS.map((tab) => ({
    value: tab.value,
    label: (
      <>
        {tab.label}{' '}
        <span className="ml-0.5 inline-block min-w-[2ch] text-left font-sans text-[0.75em] font-semibold text-muted-foreground tabular-nums">
          {counts[tab.value]}
          {counts[tab.value] !== undefined && (
            <span className="sr-only"> phim</span>
          )}
        </span>
      </>
    ),
  }));

  return (
    <div className="relative w-fit">
      <Tabs
        items={items}
        value={value}
        onValueChange={onValueChange}
        label="Trạng thái phim"
        idBase={idBase}
        className="grid grid-cols-2 gap-0 [&>button]:px-3 [&>button]:font-display [&>button]:text-[19px] [&>button]:whitespace-nowrap sm:[&>button]:px-4 sm:[&>button]:text-[23px] [&>button]:after:hidden"
      />
      <span
        aria-hidden="true"
        className={cn(
          'absolute bottom-0 left-0 h-[3px] w-1/2 rounded-full bg-highlight motion-safe:transition-transform motion-safe:duration-250 motion-safe:ease-out',
          value === 'coming-soon' && 'translate-x-full',
        )}
      />
    </div>
  );
}
