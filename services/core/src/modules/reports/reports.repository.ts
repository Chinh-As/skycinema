import type { Knex } from 'knex';
import type {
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
  granularity: ReportGranularity;
}

export interface ReportsRepository {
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
  alias: string,
  filter: { from: string; to: string; cinemaIds?: string[] },
): { sql: string; bindings: Knex.RawBinding[] } {
  const parts = [
    `b.status = 'confirmed'`,
    `b.confirmed_at >= (?::date::timestamp AT TIME ZONE '${REPORT_TZ}')`,
    `b.confirmed_at < ((?::date + INTERVAL '1 day')::timestamp AT TIME ZONE '${REPORT_TZ}')`,
  ];
  const bindings: Knex.RawBinding[] = [filter.from, filter.to];
  if (filter.cinemaIds && filter.cinemaIds.length > 0) {
    parts.push(`${alias}.cinema_id = ANY(?::uuid[])`);
    bindings.push(filter.cinemaIds);
  }
  return { sql: parts.join(' AND '), bindings };
}

export function createKnexReportsRepository(knex: Knex): ReportsRepository {
  return {
    async getSummary(filter): Promise<ReportsSummaryResponse['data']> {
      if (filter.cinemaIds && filter.cinemaIds.length === 0) {
        return {
          kpis: {
            revenueVnd: 0,
            ticketsSold: 0,
            occupancyRatePct: 0,
            comboRevenueVnd: 0,
            comboAttachRatePct: 0,
          },
          series: [],
          topMovies: [],
          topCinemas: [],
        };
      }

      const scope = buildScopeClause('rs', filter);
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

      const capBindings: Knex.RawBinding[] = [filter.from, filter.to];
      let capCinemaSql = '';
      if (filter.cinemaIds && filter.cinemaIds.length > 0) {
        capCinemaSql = 'AND rs.cinema_id = ANY(?::uuid[])';
        capBindings.push(filter.cinemaIds);
      }
      const capRes = await knex.raw<{
        rows: Array<{ total_capacity: string; occupied_seats: string }>;
      }>(
        `
        SELECT COALESCE(SUM(rs.capacity_at_sale), 0)::text AS total_capacity,
               COALESCE(SUM(occupied.seat_units), 0)::text AS occupied_seats
        FROM cinema_report_showtimes rs
        -- Aggregate per screening so each capacity contributes exactly once.
        CROSS JOIN LATERAL (
          SELECT SUM(bs.seat_count) AS seat_units
          FROM bookings b
          JOIN booking_seats bs ON bs.booking_id = b.id AND bs.is_active
          WHERE b.showtime_id = rs.showtime_id::text AND b.status = 'confirmed'
        ) occupied
        WHERE rs.capacity_at_sale IS NOT NULL
          AND rs.status IN ('on_sale', 'started', 'completed')
          AND rs.starts_at >= (?::date::timestamp AT TIME ZONE '${REPORT_TZ}')
          AND rs.starts_at < ((?::date + INTERVAL '1 day')::timestamp AT TIME ZONE '${REPORT_TZ}')
          ${capCinemaSql}
        `,
        capBindings,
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
      const scope = buildScopeClause('rs', filter);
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
