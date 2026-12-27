import type { ScheduleItem } from '@skycinema/contracts';

const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const DESCRIPTION_MAX = 200;
const WEEKDAYS: Record<string, string> = {
  Sun: 'CN',
  Mon: 'Thứ 2',
  Tue: 'Thứ 3',
  Wed: 'Thứ 4',
  Thu: 'Thứ 5',
  Fri: 'Thứ 6',
  Sat: 'Thứ 7',
};

const numberFormat = new Intl.NumberFormat('vi-VN');
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TIME_ZONE,
});
const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
});
const weekdayFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: TIME_ZONE,
});

export function formatDate(iso: string) {
  return dateFormat.format(new Date(iso));
}

export function formatTime(iso: string) {
  return timeFormat.format(new Date(iso));
}

export function formatPrice(amount: number) {
  return `${numberFormat.format(amount)}\u00a0đ`;
}

function formatWeekday(iso: string) {
  return WEEKDAYS[weekdayFormat.format(new Date(iso))] ?? '';
}

export function formatDay(iso: string) {
  return `${formatWeekday(iso).replace('CN', 'Chủ nhật')}, ${formatDate(iso)}`;
}

export function summarize(text: string) {
  const line = text.replace(/\s+/g, ' ').trim();
  if (line.length <= DESCRIPTION_MAX) return line;
  const cut = line.slice(0, DESCRIPTION_MAX);
  return `${cut.slice(0, cut.lastIndexOf(' ') + 1 || DESCRIPTION_MAX).trimEnd()}…`;
}

export interface CinemaSchedule {
  id: string;
  name: string;
  showtimes: ScheduleItem[];
}

export interface DaySchedule {
  label: string;
  weekday: string;
  dayMonth: string;
  cinemas: CinemaSchedule[];
}

export function groupSchedule(showtimes: ScheduleItem[]): DaySchedule[] {
  const today = formatDay(new Date().toISOString());
  const days = new Map<string, DaySchedule>();
  for (const showtime of showtimes) {
    const iso = showtime.startsAtIso;
    const label = formatDay(iso);
    const day = days.get(label) ?? {
      label,
      weekday: label === today ? 'Hôm nay' : formatWeekday(iso),
      dayMonth: formatDate(iso).slice(0, 5),
      cinemas: [],
    };
    days.set(label, day);
    const cinema = day.cinemas.find((item) => item.id === showtime.cinemaId);
    if (cinema) {
      cinema.showtimes.push(showtime);
    } else {
      day.cinemas.push({
        id: showtime.cinemaId,
        name: showtime.cinemaName,
        showtimes: [showtime],
      });
    }
  }
  for (const day of days.values()) {
    day.cinemas.sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }
  return [...days.values()];
}
