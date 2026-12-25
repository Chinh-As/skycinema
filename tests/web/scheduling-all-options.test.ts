import { describe, expect, it, vi } from 'vitest';
import { allOptions } from '../../apps/web/src/features/cinemas/api/scheduling-api';

type Page = { data: number[]; pagination: { pageSize: number; total: number } };

describe('allOptions', () => {
  it('makes a single call for a single-page response', async () => {
    const load = vi.fn(async (): Promise<Page> => ({
      data: [1, 2, 3],
      pagination: { pageSize: 100, total: 3 },
    }));
    await expect(allOptions(load)).resolves.toEqual([1, 2, 3]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(1);
  });

  it('fetches remaining pages concurrently and preserves page order', async () => {
    const calls: number[] = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const load = vi.fn(async (page: number): Promise<Page> => {
      calls.push(page);
      if (page === 1) {
        return {
          data: [1, 2],
          pagination: { pageSize: 2, total: 8 },
        };
      }
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 0));
      inFlight -= 1;
      return {
        data: [page * 10, page * 10 + 1],
        pagination: { pageSize: 2, total: 8 },
      };
    });
    const result = await allOptions(load);
    expect(calls).toEqual([1, 2, 3, 4]);
    expect(maxInFlight).toBe(3);
    expect(result).toEqual([1, 2, 20, 21, 30, 31, 40, 41]);
  });

  it('terminates after page 1 when pageSize is 0', async () => {
    const load = vi.fn(async (): Promise<Page> => ({
      data: [1, 2],
      pagination: { pageSize: 0, total: 100 },
    }));
    await expect(allOptions(load)).resolves.toEqual([1, 2]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('caps pagination at 20 pages for huge totals', async () => {
    const load = vi.fn(async (page: number): Promise<Page> => ({
      data: [page],
      pagination: { pageSize: 100, total: 1_000_000 },
    }));
    const result = await allOptions(load);
    expect(load).toHaveBeenCalledTimes(20);
    expect(result).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
  });
});
