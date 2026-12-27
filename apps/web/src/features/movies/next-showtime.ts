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

export function showtimeDay(startsAt: string, now = new Date()) {
  return toDateKey(startsAt) === toDateKey(now)
    ? 'Hôm nay'
    : `${formatWeekday(startsAt)} ${formatDayMonth(startsAt)}`;
}

export function showtimeLabel(startsAt: string, now = new Date()) {
  const day = showtimeDay(startsAt, now);
  return `${formatTime(startsAt)}, ${day === 'Hôm nay' ? 'hôm nay' : day}`;
}
