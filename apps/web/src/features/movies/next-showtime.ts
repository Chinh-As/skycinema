import {
  formatDayMonth,
  formatTime,
  formatWeekday,
  toDateKey,
} from '../../lib/format';
import type { MovieListItem } from './types';

export function canBook({
  nextShowtime,
  releaseState,
}: Pick<MovieListItem, 'nextShowtime' | 'releaseState'>) {
  return nextShowtime === undefined
    ? releaseState === 'now-showing'
    : nextShowtime !== null;
}

export function showtimeLabel(startsAt: string, now = new Date()) {
  const day =
    toDateKey(startsAt) === toDateKey(now)
      ? 'hôm nay'
      : `${formatWeekday(startsAt)} ${formatDayMonth(startsAt)}`;
  return `${formatTime(startsAt)}, ${day}`;
}
