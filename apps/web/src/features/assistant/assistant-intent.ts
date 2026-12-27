import { formatWeekday, fromDateKey, toDateKey } from '../../lib/format';
import { normalizeSearchText } from '../../lib/text';
import type { AssistantIntent, AssistantKind } from '@skycinema/contracts';
import type { AgeRating } from '../../components/ui/age-rating-badge';
import type { TimeSlot } from '../movies/movie-filters';
import type { SeatType } from '../bookings/seat-map-logic';
import type { Cinema, ShowtimeFormat } from '../movies/types';

type NamedMovie = {
  id: string;
  title: string;
  originalTitle?: string | null;
};
type NamedGenre = { id: string; name: string };

export type QuestionContext = {
  today: string;
  movies: NamedMovie[];
  cinemas: Cinema[];
  genres?: NamedGenre[];
  currentMovieId?: string | null;
};

export type QuestionNeeds = {
  age: number | null;
  ageStated: boolean;
  asksRating: boolean;
  lowMood: boolean;
  asksPromotion: boolean;
  asksSeats: boolean;
  genreIds: string[];
  similar: boolean;
  comingSoon: boolean;
  fromTime: string | null;
  toTime: string | null;
  maxMinutes: number | null;
  cheapest: boolean;
  asksCompare: boolean;
  compareIds: string[];
} & BookingNeeds;

export type BookingNeeds = {
  people: number | null;
  students: number | 'all' | null;
  seatType: SeatType | null;
  wantsSeats: boolean;
  wantsCombos: boolean;
  comboCount: number | null;
  asksTotal: boolean;
  asksAction: boolean;
  budget: number | null;
  atTime: string | null;
};

export type BookingPlan = 'seats' | 'quote' | 'budget' | 'combos';

export type AssistantSpeech = Pick<
  AssistantIntent,
  'language' | 'reply' | 'suggestions'
>;
export type AssistantLookup = Omit<AssistantIntent, keyof AssistantSpeech>;
export type ParsedQuestion = AssistantLookup & QuestionNeeds;

const MIN_AGES: Record<AgeRating, number> = {
  P: 0,
  K: 0,
  T13: 13,
  T16: 16,
  T18: 18,
};
export const CHILD_AGE = 12;
const ADULT_AGE = 18;
const GRADE_ONE_AGE = 6;

export function isAgeAllowed(rating: AgeRating, age: number | null) {
  return age === null || age >= MIN_AGES[rating];
}

const DAY_MS = 86_400_000;
const CONDITION_KINDS = new Set<AssistantKind>([
  'now-showing',
  'schedule',
  'price',
  'recommend',
]);
const LIST_KINDS = new Set<AssistantKind>([
  'now-showing',
  'coming-soon',
  'schedule',
  'recommend',
  'unknown',
]);
const BLOCKED_KINDS = new Set<AssistantKind>(['action', 'personal', 'support']);
const MOVIE_KINDS = new Set<AssistantKind>(['schedule', 'price', 'movie']);

const PERSONAL =
  /\b(ve cua toi|ve da mua|lich su (dat|mua|giao dich)|tai khoan|mat khau|email|so dien thoai|thong tin ca nhan|don hang|password|(?<!(?:cancel|refund|change|book) )my (?:tickets?|bookings?|orders?|account|profile))\b/;
const ACTION =
  /\b(dat ve|dat giup|dat cho|dat ghe|giu (giup|ho)|giu( \w+){0,3} (cho|ghe)|chon ghe|huy ve|huy dat|huy don|thanh toan|tra tien|hoan tien|doi ve|doi suat|chuyen khoan|(?:book|reserve|buy|hold|cancel|refund|pay for)( \w+){0,4} (?:tickets?|seats?|bookings?|orders?))\b/;
const GREETING =
  /^(xin chao|chao|hello|hi|alo|hey)( (may|ban|ad|admin|shop))?$/;
const HELP =
  /\b(giup (duoc|minh duoc) gi|lam duoc gi|ho tro (gi|khac)|what can you do|how can you help|can you help)\b/;
const PRICE =
  /\b(gia ve|gia bao nhieu|bao nhieu tien|tien ve|(?<!giam )gia|how much|prices?|cost)\b(?! dinh)/;
const COMING_SOON =
  /\b(sap chieu|sap ra|sap co|sap toi|phim moi|khoi chieu|ra mat|ra rap|coming soon|upcoming)\b/;
const SCHEDULE =
  /\b(lich chieu|suat|gio chieu|may gio|luc nao|khi nao|bao gio|chieu luc|con ve|con cho|rap nao|showtimes?|show times?|schedule|screenings?|what time)\b/;
const ASKS_SCHEDULE = /\b(lich chieu|gio chieu|may gio|showtimes?|schedule)\b/;
const CINEMAS =
  /\b(rap nao|nhung rap|cac rap|may rap|bao nhieu rap|danh sach rap|(which|what|how many|your) (cinemas?|theaters?|theatres?))\b/;
