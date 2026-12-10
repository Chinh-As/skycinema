import { MapPin } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { Cinema, Showtime } from '../types';
import { ShowtimeList } from './showtime-button';

export type CinemaShowtimes<T extends Showtime = Showtime> = {
  cinema: Cinema;
  showtimes: T[];
};

export function groupByCinema<T extends Showtime>(
  showtimes: T[],
  cinemas: Cinema[],
): CinemaShowtimes<T>[] {
  return cinemas
    .map((cinema) => ({
      cinema,
      showtimes: showtimes.filter(
        (showtime) => showtime.cinemaId === cinema.id,
      ),
    }))
    .filter((group) => group.showtimes.length > 0);
}

type ShowtimeGroupProps = {
  group: CinemaShowtimes;
  headingLevel?: 2 | 3 | 4;
  className?: string;
};

export function ShowtimeGroup({
  group,
  headingLevel = 3,
  className,
}: ShowtimeGroupProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section className={cn('grid gap-4', className)}>
      <Heading className="flex items-center gap-2 text-lg font-semibold text-foreground">
        <MapPin aria-hidden="true" className="size-5 shrink-0" />
        {group.cinema.name}
      </Heading>
      <ShowtimeList showtimes={group.showtimes} />
    </section>
  );
}

export function ShowtimeGroups({
  groups,
  headingLevel = 3,
  className,
}: {
  groups: CinemaShowtimes[];
  headingLevel?: 2 | 3 | 4;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid divide-y divide-border md:grid-cols-2 md:gap-x-8 md:divide-y-0',
        className,
      )}
    >
      {groups.map((group) => (
        <ShowtimeGroup
          key={group.cinema.id}
          group={group}
          headingLevel={headingLevel}
          className="py-6 first:pt-0 md:py-0 md:pb-8"
        />
      ))}
    </div>
  );
}
