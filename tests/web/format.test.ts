import { describe, expect, it } from 'vitest';
import {
  formatDate,
  formatDateKeyLabel,
  formatDayMonth,
  formatDuration,
  formatPrice,
  formatTime,
  toDateKey,
} from '../../apps/web/src/lib/format';

describe('format', () => {
  it('formats VND prices with a non-breaking space before đ', () => {
    expect(formatPrice(95000)).toBe('95.000 đ');
    expect(formatPrice(1250000)).toBe('1.250.000 đ');
  });

  it('formats dates and times in Asia/Ho_Chi_Minh', () => {
    const showtime = '2026-12-20T12:30:00Z';
    expect(formatDate(showtime)).toBe('20/12/2026');
    expect(formatDayMonth(showtime)).toBe('20/12');
    expect(formatTime(showtime)).toBe('19:30');
  });

  it('uses the Vietnam calendar day for date keys', () => {
    expect(toDateKey('2026-12-20T16:59:00Z')).toBe('2026-12-20');
    expect(toDateKey('2026-12-20T17:00:00Z')).toBe('2026-12-21');
  });

  it('labels a date key with a Vietnamese weekday', () => {
    expect(formatDateKeyLabel('2026-12-20')).toBe('CN 20/12');
    expect(formatDateKeyLabel('2026-12-21')).toBe('Thứ 2 21/12');
  });

  it('formats durations in minutes', () => {
    expect(formatDuration(125)).toBe('125 phút');
  });
});
