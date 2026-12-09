import { describe, expect, it } from 'vitest';
import { getPageItems } from '../../apps/web/src/components/ui/pagination';

describe('getPageItems', () => {
  it('lists every page when there are at most 7', () => {
    expect(getPageItems(1, 1)).toEqual([1]);
    expect(getPageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('collapses distant pages into gaps', () => {
    expect(getPageItems(10, 20)).toEqual([
      1,
      'gap-start',
      9,
      10,
      11,
      'gap-end',
      20,
    ]);
  });

  it('shows no gap next to the first or last page', () => {
    expect(getPageItems(2, 20)).toEqual([1, 2, 3, 'gap-end', 20]);
    expect(getPageItems(19, 20)).toEqual([1, 'gap-start', 18, 19, 20]);
  });
});
