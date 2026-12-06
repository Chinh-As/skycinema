const TIME_ZONE = 'Asia/Ho_Chi_Minh';

type DateInput = Date | string | number;

const numberFormat = new Intl.NumberFormat('vi-VN');

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

const dayMonthFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  timeZone: TIME_ZONE,
});

const timeFormat = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
});

const dateKeyFormat = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: TIME_ZONE,
});

const weekdayFormat = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  timeZone: TIME_ZONE,
});

const WEEKDAY_LABELS: Record<string, string> = {
  Sun: 'CN',
  Mon: 'Thứ 2',
  Tue: 'Thứ 3',
  Wed: 'Thứ 4',
  Thu: 'Thứ 5',
  Fri: 'Thứ 6',
  Sat: 'Thứ 7',
};

function toDate(value: DateInput) {
  return value instanceof Date ? value : new Date(value);
}

export function formatPrice(amount: number) {
  return `${numberFormat.format(amount)}\u00a0đ`;
}

export function formatDate(value: DateInput) {
  return dateFormat.format(toDate(value));
}

export function formatDayMonth(value: DateInput) {
  const parts = dayMonthFormat.formatToParts(toDate(value));
  const day = parts.find((part) => part.type === 'day')?.value ?? '';
  const month = parts.find((part) => part.type === 'month')?.value ?? '';
  return `${day}/${month}`;
}

export function formatTime(value: DateInput) {
  return timeFormat.format(toDate(value));
}

export function formatWeekday(value: DateInput) {
  return WEEKDAY_LABELS[weekdayFormat.format(toDate(value))] ?? '';
}

export function toDateKey(value: DateInput) {
  return dateKeyFormat.format(toDate(value));
}

export function fromDateKey(dateKey: string) {
  return new Date(`${dateKey}T12:00:00+07:00`);
}

export function formatDateKeyLabel(dateKey: string) {
  const date = fromDateKey(dateKey);
  return `${formatWeekday(date)} ${formatDayMonth(date)}`;
}

export function formatDuration(minutes: number) {
  return `${minutes} phút`;
}
