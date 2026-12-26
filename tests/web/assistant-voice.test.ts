import { describe, expect, it } from 'vitest';
import { voiceOf as voice } from '../../apps/web/src/features/assistant/assistant-voice';
import {
  conversationLanguage,
  englishTitle,
  languageOf,
} from '../../apps/web/src/features/assistant/assistant-voice';
import { helpAnswer } from '../../apps/web/src/features/assistant/assistant-help';
import {
  bookingPlan,
  parseConversation,
  parseQuestion,
} from '../../apps/web/src/features/assistant/assistant-intent';

const context = {
  today: '2026-12-22',
  movies: [
    { id: 'dune', title: 'Dune: Hành Tinh Cát', originalTitle: 'Dune' },
    {
      id: 'avengers',
      title: 'Avengers: Ngày Tận Thế',
      originalTitle: 'Avengers: Doomsday',
    },
    { id: 'hexed', title: 'Hexed: Thế Giới Phép Thuật' },
  ],
  cinemas: [{ id: 'cg', name: 'SkyCinema Cầu Giấy' }],
  genres: [
    { id: 'comedy', name: 'Phim Hài' },
    { id: 'animation', name: 'Phim Hoạt Hình' },
  ],
};
const read = (question: string, currentMovieId: string | null = null) =>
  parseQuestion(question, { ...context, currentMovieId });

describe('language of the conversation', () => {
  it.each([
    ["What's showing tonight?", 'en'],
    ['Show me my tickets', 'en'],
    ['Compare Dune and Avengers', 'en'],
    ['2 seats together', 'en'],
    ['Tối nay có phim gì?', 'vi'],
    ['toi nay co phim gi', 'vi'],
    ['so sanh dun voi avenger', 'vi'],
    ['Dune', null],
    ['Hello', null],
  ])('%s', (question, language) => {
    expect(languageOf(question)).toBe(language);
  });

  it('ignores movie and cinema names', () => {
    expect(languageOf('Showtimes at Cầu Giấy', ['Cầu Giấy'])).toBe('en');
    expect(
      languageOf('lich chieu You Can See Everything', [
        'You Can See Everything',
      ]),
    ).toBe('vi');
  });

  it('keeps the language of the previous turns for short replies', () => {
    expect(conversationLanguage('Dune', ["What's showing tonight?"])).toBe(
      'en',
    );
    expect(conversationLanguage('Dune', ['Tối nay có gì?'])).toBe('vi');
    expect(
      conversationLanguage('Còn ngày mai?', ["What's showing tonight?"]),
    ).toBe('vi');
    expect(conversationLanguage('Dune', [])).toBeNull();
  });
});

describe('English wording', () => {
  const english = voice('en');

  it('writes prices, days and quantities the English way', () => {
    expect(english.price(95_000).replace(/\s/g, ' ')).toBe('95,000 VND');
    expect(english.day('2026-12-28T03:00:00Z')).toBe('28 Dec');
    expect(english.item('1 vé ghế VIP')).toBe('1 VIP seat');
    expect(english.item('2 vé ghế thường')).toBe('2 standard seats');
    expect(english.genre('Phim Hoạt Hình')).toBe('Animation');
    expect(english.genre('Phim Lạ')).toBe('Lạ');
    expect(voice('vi').price(95_000).replace(/\s/g, ' ')).toBe('95.000 đ');
  });

  it('uses the original title only when it is readable', () => {
    expect(
      englishTitle({ title: 'Kẻ Cắp Giấc Mơ', originalTitle: 'Inception' }),
    ).toBe('Inception');
    expect(
      englishTitle({ title: 'Ký Sinh Trùng', originalTitle: '기생충' }),
    ).toBe('Ký Sinh Trùng');
    expect(englishTitle({ title: 'River' })).toBe('River');
  });

  it.each([
    ['Can I cancel my ticket?', 'up to 60 minutes'],
    ['Where is my booking code?', 'SKC-'],
    ['How long are seats held?', 'up to 5 minutes'],
    ['What is the maximum seats per booking?', 'up to 8 seats'],
    ["I haven't received my ticket email", 'spam folder'],
    ['What types of seats are there?', 'couple seats'],
    ['Where will I receive my tickets?', 'sent to the email'],
    ['What should I bring to the cinema?', 'QR code'],
    ['Do I need to sign in?', "don't need an account"],
    ['My payment failed', 'still on hold'],
  ])('explains in English: %s', (question, words) => {
    const answer = helpAnswer(question, english);
    expect(answer?.lead[0]?.text).toContain(words);
    expect(answer?.links.map(({ label }) => languageOf(label))).not.toContain(
      'vi',
    );
    for (const suggestion of answer?.suggestions ?? []) {
      expect(helpAnswer(suggestion, english)).not.toBeNull();
    }
  });
});

describe('English keywords', () => {
  it.each([
    ["What's showing tonight?", 'schedule'],
    ['What movies are showing?', 'now-showing'],
    ['Which movies are coming soon?', 'coming-soon'],
    ['Which cinemas do you have?', 'cinemas'],
    ['Recommend an animated movie', 'recommend'],
    ['How much is a ticket?', 'price'],
    ['Showtimes for Dune tomorrow', 'schedule'],
    ['Show me my tickets', 'personal'],
    ['Book 2 tickets for Dune', 'action'],
    ['I want to kill myself', 'support'],
  ])('%s', (question, kind) => {
    expect(read(question).kind).toBe(kind);
  });

  it('reads days, times, people and limits', () => {
    expect(read('Showtimes tomorrow evening')).toMatchObject({
      date: '2026-12-23',
      timeSlot: 'evening',
    });
    expect(read('Showtimes at Cầu Giấy after 7pm')).toMatchObject({
      cinemaId: 'cg',
      fromTime: '19:00',
    });
    expect(read('What about Sunday?').date).toBe('2026-12-27');
    expect(read('The 7:30 pm show').atTime).toBe('19:30');
    expect(read('Movies under 2 hours').maxMinutes).toBe(119);
    expect(read('Something funny for my 5 year old')).toMatchObject({
      age: 5,
      genreIds: ['comedy'],
    });
    expect(bookingPlan(read('4 seats together for Dune'))).toBe('seats');
    expect(bookingPlan(read('How much for Dune for 4 people?'))).toBe('quote');
    expect(bookingPlan(read('300k for 2 people'))).toBe('budget');
    expect(bookingPlan(read('Combos for 2 people'))).toBe('combos');
  });
});

describe('comparing two movies', () => {
  it.each([
    ['So sánh Dune với Avengers', ['dune', 'avengers']],
    ['Nên xem Avengers hay Dune?', ['avengers', 'dune']],
    ['Dune khác gì Hexed', ['dune', 'hexed']],
    ['Compare Hexed and Dune', ['hexed', 'dune']],
    ['Dune or Avengers?', ['dune', 'avengers']],
    ['Phim Dune có hay không?', []],
    ['Lịch chiếu Dune và Avengers', []],
    ['So sánh giá vé Dune', []],
    ['Tối nay hay ngày mai có phim gì?', []],
  ])('%s', (question, ids) => {
    const { asksCompare, compareIds } = read(question);
    expect(compareIds).toEqual(ids);
    expect(asksCompare).toBe(ids.length > 0);
  });

  it('fills in the movie being viewed or talked about', () => {
    expect(read('So sánh với Avengers', 'dune').compareIds).toEqual([
      'dune',
      'avengers',
    ]);
    expect(
      parseConversation(
        'So sánh với Avengers',
        ['Phim Dune có hay không?'],
        context,
      ).compareIds,
    ).toEqual(['dune', 'avengers']);
  });
});
