import type { Knex } from 'knex';
import type {
  ReportFiltersResponse,
  ReportGranularity,
  ReportSeriesPoint,
  ReportTopCinema,
  ReportTopMovie,
  ReportsSummaryResponse,
} from '@skycinema/contracts';

export interface ReportFilter {
  from: string;
  to: string;
  cinemaIds?: string[];
  movieId?: string;
  granularity: ReportGranularity;
}

export interface ReportsRepository {
  getFilters(cinemaIds?: string[]): Promise<ReportFiltersResponse['data']>;
  getSummary(filter: ReportFilter): Promise<ReportsSummaryResponse['data']>;
  getExportRows(filter: Omit<ReportFilter, 'granularity'>): Promise<
    Array<{
      period: string;
      cinemaName: string;
      movieTitle: string;
      bookingsCount: number;
      ticketsSold: number;
      comboRevenueVnd: number;
      revenueVnd: number;
    }>
  >;
}

const REPORT_TZ = 'Asia/Ho_Chi_Minh';

function buildScopeClause(
  filter: Omit<ReportFilter, 'granularity'>,
  by: 'sale' | 'screening',
): { sql: string; bindings: Knex.RawBinding[] } {
  const date = by === 'sale' ? 'b.confirmed_at' : 'rs.starts_at';
  const parts = [
    by === 'sale'
      ? "b.status = 'confirmed'"
      : "rs.status IN ('on_sale','started','completed') AND rs.capacity_at_sale IS NOT NULL",
    `${date} >= (?::date::timestamp AT TIME ZONE '${REPORT_TZ}')`,
    `${date} < ((?::date + INTERVAL '1 day')::timestamp AT TIME ZONE '${REPORT_TZ}')`,
  ];
  const bindings: Knex.RawBinding[] = [filter.from, filter.to];
  if (filter.cinemaIds) {
    parts.push('rs.cinema_id = ANY(?::uuid[])');
    bindings.push(filter.cinemaIds);
  }
  if (filter.movieId) {
    parts.push('rs.movie_id = ?::uuid');
    bindings.push(filter.movieId);
  }
  return { sql: parts.join(' AND '), bindings };
}

