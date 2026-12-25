import type {
  ReportsExportQuery,
  ReportsSummaryQuery,
} from '@skycinema/contracts';
import type { AuthenticatedUser } from '../auth';
import type { ReportsRepository } from './reports.repository';

export class ReportsHttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

function resolveCinemaScope(
  auth: AuthenticatedUser,
  requestedCinemaId?: string,
): string[] | undefined {
  if (auth.role === 'admin') {
    return requestedCinemaId ? [requestedCinemaId] : undefined;
  }
  if (auth.role !== 'manager') {
    throw new ReportsHttpError(
      403,
      'FORBIDDEN',
      'Bạn không có quyền truy cập báo cáo doanh thu.',
    );
  }
  if (requestedCinemaId) {
    if (!auth.cinemaIds.includes(requestedCinemaId)) {
      throw new ReportsHttpError(
        403,
        'FORBIDDEN',
        'Bạn không có quyền xem báo cáo của cụm rạp này.',
      );
    }
    return [requestedCinemaId];
  }
  return [...auth.cinemaIds];
}

function escapeCsvCell(value: string | number): string {
  const s = String(value);
  // Mitigate CSV formula injection in spreadsheet clients.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function createReportsService(repo: ReportsRepository) {
  return {
    async getFilters(auth: AuthenticatedUser) {
      return repo.getFilters(resolveCinemaScope(auth));
    },

    async getSummary(auth: AuthenticatedUser, query: ReportsSummaryQuery) {
      const cinemaIds = resolveCinemaScope(auth, query.cinemaId);
      return repo.getSummary({
        from: query.from,
        to: query.to,
        granularity: query.granularity,
        movieId: query.movieId,
        cinemaIds,
      });
    },

    async exportCsv(auth: AuthenticatedUser, query: ReportsExportQuery) {
      const cinemaIds = resolveCinemaScope(auth, query.cinemaId);
      const rows = await repo.getExportRows({
        from: query.from,
        to: query.to,
        movieId: query.movieId,
        cinemaIds,
      });
      const header = [
        'Ngày',
        'Cụm rạp',
        'Phim',
        'Số đơn',
        'Số vé',
        'Doanh thu combo (VND)',
        'Tổng doanh thu (VND)',
      ].join(',');
      const body = rows.map((r) =>
        [
          escapeCsvCell(r.period),
          escapeCsvCell(r.cinemaName),
          escapeCsvCell(r.movieTitle),
          r.bookingsCount,
          r.ticketsSold,
          r.comboRevenueVnd,
          r.revenueVnd,
        ].join(','),
      );
      return `\uFEFF${[header, ...body].join('\r\n')}\r\n`;
    },
  };
}
