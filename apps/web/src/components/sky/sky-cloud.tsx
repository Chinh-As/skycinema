import { cn } from '../../lib/utils';

const CLOUDS = {
  1: 'bg-(image:--cloud-01)',
  2: 'bg-(image:--cloud-02)',
  3: 'bg-(image:--cloud-03)',
};

export function SkyCloud({
  cloud,
  className,
}: {
  cloud: keyof typeof CLOUDS;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'pointer-events-none absolute block aspect-[1024/379] bg-size-[100%_100%] bg-no-repeat',
        CLOUDS[cloud],
        className,
      )}
    />
  );
}