const NOW_SHOWING =
  /\b(dang chieu|phim gi|phim nao|co phim|xem gi|phim hay|now showing|what s (on|showing|playing)|(what|which|any) (movies?|films?)|playing)\b/;
const RECOMMEND =
  /\b(goi y|de xuat|tu van|nen xem|phu hop|hop (voi|cho)|xem (cung|voi)|di (xem|cung|voi)|recommend|suggest|should i (watch|see)|good (movies?|films?))\b/;
const CHEAPEST =
  /\b(re nhat|gia re|re tien|ve re|re hon|thap nhat|tiet kiem|cheapest|cheaper|lowest price)\b/;
const MAX_LENGTH =
  /\b(duoi|ngan hon|khong qua|toi da) (\d{1,3}) ?(tieng|gio|h|phut)(?: (ruoi|\d{1,2}))?\b/;
const MAX_LENGTH_ENGLISH =
  /\b(under|less than|shorter than|at most|up to) (\d{1,3}) ?(hours?|minutes?|mins?)\b/;
const NUMBER_WORDS: Record<string, number> = {
  mot: 1,
  hai: 2,
  ba: 3,
  bon: 4,
  nam: 5,
  sau: 6,
  bay: 7,
  tam: 8,
  chin: 9,
  muoi: 10,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
};
const COUNT = `(?<!thu )\\b(\\d{1,2}|${Object.keys(NUMBER_WORDS).join('|')})`;
const PEOPLE = new RegExp(
  `${COUNT} (?:nguoi|dua|ban|khach|people|persons?|adults?|friends|of us)\\b`,
);
const PLACES = new RegExp(
  `${COUNT} (?:ghe|ve|cho|(?:(?:vip|standard|regular|adjacent|good) )?(?:seats?|tickets?))\\b`,
);
const ADULTS = new RegExp(`${COUNT} (?:ve )?(?:nguoi lon|adults?)\\b`);
const STUDENTS = new RegExp(
  `${COUNT} (?:ve )?(?:hssv|hoc sinh|sinh vien|u22|students?)\\b`,
);
const STUDENT = /\b(hssv|hoc sinh|sinh vien|u22|students?)\b/;
const ADULT = /\b(nguoi lon|adults?)\b/;
const SEAT_PAIRS = new RegExp(`${COUNT} (?:ghe (?:cap )?doi|couple seats?)\\b`);
const COMBOS = new RegExp(`${COUNT} (?:combos?|phan bap|bap|popcorns?)\\b`);
const TWO_PEOPLE =
  /\b(vo chong|nguoi yeu|ban gai|ban trai|cap doi|girlfriend|boyfriend|my (wife|husband|partner))\b/;
const ALONE = /\b((mot|1) minh|by myself|alone)\b/;
const COUPLE_SEAT = /\b(ghe (cap )?(doi|couple)|couple seats?)\b/;
const VIP_SEAT = /\bvip\b/;
const STANDARD_SEAT =
  /\b((ghe|ve) thuong|(standard|regular) (seats?|tickets?))\b/;
const WANTS_SEATS =
  /\b(canh|ke|lien|sat) nhau\b|\b(ghe|cho|ngoi)( \w+){0,2} gan nhau\b|\bghe( \w+){0,2} (giua|dep)\b|\b(goi y|tim)( \w+){0,3} (ghe|cho ngoi)\b|\bchon( \w+){1,3} ghe\b|\b(con|co) (\d{1,2} )?ghe (cap )?(doi|vip)\b|\b(seats?|sit|sitting)( \w+){0,3} (together|next to|side by side|middle|center|centre)\b|\b(adjacent|middle|best|couple|vip) seats?\b/;
const WANTS_COMBOS =
  /\b(combos?|bap nuoc|bap rang|bong ngo|bap|popcorn|snacks?)\b/;
const ASKS_TOTAL =
  /\b(het|mat|ton|tong|tinh)( \w+){0,3} (bao nhieu|tien|cong)\b|\bbao nhieu tien\b|\btong (cong|chi phi)\b|\b(how much|total|cost)\b/;
const CLOCK =
  /(?<!\b(?:sau|tu|truoc|duoi|hon|qua|da|after|from|before|until) )\b(\d{1,2}) ?(?:h|gio)(?: ?(\d{2}))?(?: (sang|trua|chieu|toi|dem|am|pm))?\b/;
