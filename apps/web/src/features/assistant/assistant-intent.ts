import { formatWeekday, fromDateKey, toDateKey } from '../../lib/format';
import { normalizeSearchText } from '../../lib/text';
import type { AssistantIntent, AssistantKind } from '@skycinema/contracts';
import type { TimeSlot } from '../movies/movie-filters';
import type { Cinema, ShowtimeFormat } from '../movies/types';

export type QuestionContext = {
  today: string;
  movies: { id: string; title: string }[];
  cinemas: Cinema[];
};

const DAY_MS = 86_400_000;
const SCHEDULE_KINDS = new Set<AssistantKind>([
  'now-showing',
  'schedule',
  'price',
]);

const PERSONAL =
  /\b(ve cua toi|ve da mua|lich su (dat|mua|giao dich)|tai khoan|mat khau|email|so dien thoai|thong tin ca nhan|don hang)\b/;
const ACTION =
  /\b(dat ve|dat giup|dat cho|dat ghe|giu cho|giu ghe|chon ghe|huy ve|huy dat|huy don|thanh toan|tra tien|hoan tien|doi ve|doi suat|chuyen khoan)\b/;
const GREETING =
  /^(xin chao|chao|hello|hi|alo|hey)( (may|ban|ad|admin|shop))?$/;
const PRICE = /\b(gia ve|gia bao nhieu|bao nhieu tien|tien ve|gia)\b(?! dinh)/;
const COMING_SOON =
  /\b(sap chieu|sap ra|sap co|sap khoi chieu|sap toi|phim moi)\b/;
const SCHEDULE =
  /\b(lich chieu|suat|gio chieu|may gio|luc nao|khi nao|bao gio|chieu luc|con ve|con cho|rap nao)\b/;
const CINEMAS =
  /\b(rap nao|nhung rap|cac rap|may rap|bao nhieu rap|danh sach rap)\b/;
const NOW_SHOWING = /\b(dang chieu|phim gi|phim nao|co phim|xem gi|phim hay)\b/;

const WEEKDAYS: [RegExp, string][] = [
  [/\bthu (2|hai)\b/, 'Thứ 2'],
  [/\bthu (3|ba)\b/, 'Thứ 3'],
  [/\bthu (4|tu)\b/, 'Thứ 4'],
  [/\bthu (5|nam)\b/, 'Thứ 5'],
  [/\bthu (6|sau)\b/, 'Thứ 6'],
  [/\bthu (7|bay)\b/, 'Thứ 7'],
  [/\b(chu nhat|cn)\b/, 'CN'],
];

const SLOT_WITH_MARKS: [RegExp, TimeSlot][] = [
  [/(?<!\p{L})(khuya|nửa đêm|đêm nay|suất đêm)(?!\p{L})/u, 'late'],
  [/(?<!\p{L})tối(?!\p{L})/u, 'evening'],
  [/(?<!\p{L})(chiều|trưa)(?!\p{L})/u, 'afternoon'],
  [/(?<!\p{L})sáng(?!\p{L})/u, 'morning'],
];

const SLOT_PLAIN: [RegExp, TimeSlot][] = [
  [/\b(khuya|nua dem|dem nay|suat dem)\b/, 'late'],
  [/\b(buoi toi|toi (nay|mai|thu|chu nhat|cn))\b/, 'evening'],
  [/\b(trua|buoi chieu|chieu (nay|mai|thu|chu nhat|cn))\b/, 'afternoon'],
  [/\b(buoi sang|sang (nay|mai|thu|chu nhat|cn))\b/, 'morning'],
];

