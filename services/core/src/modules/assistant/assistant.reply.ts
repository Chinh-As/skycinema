import {
  ASSISTANT_REPLY_MAX,
  ASSISTANT_SUGGESTION_MAX,
  ASSISTANT_SUGGESTIONS_MAX,
  type AssistantLanguage,
} from '@skycinema/contracts';

const word = (pattern: string) =>
  new RegExp(`(?<![\\p{L}\\d])(?:${pattern})(?![\\p{L}\\d])`, 'iu');

const VIETNAMESE =
  /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i;
const NUMBER = /\d+/g;
const MIN_MARKED_WORDS = 0.3;

const FORBIDDEN = [
  /[*_#<>`@]|https?:|www\./i,
  /\d{1,2} ?(?::|h(?!\p{L})|g(?!\p{L})|giờ|am(?!\p{L})|pm(?!\p{L})|o'clock)/iu,
  /\d{1,2}\/\d{1,2}|(?<!\p{L})ngày \d/iu,
  /\d ?(?:k(?!\p{L})|đ(?!\p{L})|đồng|vnd|usd|%|\$)/iu,
  word('(?:trăm|nghìn|ngàn|triệu)(?: đồng)?'),
  word(
    '(?:một|hai|ba|bốn|năm|sáu|bảy|tám|chín|mười)(?: (?:một|hai|ba|bốn|lăm|sáu|bảy|tám|chín))? giờ',
  ),
  word('[PK]|T ?1[368]|nhãn|rated|age rating'),
  word(
    'khuyến mãi|khuyến mại|giảm giá|ưu đãi|miễn phí|quà tặng|tặng vé|voucher|discount|promotion|for free|free (?:tickets?|entry|seats?)',
  ),
  word(
    '(?:còn|hết|trống|đủ) (?:nhiều )?(?:vé|ghế|chỗ|suất)|(?:vé|ghế|chỗ) trống|sold out|(?:tickets?|seats?) (?:are )?(?:left|available)|available seats?',
  ),
  word(
    "(?:mây|để mây|mình) (?:sẽ |đã )?(?:đặt|giữ|hủy|thanh toán|hoàn tiền)|(?:đã|sẽ) (?:đặt|giữ|hủy|thanh toán|hoàn)|i(?:'ll| will| have) (?:book|reserve|hold|cancel|refund)",
  ),
];

type ReplyContext = {
  language: AssistantLanguage;
  titles: string[];
  customerText: string;
};

function withoutTitles(value: string, titles: string[]) {
  return [...titles]
    .sort((a, b) => b.length - a.length)
    .reduce(
      (text, title) => text.replaceAll(title.normalize('NFC'), ''),
      value.normalize('NFC'),
    );
}

export function questionLanguage(
  question: string,
  titles: string[],
  detected: AssistantLanguage,
): AssistantLanguage {
  return VIETNAMESE.test(withoutTitles(question, titles)) ? 'vi' : detected;
}

function isWrittenIn(language: AssistantLanguage, text: string) {
  const words = text.replace(/mây/gi, ' ').match(/\p{L}+/gu) ?? [];
  const marked = words.filter((word) => VIETNAMESE.test(word)).length;
  return language === 'vi'
    ? marked > 0 && marked >= words.length * MIN_MARKED_WORDS
    : marked === 0;
}

export function safeReply(
  value: string,
  { language, titles, customerText }: ReplyContext,
) {
  const reply = value.normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!reply || reply.length > ASSISTANT_REPLY_MAX) return null;

  const spoken = withoutTitles(reply, titles);
  if (!isWrittenIn(language, spoken)) return null;
  if (FORBIDDEN.some((pattern) => pattern.test(spoken))) return null;

  const customerNumbers = new Set(customerText.match(NUMBER));
  const numbers = spoken.match(NUMBER) ?? [];
  return numbers.every((number) => customerNumbers.has(number)) ? reply : null;
}

export function safeSuggestions(values: string[]) {
  const suggestions = values
    .map((value) => value.replace(/\s+/g, ' ').trim())
    .map((value) => value.charAt(0).toUpperCase() + value.slice(1))
    .filter((value) => value && value.length <= ASSISTANT_SUGGESTION_MAX);
  return [...new Set(suggestions)].slice(0, ASSISTANT_SUGGESTIONS_MAX);
}