const MONEY: [RegExp, number][] = [
  [/(\d+(?:[.,]\d+)?) ?(?:triệu|trieu|tr)(?!\p{L}|\d)/u, 1_000_000],
  [/(\d{2,4}) ?(?:k|nghìn|nghin|ngàn|ngan|thousand)(?!\p{L})/u, 1000],
  [/(\d{1,3}(?:[.,]\d{3})+|\d{5,8})(?!\d)/, 1],
];
const MIN_BUDGET = 10_000;
const UNDER_AGE = /\bduoi (\d{1,2}) tuoi\b/;
const SIMILAR = /\b(tuong tu|giong (phim|bo)|cung the loai|similar)\b/;
const THIS_MOVIE = /\b((phim|bo phim|bo) nay|this (movie|film))\b/;
const FOLLOW_UP =
  /^ ?((the|vay) )?con (?!phim|suat|ve|cho|rap nao|gi)|\bthi sao\b|^ (and|with) |\b(what|how) about\b/;
const CHILD =
  /\b(cho (cac |em )?be|be nha|be (trai|gai)|em be|cac be|tre (em|nho|con)|thieu nhi|con nit|cho con|con nho|be nho|be xem|nho tuoi|kids?|child|children|toddlers?|my (son|daughter))\b/;
const CHILD_WITH_MARKS =
  /(?<!\p{L})(bé|nhỏ tuổi|con (tôi|mình|em|gái|trai|nhỏ))(?!\p{L})/u;
const GRADE = /\blop (\d{1,2})\b/;
const ASKS_RATING =
  /\b(may tuoi|bao nhieu tuoi|do tuoi|gioi han tuoi|nhan tuoi|nhan gi|age (rating|limit|restriction)|how old)\b/;
const LOW_MOOD =
  /(?<!\bphim )\b(buon (qua|ghe|lam|chan|bon)|(dang|thay|toi|minh) buon(?! (ngu|cuoi))|chan (qua|ghe|doi)|met moi|stress|cang thang|chan doi|co don|that tinh|chia tay|ap luc|(i m|i am|feel|feeling)( \w+)? (sad|down|tired|exhausted|lonely|stressed)|broke up|heartbroken)\b/;
const ASKS_PROMOTION =
  /\b(khuyen mai|giam gia|uu dai|voucher|mien phi|discounts?|promotions?|deals?)\b/;
const ASKS_SEATS =
  /\b(con|trong) (\d{1,2} |nhieu )?(ghe|cho)\b|\bghe trong\b|\bseats?( \w+){0,2} (left|available|free)\b|\b(any|available|free) seats?\b/;
const SELF_HARM =
  /(?<!\p{L})(tự tử|tự sát|tự hại|không (muốn|thiết) sống|muốn chết đi|muốn biến mất|kết thúc cuộc (đời|sống)|kill myself|suicid(e|al)|want to die|end my life|hurt myself)(?!\p{L})/u;
const AGE = /\b(\d{1,2}) ?(?:tuoi|years? old)\b/g;
const TIME =
  /(?<!thu )\b(sau|tu|truoc|after|from|before|until) (\d{1,2}) ?(?:h|gio)(?: ?(\d{2}))?(?: (sang|trua|chieu|toi|dem|am|pm))?\b/g;
const OPENING_HOUR = 8;
const MORNING_WORDS = new Set(['sang', 'am']);
const UNTIL_WORDS = new Set(['truoc', 'before', 'until']);
const COMPARE =
  /\b(so sanh(?! gia)|khac (gi|nhau)|compare|versus|vs|difference between)\b/;
const CHOOSES_BETWEEN = /\b(hay|hoac|or|hon|better|longer|shorter)\b/;
export const MAX_COMPARED = 2;

const GENRE_ALIASES: [RegExp, string][] = [
  [
    /\b(tinh cam|cap doi|nguoi yeu|hen ho|ngon tinh|romance|romantic)\b/,
    'lang man',
  ],
  [
    /\b(vien tuong|khong gian|vu tru|sci fi|science fiction|space)\b/,
    'khoa hoc vien tuong',
  ],
  [/\b(phep thuat|ky ao|than thoai|fantasy)\b/, 'gia tuong'],
  [/\b(giat gan|ly ky|hoi hop|thrillers?)\b/, 'gay can'],
  [/\b(trinh tham|pha an|crime|detective)\b/, 'hinh su'],
  [/\b(anime|cartoons?|animated|animation)\b/, 'hoat hinh'],
  [/\b(ca nha|ca gia dinh|family)\b/, 'gia dinh'],
  [/\b(hai huoc|phim hai|vui nhon|phim (gi |nao )?vui|funny|comedy)\b/, 'hai'],
  [/\b(rung ron|horror|scary)\b/, 'kinh di'],
  [/\b(action|vo thuat)\b/, 'hanh dong'],
  [/\b(tam ly|cam dong|muon khoc|drama)\b/, 'chinh kich'],
  [/\badventure\b/, 'phieu luu'],
  [/\bmystery\b/, 'bi an'],
  [/\b(historical|history)\b/, 'lich su'],
  [/\bmusicals?\b/, 'nhac'],
  [/\bdocumentar(y|ies)\b/, 'tai lieu'],
];