export function createKnexReportsRepository(knex: Knex): ReportsRepository {
  return {
    async getFilters(cinemaIds) {
      if (cinemaIds?.length === 0) return { cinemas: [], movies: [] };
      const cinemas = knex('cinemas')
        .select({ cinemaId: 'id', name: 'name' })
        .orderBy(['name', 'id']);
      const movies = knex('cinema_report_showtimes')
        .distinct('movie_id as movieId', 'movie_title as title')
        .whereIn('status', ['on_sale', 'started', 'completed'])
        .orderBy(['movie_title', 'movie_id']);
      if (cinemaIds) {
        cinemas.whereIn('id', cinemaIds);
        movies.whereIn('cinema_id', cinemaIds);
      }
      return { cinemas: await cinemas, movies: await movies };
    },
    async getSummary(filter): Promise<ReportsSummaryResponse['data']> {
      if (filter.cinemaIds && filter.cinemaIds.length === 0) {
        return {
          kpis: {
            revenueVnd: 0,
            ticketsSold: 0,
            occupancyRatePct: 0,
            occupiedSeats: 0,
            totalCapacity: 0,
            comboRevenueVnd: 0,
            comboAttachRatePct: 0,
          },
          series: [],
          topMovies: [],
          topCinemas: [],
        };
      }

      const scope = buildScopeClause(filter, 'sale');
      const periodFormat =
        filter.granularity === 'month' ? 'YYYY-MM' : 'YYYY-MM-DD';

      const kpiRes = await knex.raw<{
        rows: Array<{
          revenue_vnd: string;
          combo_revenue_vnd: string;
          bookings_count: string;
          combo_bookings_count: string;
          tickets_sold: string;
        }>;
      }>(
        `
        WITH scoped_bookings AS (
          SELECT b.id, b.total_vnd, b.combos_subtotal_vnd,
                 COALESCE((SELECT SUM(bs.seat_count) FROM booking_seats bs WHERE bs.booking_id = b.id), 0) AS seat_units
          FROM bookings b
          JOIN cinema_report_showtimes rs ON rs.showtime_id::text = b.showtime_id
          WHERE ${scope.sql}
        )
        SELECT
          COALESCE(SUM(total_vnd)::bigint, 0)::text AS revenue_vnd,
          COALESCE(SUM(combos_subtotal_vnd)::bigint, 0)::text AS combo_revenue_vnd,
          COUNT(*)::text AS bookings_count,
          COUNT(*) FILTER (WHERE combos_subtotal_vnd > 0)::text AS combo_bookings_count,
          COALESCE(SUM(seat_units)::bigint, 0)::text AS tickets_sold
        FROM scoped_bookings
        `,
        scope.bindings,
      );

      // Count the seats and the frozen capacity of the same screenings, including advance sales.
      const screenings = buildScopeClause(filter, 'screening');
      const capRes = await knex.raw<{
        rows: Array<{ total_capacity: string; occupied_seats: string }>;
      }>(
        `
        WITH scoped_shows AS (
          SELECT rs.showtime_id::text AS id, rs.capacity_at_sale
          FROM cinema_report_showtimes rs
          WHERE ${screenings.sql}
        )
        SELECT
          COALESCE((SELECT SUM(capacity_at_sale) FROM scoped_shows), 0)::text AS total_capacity,
          COALESCE((SELECT SUM(bs.seat_count)
            FROM scoped_shows s
            JOIN bookings b ON b.showtime_id = s.id AND b.status = 'confirmed'
            JOIN booking_seats bs ON bs.booking_id = b.id), 0)::text AS occupied_seats
        `,
        screenings.bindings,
      );

      const k = kpiRes.rows[0];
      const revenueVnd = Number(k?.revenue_vnd ?? 0);
      const comboRevenueVnd = Number(k?.combo_revenue_vnd ?? 0);
      const bookingsCount = Number(k?.bookings_count ?? 0);
      const comboBookingsCount = Number(k?.combo_bookings_count ?? 0);
      const ticketsSold = Number(k?.tickets_sold ?? 0);
      const totalCapacity = Number(capRes.rows[0]?.total_capacity ?? 0);
      const occupiedSeats = Number(capRes.rows[0]?.occupied_seats ?? 0);
      const occupancyRatePct =
        totalCapacity > 0
          ? Math.min(
              100,
              Math.round((occupiedSeats / totalCapacity) * 1000) / 10,
            )
          : 0;
      const comboAttachRatePct =
        bookingsCount > 0
          ? Math.min(
              100,
              Math.round((comboBookingsCount / bookingsCount) * 1000) / 10,
            )
          : 0;

      const seriesRes = await knex.raw<{
        rows: Array<{
          period: string;
          revenue_vnd: string;
          combo_revenue_vnd: string;
          tickets_sold: string;
        }>;
      }>(
        `
        SELECT
          TO_CHAR(b.confirmed_at AT TIME ZONE '${REPORT_TZ}', '${periodFormat}') AS period,
          COALESCE(SUM(b.total_vnd)::bigint, 0)::text AS revenue_vnd,
          COALESCE(SUM(b.combos_subtotal_vnd)::bigint, 0)::text AS combo_revenue_vnd,
          COALESCE(SUM((SELECT COALESCE(SUM(bs.seat_count), 0) FROM booking_seats bs WHERE bs.booking_id = b.id))::bigint, 0)::text AS tickets_sold
        FROM bookings b
        JOIN cinema_report_showtimes rs ON rs.showtime_id::text = b.showtime_id
        WHERE ${scope.sql}
        GROUP BY 1
        ORDER BY 1 ASC
        `,
        scope.bindings,
      );

      const topMoviesRes = await knex.raw<{
        rows: Array<{
          movie_id: string;
          movie_title: string;
          revenue_vnd: string;
          tickets_sold: string;
        }>;
      }>(
        `
        SELECT
          rs.movie_id::text AS movie_id,
          rs.movie_title,
          COALESCE(SUM(b.total_vnd)::bigint, 0)::text AS revenue_vnd,
          COALESCE(SUM((SELECT COALESCE(SUM(bs.seat_count), 0) FROM booking_seats bs WHERE bs.booking_id = b.id))::bigint, 0)::text AS tickets_sold
        FROM bookings b
        JOIN cinema_report_showtimes rs ON rs.showtime_id::text = b.showtime_id
        WHERE ${scope.sql}
        GROUP BY rs.movie_id, rs.movie_title
        ORDER BY SUM(b.total_vnd) DESC
        LIMIT 10
        `,
        scope.bindings,
      );

      const topCinemasRes = await knex.raw<{
        rows: Array<{
          cinema_id: string;
          cinema_name: string;
          revenue_vnd: string;
          tickets_sold: string;
        }>;
      }>(
        `
        SELECT
          rs.cinema_id::text AS cinema_id,
          rs.cinema_name,
          COALESCE(SUM(b.total_vnd)::bigint, 0)::text AS revenue_vnd,
          COALESCE(SUM((SELECT COALESCE(SUM(bs.seat_count), 0) FROM booking_seats bs WHERE bs.booking_id = b.id))::bigint, 0)::text AS tickets_sold
        FROM bookings b
        JOIN cinema_report_showtimes rs ON rs.showtime_id::text = b.showtime_id
        WHERE ${scope.sql}
        GROUP BY rs.cinema_id, rs.cinema_name
        ORDER BY SUM(b.total_vnd) DESC
        LIMIT 10
        `,
        scope.bindings,
      );

      const series: ReportSeriesPoint[] = seriesRes.rows.map((r) => ({
        period: r.period,
        revenueVnd: Number(r.revenue_vnd),
        comboRevenueVnd: Number(r.combo_revenue_vnd),
        ticketsSold: Number(r.tickets_sold),
      }));
      const topMovies: ReportTopMovie[] = topMoviesRes.rows.map((r) => ({
        movieId: r.movie_id,
        title: r.movie_title,
        revenueVnd: Number(r.revenue_vnd),
        ticketsSold: Number(r.tickets_sold),
      }));
      const topCinemas: ReportTopCinema[] = topCinemasRes.rows.map((r) => ({
        cinemaId: r.cinema_id,
        name: r.cinema_name,
        revenueVnd: Number(r.revenue_vnd),
        ticketsSold: Number(r.tickets_sold),
      }));

      return {
        kpis: {
          revenueVnd,
          ticketsSold,
          occupancyRatePct,
          occupiedSeats,
          totalCapacity,
          comboRevenueVnd,
          comboAttachRatePct,
        },
        series,
        topMovies,
        topCinemas,
      };
    },

    async getExportRows(filter) {
      if (filter.cinemaIds && filter.cinemaIds.length === 0) return [];
      const scope = buildScopeClause(filter, 'sale');
      const res = await knex.raw<{
        rows: Array<{
          period: string;
          cinema_name: string;
          movie_title: string;
          bookings_count: string;
          tickets_sold: string;
          combo_revenue_vnd: string;
          revenue_vnd: string;
        }>;
      }>(
        `
        SELECT
          TO_CHAR(b.confirmed_at AT TIME ZONE '${REPORT_TZ}', 'YYYY-MM-DD') AS period,
          rs.cinema_name,
          rs.movie_title,
          COUNT(*)::text AS bookings_count,
          COALESCE(SUM((SELECT COALESCE(SUM(bs.seat_count), 0) FROM booking_seats bs WHERE bs.booking_id = b.id))::bigint, 0)::text AS tickets_sold,
          COALESCE(SUM(b.combos_subtotal_vnd)::bigint, 0)::text AS combo_revenue_vnd,
          COALESCE(SUM(b.total_vnd)::bigint, 0)::text AS revenue_vnd
        FROM bookings b
        JOIN cinema_report_showtimes rs ON rs.showtime_id::text = b.showtime_id
        WHERE ${scope.sql}
        GROUP BY 1, 2, 3
        ORDER BY 1 ASC, 2 ASC, 3 ASC
        `,
        scope.bindings,
      );
      return res.rows.map((r) => ({
        period: r.period,
        cinemaName: r.cinema_name,
        movieTitle: r.movie_title,
        bookingsCount: Number(r.bookings_count),
        ticketsSold: Number(r.tickets_sold),
        comboRevenueVnd: Number(r.combo_revenue_vnd),
        revenueVnd: Number(r.revenue_vnd),
      }));
    },
  };
}