function addDays(dateKey: string, days: number) {
  return toDateKey(new Date(fromDateKey(dateKey).getTime() + days * DAY_MS));
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

function toValidDateKey(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

function cleanPlain(text: string) {
  return ` ${normalizeSearchText(text)
    .replace(/[^a-z0-9/ ]/g, ' ')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

function cinemaAliases(cinema: Cinema) {
  const alias = normalizeSearchText(cinema.name).replace(/^skycinema\s*/, '');
  const district = alias.match(/^quan (\d+)$/);
  return district ? [alias, `q${district[1]}`, `q ${district[1]}`] : [alias];
}

const TODAY_WITH_MARKS =
  /(?<!\p{L})(hôm nay|tối nay|chiều nay|sáng nay|trưa nay|đêm nay|bây giờ|nay)(?!\p{L})/u;
const TODAY_PLAIN =
  /\b(hom nay|toi nay|chieu nay|sang nay|trua nay|dem nay|bay gio)\b/;
const TOMORROW_WITH_MARKS = /(?<!\p{L})mai(?!\p{L})/u;

function hasMarks(lower: string) {
  return /[\u0080-￿]/.test(lower);
}

function findDate(lower: string, plain: string, today: string) {
  const withMarks = hasMarks(lower);
  const explicit = plain.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\b/);
  if (explicit) {
    const day = Number(explicit[1]);
    const month = Number(explicit[2]);
    if (explicit[3]) return toValidDateKey(Number(explicit[3]), month, day);
    const year = Number(today.slice(0, 4));
    const thisYear = toValidDateKey(year, month, day);
    return thisYear && thisYear < today
      ? toValidDateKey(year + 1, month, day)
      : thisYear;
  }
  const dayOnly = plain.match(/\bngay (\d{1,2})\b/);
  if (dayOnly) {
    return toValidDateKey(
      Number(today.slice(0, 4)),
      Number(today.slice(5, 7)),
      Number(dayOnly[1]),
    );
  }
  if (/\b(ngay kia|ngay mot)\b/.test(plain)) return addDays(today, 2);
  if (withMarks ? TOMORROW_WITH_MARKS.test(lower) : /\bmai\b/.test(plain)) {
    return addDays(today, 1);
  }
  if (withMarks ? TODAY_WITH_MARKS.test(lower) : TODAY_PLAIN.test(plain)) {
    return today;
  }
  const weekday = WEEKDAYS.find(([pattern]) => pattern.test(plain));
  if (weekday) {
    for (let offset = 0; offset < 7; offset += 1) {
      const candidate = addDays(today, offset);
      if (formatWeekday(fromDateKey(candidate)) === weekday[1]) {
        return candidate;
      }
    }
  }
  return null;
}

function findTimeSlot(lower: string, plain: string): TimeSlot | null {
  const withMarks = hasMarks(lower);
  const rules = withMarks ? SLOT_WITH_MARKS : SLOT_PLAIN;
  const text = withMarks ? lower : plain;
  return rules.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

function kindOf(
  plain: string,
  entities: Omit<AssistantIntent, 'kind'>,
): AssistantKind {
  const hasWhen = Boolean(
    entities.date || entities.timeSlot || entities.cinemaId,
  );
  if (PERSONAL.test(plain)) return 'personal';
  if (ACTION.test(plain)) return 'action';
  if (!entities.movieId && GREETING.test(plain.trim())) return 'greeting';
  if (PRICE.test(plain)) return 'price';
  if (
    !hasWhen &&
    !entities.movieId &&
    !entities.format &&
    CINEMAS.test(plain)
  ) {
    return 'cinemas';
  }
  if (hasWhen || entities.format || SCHEDULE.test(plain)) return 'schedule';
  if (entities.movieId) return 'movie';
  if (COMING_SOON.test(plain)) return 'coming-soon';
  if (NOW_SHOWING.test(plain)) return 'now-showing';
  return 'unknown';
}

export function completeIntent(
  intent: AssistantIntent,
  parsed: AssistantIntent,
): AssistantIntent {
  if (!SCHEDULE_KINDS.has(intent.kind)) return intent;
  const conditions = {
    cinemaId: intent.cinemaId ?? parsed.cinemaId,
    date: intent.date ?? parsed.date,
    timeSlot: intent.timeSlot ?? parsed.timeSlot,
    format: intent.format ?? parsed.format,
  };
  const narrowed = Object.values(conditions).some(Boolean);
  return {
    ...intent,
    ...conditions,
    kind: intent.kind === 'now-showing' && narrowed ? 'schedule' : intent.kind,
  };
}

export function parseQuestion(
  question: string,
  context: QuestionContext,
): AssistantIntent {
  let lower = question.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  let plain = cleanPlain(question);

  const movie = context.movies
    .map((item) => ({ ...item, key: cleanPlain(item.title) }))
    .filter((item) => plain.includes(item.key))
    .sort((a, b) => b.key.length - a.key.length)[0];
  if (movie) {
    plain = plain.replace(movie.key, ' ');
    lower = lower.replace(movie.title.normalize('NFC').toLowerCase(), ' ');
  }

  const cinema = context.cinemas.find((item) =>
    cinemaAliases(item).some((alias) => plain.includes(` ${alias} `)),
  );
  const format = plain.match(/\b(imax|3d|2d)\b/)?.[1]?.toUpperCase() as
    ShowtimeFormat | undefined;

  const entities = {
    movieId: movie?.id ?? null,
    cinemaId: cinema?.id ?? null,
    date: findDate(lower, plain, context.today),
    timeSlot: findTimeSlot(lower, plain),
    format: format ?? null,
    movieIds: [],
  };
  return { kind: kindOf(plain, entities), ...entities };
}