const WEEKDAYS: [RegExp, string][] = [
  [/\b(thu (2|hai)|t2|monday)\b/, 'Thứ 2'],
  [/\b(thu (3|ba)|t3|tuesday)\b/, 'Thứ 3'],
  [/\b(thu (4|tu)|t4|wednesday)\b/, 'Thứ 4'],
  [/\b(thu (5|nam)|t5|thursday)\b/, 'Thứ 5'],
  [/\b(thu (6|sau)|t6|friday)\b/, 'Thứ 6'],
  [/\b(thu (7|bay)|t7|saturday)\b/, 'Thứ 7'],
  [/\b(chu nhat|cn|sunday)\b/, 'CN'],
];

const SLOT_WITH_MARKS: [RegExp, TimeSlot][] = [
  [/(?<!\p{L})(khuya|nửa đêm|đêm nay|suất đêm)(?!\p{L})/u, 'late'],
  [/(?<!\p{L})tối(?!\p{L})/u, 'evening'],
  [/(?<!\p{L})(chiều|trưa)(?!\p{L})/u, 'afternoon'],
  [/(?<!\p{L})sáng(?!\p{L})/u, 'morning'],
];

const SLOT_PLAIN: [RegExp, TimeSlot][] = [
  [/\b(khuya|nua dem|dem nay|suat dem)\b/, 'late'],
  [/\b(buoi toi|toi (nay|mai|thu|chu nhat|cn|\d{1,2}\/))/, 'evening'],
  [/\b(trua|buoi chieu|chieu (nay|mai|thu|chu nhat|cn))\b/, 'afternoon'],
  [/\b(buoi sang|sang (nay|mai|thu|chu nhat|cn))\b/, 'morning'],
];

