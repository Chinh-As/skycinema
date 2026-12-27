import { MapPin } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { CinemaShowtimes } from '../showtime-groups';
import { ShowtimeList } from './showtime-button';

export function CinemaName({
  name,
  headingLevel = 3,
  className,
}: {
  name: string;
  headingLevel?: 2 | 3;
  className?: string;
}) {
  const Heading = `h${headingLevel}` as const;
  return (
    <Heading
      className={cn(
        'flex items-start gap-2 text-base font-semibold text-foreground',
        className,
      )}
    >
      <MapPin
        aria-hidden="true"
        className="mt-0.5 size-5 shrink-0 text-accent-foreground"
      />
      {name}
    </Heading>
  );
}

export function CinemaRow({
  group,
  className,
}: {
  group: CinemaShowtimes;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'grid gap-3 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-6',
        className,
      )}
    >
      <CinemaName name={group.cinema.name} className="lg:pt-3" />
      <ShowtimeList showtimes={group.showtimes} />
    </section>
  );
}
