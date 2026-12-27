import type { AssistantLanguage } from '@skycinema/contracts';
import {
  formatDate,
  formatDayMonth,
  formatDuration,
  formatPrice,
} from '../../lib/format';
import { normalizeSearchText } from '../../lib/text';

const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const ENGLISH_NUMBER = new Intl.NumberFormat('en-GB');
const ENGLISH_DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: TIME_ZONE,
});
const ENGLISH_DATE = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: TIME_ZONE,
});

const ENGLISH_GENRES: Record<string, string> = {
  'bi an': 'Mystery',
  'chinh kich': 'Drama',
  'gia dinh': 'Family',
  'gia tuong': 'Fantasy',
  'gay can': 'Thriller',
  'hoat hinh': 'Animation',
  hai: 'Comedy',
  'hanh dong': 'Action',
  'hinh su': 'Crime',
  'khoa hoc vien tuong': 'Sci-fi',
  'kinh di': 'Horror',
  'lang man': 'Romance',
  'lich su': 'History',
  nhac: 'Music',
  'phieu luu': 'Adventure',
  'tai lieu': 'Documentary',
};

const ENGLISH_ITEMS: [string, string][] = [
  ['ghế đôi người lớn', 'adult couple seat'],
  ['ghế đôi HSSV-U22', 'student (HSSV-U22) couple seat'],
  ['vé VIP người lớn', 'adult VIP seat'],
  ['vé VIP HSSV-U22', 'student (HSSV-U22) VIP seat'],
  ['vé người lớn', 'adult seat'],
  ['vé HSSV-U22', 'student (HSSV-U22) seat'],
  ['vé ghế thường', 'standard seat'],
  ['vé ghế VIP', 'VIP seat'],
  ['ghế thường', 'standard'],
  ['ghế VIP', 'VIP'],
  ['ghế đôi', 'couple seat'],
  ['Combo một người', 'Solo combo'],
  ['Combo hai người', 'Combo for two'],
  ['1 bắp và 1 nước', '1 popcorn and 1 drink'],
  ['1 bắp lớn và 2 nước', '1 large popcorn and 2 drinks'],
];

const VIETNAMESE_LETTER =
  /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const LATIN_TITLE = /^[\p{Script=Latin}\d\p{P}\p{S}\s]+$/u;
const ENGLISH_WORD =
  /^(i|is|are|was|do|does|did|of|at|for|with|this|that|these|there|what|whats|which|who|how|when|where|why|you|your|we|us|any|have|has|want|should|would|could|please|movies?|films|tonight|tomorrow|today|weekend|morning|afternoon|evening|showing|showtimes?|playing|seats?|tickets?|prices?|people|together|cheapest|compare|better|kids?|child|children|watch|see|recommend|suggest|similar|cancel|refund|left|available|cinemas|theaters?|feel|feeling|sad|tired|about|from|under|after|before|animated|coming|soon|much|many|old|suitable|between)$/;
const VIETNAMESE_WORD =
  /^(phim|gi|nao|khong|toi|nay|mai|cho|ve|ghe|suat|rap|nguoi|bao|nhieu|lich|chieu|sanh|voi|xem|co|duoc|gia|minh|con|canh|nhau|goi|dat|huy|muon|cuoi|tuan|sang|tre|em|be|nhat|re|hom)$/;
const ENGLISH_PHRASE =
  /\b((show|tell|give|help) me|how (much|many|long)|can i|i (want|need|m|am)|compare .+ (and|with|to|vs))\b/;
const MIN_ENGLISH_WORDS = 0.34;

export type Voice = {
  language: AssistantLanguage;
  say: <T = string>(vietnamese: T, english: T) => T;
  price: (amount: number) => string;
  day: (value: Date | string) => string;
  date: (value: Date | string) => string;
  duration: (minutes: number) => string;
  genre: (name: string) => string;
  item: (label: string) => string;
  join: (names: string[]) => string;
};

function joinWith(word: string, names: string[]) {
  return names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`;
}

function vietnameseGenre(name: string) {
  return name.replace(/^Phim /, '');
}

const VIETNAMESE: Voice = {
  language: 'vi',
  say: (vietnamese) => vietnamese,
  price: formatPrice,
  day: formatDayMonth,
  date: formatDate,
  duration: formatDuration,
  genre: vietnameseGenre,
  item: (label) => label,
  join: (names) => joinWith('và', names),
};

const ENGLISH: Voice = {
  language: 'en',
  say: (_vietnamese, english) => english,
  price: (amount) => `${ENGLISH_NUMBER.format(amount)}\u00a0VND`,
  day: (value) => ENGLISH_DAY.format(new Date(value)),
  date: (value) => ENGLISH_DATE.format(new Date(value)),
  duration: (minutes) => `${minutes} min`,
  genre: (name) => {
    const label = vietnameseGenre(name);
    return ENGLISH_GENRES[normalizeSearchText(label)] ?? label;
  },
  item: (label) => {
    const quantity = Number(label.match(/^\d+ /)?.[0] ?? 1);
    return ENGLISH_ITEMS.reduce(
      (value, [vietnamese, english]) =>
        value.replaceAll(
          vietnamese,
          quantity > 1 && / seat$/.test(english) ? `${english}s` : english,
        ),
      label,
    );
  },
  join: (names) => joinWith('and', names),
};

export function voiceOf(language: AssistantLanguage) {
  return language === 'en' ? ENGLISH : VIETNAMESE;
}

type TitledMovie = { title: string; originalTitle?: string | null };

export function englishTitle({ title, originalTitle }: TitledMovie) {
  return originalTitle && LATIN_TITLE.test(originalTitle)
    ? originalTitle
    : title;
}

function withoutNames(text: string, names: string[]) {
  return [...names]
    .sort((a, b) => b.length - a.length)
    .reduce(
      (value, name) =>
        value.replaceAll(name.normalize('NFC').toLowerCase(), ' '),
      text.normalize('NFC').toLowerCase(),
    );
}

export function languageOf(
  text: string,
  names: string[] = [],
): AssistantLanguage | null {
  const own = withoutNames(text, names);
  if (VIETNAMESE_LETTER.test(own)) return 'vi';
  const words = own.match(/[a-z]+/g) ?? [];
  if (ENGLISH_PHRASE.test(words.join(' '))) return 'en';
  const known = words.filter((word) => ENGLISH_WORD.test(word)).length;
  const plain = words.filter((word) => VIETNAMESE_WORD.test(word)).length;
  if (plain > known) return 'vi';
  return known > 0 && known >= words.length * MIN_ENGLISH_WORDS ? 'en' : null;
}

export function conversationLanguage(
  question: string,
  history: string[],
  names: string[] = [],
): AssistantLanguage | null {
  for (const text of [question, ...history.toReversed()]) {
    const language = languageOf(text, names);
    if (language) return language;
  }
  return null;
}
