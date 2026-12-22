import {
  showtimeLayoutSchema,
  type SeatLayoutItem,
  type ShowtimeLayout,
} from '@skycinema/contracts';
import { BookingsError } from './bookings.errors';

export type LayoutSource = 'cinemas_api' | 'seeded_fallback';

export interface SeatLayoutProviderResult {
  layout: ShowtimeLayout;
  source: LayoutSource;
}

export interface SeatLayoutProvider {
  getShowtimeLayout(
    showtimeId: string,
  ): Promise<SeatLayoutProviderResult | null>;
}

const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const DEMO_CINEMA_ID = '00000000-0000-4000-8000-000000000401';

function buildStandardAuditoriumSeats(): SeatLayoutItem[] {
  const seats: SeatLayoutItem[] = [];

  for (const row of ROWS) {
    if (row === 'H') {
      const pairs = ['H1-H2', 'H3-H4', 'H5-H6', 'H7-H8'];
      pairs.forEach((code, idx) => {
        seats.push({
          id: `seat-${code}`,
          code,
          row,
          col: idx + 1,
          type: 'couple',
          priceVnd: 210_000,
          seatCount: 2,
          pairId: `pair-${code}`,
        });
      });
      continue;
    }

    const type = row === 'A' || row === 'B' || row === 'C' ? 'standard' : 'vip';
    const priceVnd = type === 'standard' ? 75_000 : 95_000;

    for (let col = 1; col <= 10; col += 1) {
      const code = `${row}${col}`;
      seats.push({
        id: `seat-${code}`,
        code,
        row,
        col,
        type,
        priceVnd,
        seatCount: 1,
      });
    }
  }

  return seats;
}

function futureShowtimeIso(daysAhead: number, hour: number, minute: number) {
  const target = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  const year = target.getUTCFullYear();
  const month = String(target.getUTCMonth() + 1).padStart(2, '0');
  const day = String(target.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+07:00`;
}

export class SeededSeatLayoutProvider implements SeatLayoutProvider {
  private readonly customLayouts = new Map<string, ShowtimeLayout>();

  constructor(customLayouts?: readonly ShowtimeLayout[]) {
    if (customLayouts) {
      for (const layout of customLayouts) {
        this.customLayouts.set(layout.showtimeId, layout);
      }
    }
  }

  async getShowtimeLayout(
    showtimeId: string,
  ): Promise<SeatLayoutProviderResult | null> {
    const custom = this.customLayouts.get(showtimeId);
    if (custom) {
      return { layout: custom, source: 'seeded_fallback' };
    }

    const seats = buildStandardAuditoriumSeats();

    if (showtimeId === 'demo-showtime-01') {
      return {
        source: 'seeded_fallback',
        layout: {
          showtimeId: 'demo-showtime-01',
          movieId: 'movie-dao-pho-piano',
          movieTitle: 'Đào, Phở và Piano',
          ageRating: 'T13',
          formatLabel: '2D Phụ đề',
          durationMinutes: 100,
          cinemaId: DEMO_CINEMA_ID,
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 03',
          startsAtIso: futureShowtimeIso(7, 19, 30),
          rows: [...ROWS],
          seats,
        },
      };
    }

    if (showtimeId === 'demo-showtime-02') {
      return {
        source: 'seeded_fallback',
        layout: {
          showtimeId: 'demo-showtime-02',
          movieId: 'movie-mai',
          movieTitle: 'Mai',
          ageRating: 'T18',
          formatLabel: '2D Tiếng Việt',
          durationMinutes: 131,
          cinemaId: DEMO_CINEMA_ID,
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 02',
          startsAtIso: futureShowtimeIso(7, 21, 45),
          rows: [...ROWS],
          seats,
        },
      };
    }

    if (showtimeId === 'demo-showtime-closed') {
      return {
        source: 'seeded_fallback',
        layout: {
          showtimeId: 'demo-showtime-closed',
          movieId: 'movie-dao-pho-piano',
          movieTitle: 'Đào, Phở và Piano',
          ageRating: 'T13',
          formatLabel: '2D Phụ đề',
          durationMinutes: 100,
          cinemaId: DEMO_CINEMA_ID,
          cinemaName: 'SkyCinema Nguyễn Trãi',
          roomName: 'Phòng 01',
          startsAtIso: new Date(Date.now() + 10 * 60_000).toISOString(),
          rows: [...ROWS],
          seats,
        },
      };
    }

    return null;
  }
}

export class CinemasApiSeatLayoutProvider implements SeatLayoutProvider {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(baseUrl: string, fetchFn: typeof fetch = fetch) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.fetchFn = fetchFn;
  }

  async getShowtimeLayout(
    showtimeId: string,
  ): Promise<SeatLayoutProviderResult | null> {
    const url = `${this.baseUrl}/api/v1/showtimes/${encodeURIComponent(showtimeId)}/seat-layout`;
    let response: Response;
    try {
      response = await this.fetchFn(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(3000),
      });
    } catch {
      throw new BookingsError(
        503,
        'UPSTREAM_CINEMAS_UNAVAILABLE',
        'Không thể kết nối dịch vụ sơ đồ phòng chiếu. Vui lòng thử lại.',
      );
    }

    if (response.status === 404) {
      return null;
    }

    if (!response.ok) {
      throw new BookingsError(
        503,
        'UPSTREAM_CINEMAS_UNAVAILABLE',
        'Dịch vụ sơ đồ phòng chiếu đang tạm gián đoạn. Vui lòng thử lại.',
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new BookingsError(
        503,
        'UPSTREAM_CINEMAS_UNAVAILABLE',
        'Dữ liệu sơ đồ phòng chiếu từ hệ thống rạp không hợp lệ.',
      );
    }

    const candidate =
      rawJson !== null &&
      typeof rawJson === 'object' &&
      'data' in (rawJson as Record<string, unknown>)
        ? (rawJson as Record<string, unknown>).data
        : rawJson;

    const parsed = showtimeLayoutSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new BookingsError(
        503,
        'UPSTREAM_CINEMAS_UNAVAILABLE',
        'Cấu trúc sơ đồ phòng chiếu không đúng chuẩn hợp đồng.',
      );
    }

    return {
      layout: parsed.data,
      source: 'cinemas_api',
    };
  }
}

export function createDefaultSeatLayoutProvider(
  cinemasApiBaseUrl?: string,
): SeatLayoutProvider {
  if (cinemasApiBaseUrl && cinemasApiBaseUrl.trim().length > 0) {
    return new CinemasApiSeatLayoutProvider(cinemasApiBaseUrl);
  }
  return new SeededSeatLayoutProvider();
}
