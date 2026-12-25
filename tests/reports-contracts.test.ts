import {
  reportsExportQuerySchema,
  reportsSummaryQuerySchema,
  reportsSummaryResponseSchema,
} from '@skycinema/contracts';
import { describe, expect, it } from 'vitest';

const cinemaId = '00000000-0000-4000-8000-0000000000c1';

describe('reports contracts', () => {
  it('parses a summary query and defaults granularity to day', () => {
    const parsed = reportsSummaryQuerySchema.parse({
      from: '2026-12-01',
      to: '2026-12-20',
      cinemaId,
    });
    expect(parsed.granularity).toBe('day');
    expect(parsed.cinemaId).toBe(cinemaId);
  });

  it('rejects inverted, malformed, impossible dates and unknown keys', () => {
    const base = { from: '2026-12-01', to: '2026-12-20' };
    expect(() =>
      reportsSummaryQuerySchema.parse({ from: '2026-12-21', to: '2026-12-20' }),
    ).toThrow();
    expect(() =>
      reportsSummaryQuerySchema.parse({ ...base, from: '01/12/2026' }),
    ).toThrow();
    expect(() =>
      reportsSummaryQuerySchema.parse({ ...base, to: '2026-02-30' }),
    ).toThrow();
    expect(() =>
      reportsSummaryQuerySchema.parse({ ...base, granularity: 'week' }),
    ).toThrow();
    expect(() =>
      reportsSummaryQuerySchema.parse({ ...base, cinemaId: 'not-a-uuid' }),
    ).toThrow();
    expect(() =>
      reportsSummaryQuerySchema.parse({ ...base, extra: '1' }),
    ).toThrow();
  });

  it('uses the same optional film UUID for dashboard and CSV', () => {
    const range = { from: '2026-12-01', to: '2026-12-20', cinemaId };
    for (const schema of [
      reportsSummaryQuerySchema,
      reportsExportQuerySchema,
    ]) {
      expect(schema.parse({ ...range, movieId: cinemaId }).movieId).toBe(
        cinemaId,
      );
      expect(
        schema.safeParse({ ...range, movieId: 'not-a-uuid' }).success,
      ).toBe(false);
    }
  });

  it('validates the export query without granularity', () => {
    expect(
      reportsExportQuerySchema.parse({ from: '2026-12-01', to: '2026-12-01' }),
    ).toEqual({ from: '2026-12-01', to: '2026-12-01' });
    expect(() =>
      reportsExportQuerySchema.parse({
        from: '2026-12-01',
        to: '2026-12-02',
        granularity: 'day',
      }),
    ).toThrow();
  });

  it('validates the summary response with integer VND values', () => {
    const response = {
      data: {
        kpis: {
          revenueVnd: 1_500_000,
          ticketsSold: 12,
          occupancyRatePct: 43.5,
          comboRevenueVnd: 300_000,
          comboAttachRatePct: 25,
        },
        series: [
          {
            period: '2026-12-01',
            revenueVnd: 1_500_000,
            ticketsSold: 12,
            comboRevenueVnd: 300_000,
          },
        ],
        topMovies: [
          {
            movieId: 'm1',
            title: 'Phim A',
            revenueVnd: 1_500_000,
            ticketsSold: 12,
          },
        ],
        topCinemas: [
          { cinemaId, name: 'Rạp 1', revenueVnd: 1_500_000, ticketsSold: 12 },
        ],
      },
    };
    expect(reportsSummaryResponseSchema.parse(response)).toEqual(response);

    const fractional = structuredClone(response);
    fractional.data.kpis.revenueVnd = 1000.5;
    expect(() => reportsSummaryResponseSchema.parse(fractional)).toThrow();

    const overPercent = structuredClone(response);
    overPercent.data.kpis.occupancyRatePct = 101;
    expect(() => reportsSummaryResponseSchema.parse(overPercent)).toThrow();
  });
});