const SLOT_ENGLISH: [RegExp, TimeSlot][] = [
  [/\b(late night|midnight)\b/, 'late'],
  [/\b(tonight|evening)\b/, 'evening'],
  [/\b(afternoon|noon)\b/, 'afternoon'],
  [/\bmorning\b/, 'morning'],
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

export function isInDanger(question: string) {
  return SELF_HARM.test(question.normalize('NFC').toLowerCase());
}

export function toPlainWords(text: string) {
  return ` ${normalizeSearchText(text.replace(/(\d):(\d{2})/g, '$1h$2'))
    .replace(/[^a-z0-9/ ]/g, ' ')
    .replace(/\b(\d{1,2}) ?(am|pm)\b/g, '$1h $2')
    .replace(/(h\d{2})(am|pm)\b/g, '$1 $2')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

function cinemaAliases(cinema: Cinema) {
  const alias = normalizeSearchText(cinema.name).replace(/^skycinema\s*/, '');
  const district = alias.match(/^quan (\d+)$/);
  return district ? [alias, `q${district[1]}`, `q ${district[1]}`] : [alias];
}

function titleKeys({ title, originalTitle }: NamedMovie) {
  const names = [title, originalTitle ?? ''].flatMap((name) => [
    name,
    name.split(/:| - /)[0] ?? '',
  ]);
  return [
    ...new Set(
      names
        .map((name) => toPlainWords(name).replace(/^ phim /, ' '))
        .flatMap((key) => [key, key.replace(/ \d+ $/, ' ')])
        .filter((key) => key.trim().length >= 4),
    ),
  ];
}

function findMovie(plain: string, movies: NamedMovie[]) {
  let best: { movie: NamedMovie; key: string } | null = null;
  for (const movie of movies) {
    for (const key of titleKeys(movie)) {
      if (plain.includes(key) && key.length > (best?.key.length ?? 0)) {
        best = { movie, key };
      }
    }
  }
  return best;
}

export function namesTwoMovies(question: string) {
  return /\b(voi|va|hay|hoac|and|with|to|or|vs|versus)\b/.test(
    toPlainWords(question),
  );
}

function withPreviousMovie(
  previous: ParsedQuestion | null,
  current: ParsedQuestion,
) {
  const movieId = previous?.movieId;
  const { asksCompare, compareIds } = current;
  if (
    !movieId ||
    !asksCompare ||
    compareIds.length !== 1 ||
    compareIds.includes(movieId)
  ) {
    return current;
  }
  return { ...current, compareIds: [movieId, ...compareIds] };
}

function findCompared(plain: string, context: QuestionContext) {
  let rest = plain;
  const found: { id: string; at: number }[] = [];
  while (found.length < MAX_COMPARED) {
    const named = findMovie(
      rest,
      context.movies.filter(({ id }) => found.every((item) => item.id !== id)),
    );
    if (!named) break;
    found.push({ id: named.movie.id, at: plain.indexOf(named.key) });
    rest = rest.replace(named.key, ' | ');
  }
  const ids = found.sort((a, b) => a.at - b.at).map(({ id }) => id);
  const asks = COMPARE.test(rest);
  const asksCompare =
    asks ||
    (ids.length === MAX_COMPARED &&
      CHOOSES_BETWEEN.test(rest) &&
      !SCHEDULE.test(rest));
  const { currentMovieId } = context;
  const needsViewed =
    asks && ids.length === 1 && currentMovieId && !ids.includes(currentMovieId);
  return {
    asksCompare,
    compareIds: asksCompare
      ? [...(needsViewed ? [currentMovieId] : []), ...ids]
      : [],
  };
}

export function mentionsOtherMovie(
  text: string,
  movies: NamedMovie[],
  shown: { id: string }[],
) {
  const plain = toPlainWords(text);
  const shownIds = new Set(shown.map((movie) => movie.id));
  const shownKeys = movies
    .filter((movie) => shownIds.has(movie.id))
    .flatMap(titleKeys);
  return movies.some(
    (movie) =>
      !shownIds.has(movie.id) &&
      titleKeys(movie).some(
        (key) => plain.includes(key) && !shownKeys.includes(key),
      ),
  );
}

function findGenres(plain: string, lower: string, genres: NamedGenre[]) {
  const aliases = GENRE_ALIASES.flatMap(([pattern, name]) =>
    pattern.test(plain) ? [name] : [],
  );
  return genres
    .filter((genre) => {
      const label = genre.name.toLowerCase().replace(/^phim /, '');
      const key = toPlainWords(label).trim();
      if (aliases.includes(key)) return true;
      return key.includes(' ')
        ? plain.includes(` ${key} `)
        : new RegExp(`(?<!\\p{L}|thứ )${label}(?!\\p{L})`, 'u').test(lower);
    })
    .map((genre) => genre.id);
}

function findAge(
  plain: string,
  lower: string,
): Pick<QuestionNeeds, 'age' | 'ageStated'> {
  const under = plain.match(UNDER_AGE);
  if (under)
    return { age: Math.max(0, Number(under[1]) - 1), ageStated: false };
  const ages = [...plain.matchAll(AGE)].map((match) => Number(match[1]));
  if (ages.length > 0) return { age: Math.min(...ages), ageStated: true };
  const grade = Number(plain.match(GRADE)?.[1] ?? 0);
  if (grade >= 1 && grade <= 12) {
    return { age: grade + GRADE_ONE_AGE - 1, ageStated: false };
  }
  const isChild = CHILD.test(plain) || CHILD_WITH_MARKS.test(lower);
  return { age: isChild ? CHILD_AGE : null, ageStated: false };
}

function youngest(
  parsed: Pick<QuestionNeeds, 'age' | 'ageStated'>,
  aiAge: number | null,
): Pick<QuestionNeeds, 'age' | 'ageStated'> {
  const { age, ageStated } = parsed;
  if (aiAge === null || (age !== null && age <= aiAge)) {
    return { age, ageStated };
  }
  if (age === null && aiAge >= ADULT_AGE) return { age, ageStated };
  return { age: aiAge, ageStated: false };
}

function findMaxMinutes(plain: string) {
  const english = plain.match(MAX_LENGTH_ENGLISH);
  if (english) {
    const [, word = '', amount, unit = ''] = english;
    const minutes = Number(amount) * (unit.startsWith('hour') ? 60 : 1);
    return /^(under|less|shorter)/.test(word) ? minutes - 1 : minutes;
  }
  const match = plain.match(MAX_LENGTH);
  if (!match) return null;
  const [, word, amount, unit, rest] = match;
  const minutes =
    unit === 'phut'
      ? Number(amount)
      : Number(amount) * 60 + (rest === 'ruoi' ? 30 : Number(rest ?? 0));
  return word === 'duoi' || word === 'ngan hon' ? minutes - 1 : minutes;
}

function findTimeRange(plain: string, slot: TimeSlot | null) {
  const range: Pick<QuestionNeeds, 'fromTime' | 'toTime'> = {
    fromTime: null,
    toTime: null,
  };
  for (const [, word, hourText, minutes, part] of plain.matchAll(TIME)) {
    let hour = Number(hourText);
    const later = part
      ? !MORNING_WORDS.has(part)
      : slot !== null && slot !== 'morning';
    if (hour < 12 && (later || (!part && hour < OPENING_HOUR))) hour += 12;
    if (hour > 23 || Number(minutes ?? 0) > 59) continue;
    range[UNTIL_WORDS.has(word ?? '') ? 'toTime' : 'fromTime'] =
      `${pad(hour)}:${minutes ?? '00'}`;
  }
  return range;
}

function toCount(match: RegExpMatchArray | null) {
  const word = match?.[1];
  return word ? (NUMBER_WORDS[word] ?? Number(word)) || null : null;
}

function findPeople(plain: string) {
  const pairs = toCount(plain.match(SEAT_PAIRS));
  const adults = toCount(plain.match(ADULTS));
  const students = toCount(plain.match(STUDENTS));
  if (adults !== null && students !== null) return adults + students;
  return (
    toCount(plain.match(PEOPLE)) ??
    students ??
    (pairs === null ? toCount(plain.match(PLACES)) : pairs * 2) ??
    (ALONE.test(plain) ? 1 : null) ??
    (TWO_PEOPLE.test(plain) ? 2 : null)
  );
}

function findStudents(plain: string): BookingNeeds['students'] {
  if (STUDENT.test(plain)) return toCount(plain.match(STUDENTS)) ?? 'all';
  return ADULT.test(plain) ? 0 : null;
}

export function groupOf(
  { people, students }: Pick<BookingNeeds, 'people' | 'students'>,
  defaultPeople: number,
) {
  const count = people ?? defaultPeople;
  return {
    people: count,
    students: students === 'all' ? count : Math.min(students ?? 0, count),
  };
}

function findSeatType(plain: string): SeatType | null {
  if (COUPLE_SEAT.test(plain)) return 'couple';
  if (VIP_SEAT.test(plain)) return 'vip';
  return STANDARD_SEAT.test(plain) ? 'standard' : null;
}

function findBudget(lower: string) {
  for (const [pattern, unit] of MONEY) {
    const amount = lower.match(pattern)?.[1];
    if (!amount) continue;
    const value =
      unit === 1
        ? Number(amount.replace(/[.,]/g, ''))
        : Number(amount.replace(',', '.')) * unit;
    if (value >= MIN_BUDGET) return value;
  }
  return null;
}

function findClock(plain: string, slot: TimeSlot | null) {
  const match = plain.match(CLOCK);
  if (!match) return null;
  const [, hourText, minutes = '00', part] = match;
  let hour = Number(hourText);
  const isLater = part
    ? !MORNING_WORDS.has(part)
    : slot !== null && slot !== 'morning';
  if (hour < 12 && (isLater || (!part && hour < OPENING_HOUR))) hour += 12;
  if (hour > 23 || Number(minutes) > 59) return null;
  return `${pad(hour)}:${minutes}`;
}

function findBookingNeeds(
  plain: string,
  lower: string,
  slot: TimeSlot | null,
): BookingNeeds {
  return {
    people: findPeople(plain),
    students: findStudents(plain),
    seatType: findSeatType(plain),
    wantsSeats: WANTS_SEATS.test(plain),
    wantsCombos: WANTS_COMBOS.test(plain),
    comboCount: toCount(plain.match(COMBOS)),
    asksTotal: ASKS_TOTAL.test(plain) || PRICE.test(plain),
    asksAction: ACTION.test(plain),
    budget: findBudget(lower),
    atTime: findClock(plain, slot),
  };
}

export function bookingPlan(
  needs: BookingNeeds &
    Pick<QuestionNeeds, 'asksSeats'> & { movieId: string | null },
): BookingPlan | null {
  if (needs.budget !== null) return 'budget';
  if (needs.wantsSeats) return 'seats';
  if (needs.people !== null && needs.asksTotal) return 'quote';
  if (needs.wantsCombos) return needs.movieId ? 'quote' : 'combos';
  return needs.asksSeats && needs.movieId ? 'seats' : null;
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
    const year = Number(today.slice(0, 4));
    const month = Number(today.slice(5, 7));
    const day = Number(dayOnly[1]);
    const thisMonth = toValidDateKey(year, month, day);
    if (thisMonth && thisMonth >= today) return thisMonth;
    return month === 12
      ? toValidDateKey(year + 1, 1, day)
      : toValidDateKey(year, month + 1, day);
  }
  if (/\b(ngay kia|ngay mot|day after tomorrow)\b/.test(plain))
    return addDays(today, 2);
  if (
    /\btomorrow\b/.test(plain) ||
    (withMarks ? TOMORROW_WITH_MARKS.test(lower) : /\bmai\b/.test(plain))
  ) {
    return addDays(today, 1);
  }
  if (
    /\b(today|tonight)\b/.test(plain) ||
    (withMarks ? TODAY_WITH_MARKS.test(lower) : TODAY_PLAIN.test(plain))
  ) {
    return today;
  }
  const isWeekend = /\b(cuoi tuan|weekend)\b/.test(plain);
  if (isWeekend && formatWeekday(fromDateKey(today)) === 'CN') return today;
  const weekday = isWeekend
    ? WEEKDAYS[5]
    : WEEKDAYS.find(([pattern]) => pattern.test(plain));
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
  return (
    (rules.find(([pattern]) => pattern.test(text)) ??
      SLOT_ENGLISH.find(([pattern]) => pattern.test(plain)))?.[1] ?? null
  );
}

function hasTaste({
  age,
  genreIds,
  maxMinutes,
}: Pick<QuestionNeeds, 'age' | 'genreIds' | 'maxMinutes'>) {
  return age !== null || genreIds.length > 0 || maxMinutes !== null;
}

function kindOf(
  plain: string,
  lower: string,
  parsed: Omit<ParsedQuestion, 'kind'>,
): AssistantKind {
  const hasWhen = Boolean(
    parsed.date ||
    parsed.timeSlot ||
    parsed.cinemaId ||
    parsed.fromTime ||
    parsed.toTime,
  );
  if (SELF_HARM.test(lower)) return 'support';
  if (PERSONAL.test(plain)) return 'personal';
  if (parsed.asksCompare) return 'movie';
  const plan = bookingPlan(parsed);
  if (plan && (plan === 'seats' || !parsed.asksAction)) {
    return plan === 'seats' ? 'schedule' : 'price';
  }
  if (ACTION.test(plain)) return 'action';
  if (!parsed.movieId && (GREETING.test(plain.trim()) || HELP.test(plain))) {
    return 'greeting';
  }
  if (parsed.cheapest || PRICE.test(plain)) return 'price';
  if (parsed.movieId && parsed.similar) return 'recommend';
  if (parsed.movieId && parsed.asksRating) return 'movie';
  if (!parsed.movieId && hasTaste(parsed)) return 'recommend';
  if (!hasWhen && !parsed.movieId && !parsed.format && CINEMAS.test(plain)) {
    return 'cinemas';
  }
  if (parsed.comingSoon && !parsed.movieId && !parsed.timeSlot) {
    return 'coming-soon';
  }
  if (hasWhen || parsed.format || SCHEDULE.test(plain)) return 'schedule';
  if (parsed.movieId) return 'movie';
  if (parsed.lowMood || RECOMMEND.test(plain)) return 'recommend';
  if (NOW_SHOWING.test(plain)) return 'now-showing';
  return 'unknown';
}

export function completeIntent(
  intent: AssistantLookup,
  parsed: ParsedQuestion,
): ParsedQuestion {
  const { similar, comingSoon, fromTime, toTime, cheapest } = parsed;
  const plan = bookingPlan(parsed);
  const needs: QuestionNeeds = {
    ...youngest(parsed, intent.age),
    asksRating: parsed.asksRating,
    lowMood: parsed.lowMood,
    asksPromotion: parsed.asksPromotion,
    asksSeats: parsed.asksSeats,
    genreIds: parsed.genreIds,
    maxMinutes: parsed.maxMinutes,
    similar,
    comingSoon,
    fromTime,
    toTime,
    cheapest,
    asksCompare: parsed.asksCompare,
    compareIds: parsed.asksCompare
      ? [
          ...new Set([
            ...parsed.compareIds,
            ...(intent.movieId ? [intent.movieId] : []),
            ...intent.movieIds,
          ]),
        ].slice(0, MAX_COMPARED)
      : [],
    people: parsed.people,
    students: parsed.students,
    seatType: parsed.seatType,
    wantsSeats: parsed.wantsSeats,
    wantsCombos: parsed.wantsCombos,
    comboCount: parsed.comboCount,
    asksTotal: parsed.asksTotal,
    asksAction: parsed.asksAction,
    budget: parsed.budget,
    atTime: parsed.atTime,
  };
  const hasWhen = Boolean(parsed.date || parsed.timeSlot || fromTime || toTime);
  let kind = intent.kind;
  if (kind === 'coming-soon' && hasWhen && !comingSoon) kind = 'schedule';
  if (plan && kind !== 'personal' && kind !== 'support') {
    kind = plan === 'seats' ? 'schedule' : 'price';
  } else if (cheapest && !BLOCKED_KINDS.has(kind)) {
    kind = 'price';
  }
  const movieId =
    intent.movieId ??
    (MOVIE_KINDS.has(kind) || similar || needs.age !== null
      ? parsed.movieId
      : null);
  if (similar && movieId) kind = 'recommend';
  else if (movieId && kind === 'recommend' && needs.age !== null) {
    kind = 'movie';
  }
  if (!plan && !movieId && hasTaste(needs) && LIST_KINDS.has(kind)) {
    kind = 'recommend';
  }
  if (!CONDITION_KINDS.has(kind)) return { ...intent, ...needs, kind, movieId };
  const conditions = {
    cinemaId: intent.cinemaId ?? parsed.cinemaId,
    date: intent.date ?? parsed.date,
    timeSlot: fromTime || toTime ? null : (intent.timeSlot ?? parsed.timeSlot),
    format: intent.format ?? parsed.format,
  };
  const narrowed =
    Object.values(conditions).some(Boolean) || Boolean(fromTime || toTime);
  return {
    ...intent,
    ...needs,
    ...conditions,
    movieId,
    kind: kind === 'now-showing' && narrowed ? 'schedule' : kind,
  };
}

export function parseQuestion(
  question: string,
  context: QuestionContext,
): ParsedQuestion {
  let lower = question.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
  let plain = toPlainWords(question);

  const compared = findCompared(plain, context);
  const named = findMovie(plain, context.movies);
  if (named) {
    plain = plain.replace(named.key, ' ');
    lower = lower.replace(
      named.movie.title.normalize('NFC').toLowerCase(),
      ' ',
    );
  }
  const movieId =
    named?.movie.id ??
    (THIS_MOVIE.test(plain) ? (context.currentMovieId ?? null) : null);

  const cinema = context.cinemas.find((item) =>
    cinemaAliases(item).some((alias) => plain.includes(` ${alias} `)),
  );
  const format = plain.match(/\b(imax|3d|2d)\b/)?.[1]?.toUpperCase() as
    ShowtimeFormat | undefined;
  const slot = findTimeSlot(lower, plain);
  const range = findTimeRange(plain, slot);

  const booking = findBookingNeeds(plain, lower, slot);
  const asksSeats = ASKS_SEATS.test(plain);
  const isAboutOneMovie =
    booking.wantsSeats ||
    asksSeats ||
    (booking.people !== null && booking.asksTotal);

  const parsed = {
    movieId:
      movieId ?? (isAboutOneMovie ? (context.currentMovieId ?? null) : null),
    cinemaId: cinema?.id ?? null,
    date: findDate(lower, plain, context.today),
    timeSlot: range.fromTime || range.toTime ? null : slot,
    format: format ?? null,
    movieIds: [],
    ...findAge(plain, lower),
    asksRating: ASKS_RATING.test(plain),
    lowMood: LOW_MOOD.test(plain),
    asksPromotion: ASKS_PROMOTION.test(plain),
    asksSeats,
    genreIds: findGenres(plain, lower, context.genres ?? []),
    similar: SIMILAR.test(plain),
    comingSoon: COMING_SOON.test(plain),
    maxMinutes: findMaxMinutes(plain),
    cheapest: CHEAPEST.test(plain),
    ...compared,
    ...booking,
    ...range,
  };
  return { kind: kindOf(plain, lower, parsed), ...parsed };
}

function followUp(
  previous: ParsedQuestion,
  current: ParsedQuestion,
): ParsedQuestion {
  const hasNewTime = Boolean(
    current.timeSlot || current.fromTime || current.toTime,
  );
  const merged = {
    ...current,
    movieId: current.movieId ?? previous.movieId,
    cinemaId: current.cinemaId ?? previous.cinemaId,
    date: current.date ?? previous.date,
    timeSlot: hasNewTime ? current.timeSlot : previous.timeSlot,
    fromTime: hasNewTime ? current.fromTime : previous.fromTime,
    toTime: hasNewTime ? current.toTime : previous.toTime,
    format: current.format ?? previous.format,
    age: current.age ?? previous.age,
    ageStated: current.age === null ? previous.ageStated : current.ageStated,
    genreIds:
      current.genreIds.length > 0 ? current.genreIds : previous.genreIds,
    maxMinutes: current.maxMinutes ?? previous.maxMinutes,
    cheapest: current.cheapest || previous.cheapest,
    people: current.people ?? previous.people,
    students:
      current.students ??
      (current.people === null || previous.students === 'all'
        ? previous.students
        : null),
    seatType: current.seatType ?? previous.seatType,
    wantsSeats:
      current.wantsSeats || (previous.wantsSeats && !bookingPlan(current)),
    wantsCombos: current.wantsCombos || previous.wantsCombos,
    comboCount: current.comboCount ?? previous.comboCount,
    asksTotal: current.asksTotal || previous.asksTotal,
    budget: current.budget ?? previous.budget,
    atTime:
      current.atTime ??
      (hasNewTime || current.date !== null ? null : previous.atTime),
  };
  if (previous.kind === 'price') return { ...merged, kind: 'price' };
  if (merged.movieId) {
    return {
      ...merged,
      kind: current.kind === 'unknown' ? previous.kind : current.kind,
    };
  }
  if (hasTaste(merged)) return { ...merged, kind: 'recommend' };
  return {
    ...merged,
    kind: current.kind === 'unknown' ? previous.kind : current.kind,
  };
}

function continues(
  previous: ParsedQuestion,
  current: ParsedQuestion,
  text: string,
) {
  if (current.asksCompare) return false;
  const plain = toPlainWords(text);
  if (FOLLOW_UP.test(plain)) return true;
  const plan = bookingPlan({ ...current, asksSeats: false });
  const namesTheMovie =
    previous.wantsSeats && !previous.movieId && current.movieId !== null;
  if (namesTheMovie && !plan && !ASKS_SCHEDULE.test(plain)) {
    return current.kind === 'movie' || current.kind === 'schedule';
  }
  return (
    (plan === 'seats' || plan === 'quote') &&
    (current.movieId === null || current.movieId === previous.movieId)
  );
}

export function parseConversation(
  question: string,
  history: string[],
  context: QuestionContext,
): ParsedQuestion {
  let previous: ParsedQuestion | null = null;
  for (const text of [...history, question]) {
    const current = parseQuestion(text, context);
    previous =
      previous && continues(previous, current, text)
        ? followUp(previous, current)
        : withPreviousMovie(previous, current);
  }
  return previous ?? parseQuestion(question, context);
}
