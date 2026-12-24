import type {
  BookingRecord,
  ComboItem,
} from '../features/bookings/bookings-logic';
import type {
  SeatItem,
  SeatStatus,
  ShowtimeSeatMapData,
} from '../features/bookings/seat-map-logic';

export interface DemoShowtimeOption {
  showtimeId: string;
  label: string;
  roomName: string;
  timeLabel: string;
}

export const DEMO_SHOWTIME_OPTIONS: readonly DemoShowtimeOption[] = [
  {
    showtimeId: 'demo-showtime-01',
    label: 'SkyCinema Nguyễn Trãi · 19:30',
    roomName: 'Phòng 03',
    timeLabel: '20/12/2026 · 19:30',
  },
  {
    showtimeId: 'demo-showtime-02',
    label: 'SkyCinema Nguyễn Trãi · 21:45',
    roomName: 'Phòng 02',
    timeLabel: '20/12/2026 · 21:45',
  },
  {
    showtimeId: 'demo-showtime-closed',
    label: 'SkyCinema Nguyễn Trãi · Sắp chiếu (< 15 phút)',
    roomName: 'Phòng 01',
    timeLabel: 'Ngừng bán online',
  },
];

const ROWS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function buildShowtimeSeats(
  soldCodes: readonly string[],
  heldCodes: readonly string[],
): SeatItem[] {
  const soldSet = new Set(soldCodes);
  const heldSet = new Set(heldCodes);
  const seats: SeatItem[] = [];

  for (const row of ROWS) {
    if (row === 'H') {
      const pairs = ['H1-H2', 'H3-H4', 'H5-H6', 'H7-H8'];
      pairs.forEach((code, idx) => {
        const status: SeatStatus = soldSet.has(code)
          ? 'sold'
          : heldSet.has(code)
            ? 'held_by_other'
            : 'available';
        seats.push({
          id: `seat-${code}`,
          code,
          row,
          col: idx + 1,
          type: 'couple',
          status,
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
      const status: SeatStatus = soldSet.has(code)
        ? 'sold'
        : heldSet.has(code)
          ? 'held_by_other'
          : 'available';
      seats.push({
        id: `seat-${code}`,
        code,
        row,
        col,
        type,
        status,
        priceVnd,
        seatCount: 1,
      });
    }
  }

  return seats;
}

export function getMockShowtimeSeatMap(
  showtimeId: string,
): ShowtimeSeatMapData | null {
  if (showtimeId === 'demo-showtime-01') {
    return {
      showtimeId: 'demo-showtime-01',
      movieId: 'demo-movie-01',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D Phụ đề · 100 phút',
      durationMinutes: 100,
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 03',
      startsAtIso: '2026-12-20T19:30:00+07:00',
      rows: [...ROWS],
      seats: buildShowtimeSeats(
        ['E3', 'E4', 'F5', 'F6', 'B5', 'B6'],
        ['D4', 'D5'],
      ),
      demoMode: true,
    };
  }

  if (showtimeId === 'demo-showtime-02') {
    return {
      showtimeId: 'demo-showtime-02',
      movieId: 'demo-movie-01',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D Phụ đề · 100 phút',
      durationMinutes: 100,
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 02',
      startsAtIso: '2026-12-20T21:45:00+07:00',
      rows: [...ROWS],
      seats: buildShowtimeSeats(['D5', 'D6', 'H5-H6'], ['E7', 'E8']),
      demoMode: true,
    };
  }

  if (showtimeId === 'demo-showtime-closed') {
    return {
      showtimeId: 'demo-showtime-closed',
      movieId: 'demo-movie-01',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D Phụ đề · 100 phút',
      durationMinutes: 100,
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 01',
      startsAtIso: new Date(Date.now() + 5 * 60_000).toISOString(),
      rows: [...ROWS],
      seats: buildShowtimeSeats(['C4', 'C5'], ['D3']),
      demoMode: true,
    };
  }

  return null;
}

export const DEMO_COMBOS: readonly ComboItem[] = [
  {
    id: 'demo-combo-01',
    name: 'Combo Đôi Sky',
    description: '1 Bắp rang bơ lớn + 2 Nước ngọt lớn',
    priceVnd: 145_000,
    quantity: 0,
  },
  {
    id: 'demo-combo-02',
    name: 'Combo Đơn',
    description: '1 Bắp rang bơ vừa + 1 Nước ngọt vừa',
    priceVnd: 85_000,
    quantity: 0,
  },
  {
    id: 'demo-combo-03',
    name: 'Nước suối đóng chai 500ml',
    description: 'Nước khoáng tinh khiết ướp lạnh',
    priceVnd: 25_000,
    quantity: 0,
  },
];

export const DEMO_CINEMAS = [
  { cinemaId: 'demo-cinema-01', name: 'SkyCinema Nguyễn Trãi' },
  { cinemaId: 'demo-cinema-02', name: 'SkyCinema Quận 1' },
  { cinemaId: 'demo-cinema-03', name: 'SkyCinema Gò Vấp' },
] as const;

export function createInitialDemoBookings(): BookingRecord[] {
  const now = Date.now();
  return [
    {
      bookingId: 'demo-booking-01',
      bookingCode: 'SKC-20261220-8F2K',
      ticketCode: 'TK-9A4F-7C2E',
      showtimeId: 'demo-showtime-01',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D Phụ đề · 100 phút',
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 03',
      startsAtIso: '2026-12-20T19:30:00+07:00',
      customerNameMasked: 'Nguyễn *** Thái',
      customerEmailMasked: 'kh***@skycinema.vn',
      customerEmailNormalized: 'khachhang@skycinema.vn',
      seats: [
        { code: 'E5', type: 'vip', priceVnd: 95_000, seatCount: 1 },
        { code: 'E6', type: 'vip', priceVnd: 95_000, seatCount: 1 },
        { code: 'H3-H4', type: 'couple', priceVnd: 210_000, seatCount: 2 },
      ],
      combos: DEMO_COMBOS[0] ? [{ ...DEMO_COMBOS[0], quantity: 1 }] : [],
      seatsSubtotalVnd: 400_000,
      combosSubtotalVnd: 145_000,
      totalVnd: 545_000,
      status: 'confirmed',
      checkInStatus: 'not_checked_in',
      checkedInAtIso: null,
      checkedInBy: null,
      holdExpiresAtIso: null,
      createdAtIso: '2026-12-18T10:15:00+07:00',
      statusHistory: [
        { label: 'Giữ ghế (5 phút)', atIso: '2026-12-18T10:15:00+07:00' },
        {
          label: 'Tạo đơn & chọn combo',
          atIso: '2026-12-18T10:16:12+07:00',
        },
        {
          label: 'Thanh toán giả lập thành công & phát hành vé',
          atIso: '2026-12-18T10:17:04+07:00',
        },
      ],
      demoMode: true,
    },
    {
      bookingId: 'demo-booking-02',
      bookingCode: 'SKC-20261221-3M9P',
      ticketCode: null,
      showtimeId: 'demo-showtime-02',
      movieTitle: 'Mai',
      ageRating: 'T18',
      formatLabel: '2D Phụ đề · 131 phút',
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 02',
      startsAtIso: '2026-12-21T20:15:00+07:00',
      customerNameMasked: 'Nguyễn *** Thái',
      customerEmailMasked: 'kh***@skycinema.vn',
      customerEmailNormalized: 'khachhang@skycinema.vn',
      seats: [
        { code: 'C4', type: 'standard', priceVnd: 75_000, seatCount: 1 },
        { code: 'C5', type: 'standard', priceVnd: 75_000, seatCount: 1 },
      ],
      combos: [],
      seatsSubtotalVnd: 150_000,
      combosSubtotalVnd: 0,
      totalVnd: 150_000,
      status: 'pending_payment',
      checkInStatus: 'not_checked_in',
      checkedInAtIso: null,
      checkedInBy: null,
      holdExpiresAtIso: new Date(now + 3 * 60_000 + 45_000).toISOString(),
      createdAtIso: new Date(now - 75_000).toISOString(),
      statusHistory: [
        {
          label: 'Giữ ghế (5 phút)',
          atIso: new Date(now - 75_000).toISOString(),
        },
        {
          label: 'Chờ thanh toán giả lập',
          atIso: new Date(now - 45_000).toISOString(),
        },
      ],
      demoMode: true,
    },
    {
      bookingId: 'demo-booking-03',
      bookingCode: 'SKC-20261215-7K1Q',
      ticketCode: null,
      showtimeId: 'demo-showtime-01',
      movieTitle: 'Lật Mặt 7: Một Điều Ước',
      ageRating: 'K',
      formatLabel: '2D Phụ đề · 138 phút',
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 01',
      startsAtIso: '2026-12-15T18:00:00+07:00',
      customerNameMasked: 'Phạm *** An',
      customerEmailMasked: 'ph***@skycinema.vn',
      customerEmailNormalized: 'phaman@skycinema.vn',
      seats: [
        { code: 'D6', type: 'vip', priceVnd: 95_000, seatCount: 1 },
        { code: 'D7', type: 'vip', priceVnd: 95_000, seatCount: 1 },
      ],
      combos: [],
      seatsSubtotalVnd: 190_000,
      combosSubtotalVnd: 0,
      totalVnd: 190_000,
      status: 'cancelled',
      checkInStatus: 'not_checked_in',
      checkedInAtIso: null,
      checkedInBy: null,
      holdExpiresAtIso: null,
      createdAtIso: '2026-12-14T14:10:00+07:00',
      statusHistory: [
        {
          label: 'Thanh toán giả lập thành công',
          atIso: '2026-12-14T14:12:00+07:00',
        },
        {
          label: 'Đã hủy & hoàn tiền giả lập toàn bộ',
          atIso: '2026-12-14T16:30:00+07:00',
        },
      ],
      demoMode: true,
    },
    {
      bookingId: 'demo-booking-04',
      bookingCode: 'SKC-20261214-2B8X',
      ticketCode: null,
      showtimeId: 'demo-showtime-01',
      movieTitle: 'Địa Đạo: Mặt Trời Trong Bóng Tối',
      ageRating: 'T16',
      formatLabel: '2D Phụ đề · 128 phút',
      cinemaId: 'demo-cinema-03',
      cinemaName: 'SkyCinema Gò Vấp',
      roomName: 'Phòng 04',
      startsAtIso: '2026-12-14T21:00:00+07:00',
      customerNameMasked: 'Võ *** Nam',
      customerEmailMasked: 'vo***@skycinema.vn',
      customerEmailNormalized: 'vonam@skycinema.vn',
      seats: [
        { code: 'F3', type: 'vip', priceVnd: 95_000, seatCount: 1 },
        { code: 'F4', type: 'vip', priceVnd: 95_000, seatCount: 1 },
      ],
      combos: [],
      seatsSubtotalVnd: 190_000,
      combosSubtotalVnd: 0,
      totalVnd: 190_000,
      status: 'expired',
      checkInStatus: 'not_checked_in',
      checkedInAtIso: null,
      checkedInBy: null,
      holdExpiresAtIso: '2026-12-14T11:05:00+07:00',
      createdAtIso: '2026-12-14T11:00:00+07:00',
      statusHistory: [
        { label: 'Giữ ghế (5 phút)', atIso: '2026-12-14T11:00:00+07:00' },
        {
          label: 'Hết hạn giữ ghế — giải phóng tự động',
          atIso: '2026-12-14T11:05:00+07:00',
        },
      ],
      demoMode: true,
    },
    {
      bookingId: 'demo-booking-05',
      bookingCode: 'SKC-20261220-4Q8W',
      ticketCode: 'TK-3B7D-1K9M',
      showtimeId: 'demo-showtime-01',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D Phụ đề · 100 phút',
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 03',
      startsAtIso: '2026-12-20T19:30:00+07:00',
      customerNameMasked: 'Trần *** Lan',
      customerEmailMasked: 'tr***@skycinema.vn',
      customerEmailNormalized: 'tranlan@skycinema.vn',
      seats: [
        { code: 'E3', type: 'vip', priceVnd: 95_000, seatCount: 1 },
        { code: 'E4', type: 'vip', priceVnd: 95_000, seatCount: 1 },
      ],
      combos: [],
      seatsSubtotalVnd: 190_000,
      combosSubtotalVnd: 0,
      totalVnd: 190_000,
      status: 'confirmed',
      checkInStatus: 'checked_in',
      checkedInAtIso: '2026-12-20T19:12:00+07:00',
      checkedInBy: 'Nhân viên quầy 01',
      holdExpiresAtIso: null,
      createdAtIso: '2026-12-19T09:20:00+07:00',
      statusHistory: [
        {
          label: 'Đã xác nhận & phát hành vé',
          atIso: '2026-12-19T09:22:00+07:00',
        },
        {
          label: 'Đã check-in tại quầy 01',
          atIso: '2026-12-20T19:12:00+07:00',
        },
      ],
      demoMode: true,
    },
    {
      bookingId: 'demo-booking-06',
      bookingCode: 'SKC-20261220-7H1K',
      ticketCode: 'TK-8H1K-2M4P',
      showtimeId: 'demo-showtime-02',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D Phụ đề · 100 phút',
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 02',
      startsAtIso: '2026-12-20T21:45:00+07:00',
      customerNameMasked: 'Lê *** Hoa',
      customerEmailMasked: 'le***@skycinema.vn',
      customerEmailNormalized: 'lehoa@skycinema.vn',
      seats: [
        { code: 'D5', type: 'vip', priceVnd: 95_000, seatCount: 1 },
        { code: 'D6', type: 'vip', priceVnd: 95_000, seatCount: 1 },
      ],
      combos: [],
      seatsSubtotalVnd: 190_000,
      combosSubtotalVnd: 0,
      totalVnd: 190_000,
      status: 'confirmed',
      checkInStatus: 'not_checked_in',
      checkedInAtIso: null,
      checkedInBy: null,
      holdExpiresAtIso: null,
      createdAtIso: '2026-12-19T11:00:00+07:00',
      statusHistory: [
        {
          label: 'Đã xác nhận & phát hành vé',
          atIso: '2026-12-19T11:03:00+07:00',
        },
      ],
      demoMode: true,
    },
    {
      bookingId: 'demo-booking-07',
      bookingCode: 'SKC-20261220-5P9Q',
      ticketCode: 'TK-5P9Q-4L2N',
      showtimeId: 'demo-showtime-q1',
      movieTitle: 'Mai',
      ageRating: 'T18',
      formatLabel: '2D Phụ đề · 131 phút',
      cinemaId: 'demo-cinema-02',
      cinemaName: 'SkyCinema Quận 1',
      roomName: 'Phòng 02',
      startsAtIso: '2026-12-20T20:15:00+07:00',
      customerNameMasked: 'Đỗ *** Minh',
      customerEmailMasked: 'do***@skycinema.vn',
      customerEmailNormalized: 'dominh@skycinema.vn',
      seats: [
        { code: 'B2', type: 'standard', priceVnd: 75_000, seatCount: 1 },
        { code: 'B3', type: 'standard', priceVnd: 75_000, seatCount: 1 },
      ],
      combos: [],
      seatsSubtotalVnd: 150_000,
      combosSubtotalVnd: 0,
      totalVnd: 150_000,
      status: 'confirmed',
      checkInStatus: 'not_checked_in',
      checkedInAtIso: null,
      checkedInBy: null,
      holdExpiresAtIso: null,
      createdAtIso: '2026-12-19T15:00:00+07:00',
      statusHistory: [
        {
          label: 'Đã xác nhận & phát hành vé',
          atIso: '2026-12-19T15:02:00+07:00',
        },
      ],
      demoMode: true,
    },
    {
      bookingId: 'demo-booking-08',
      bookingCode: 'SKC-20261220-6M2Q',
      ticketCode: 'TK-6M2Q-8P4R',
      showtimeId: 'demo-showtime-01',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D Phụ đề · 100 phút',
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 03',
      startsAtIso: '2026-12-20T19:30:00+07:00',
      customerNameMasked: 'Hoàng *** Dũng',
      customerEmailMasked: 'ho***@skycinema.vn',
      customerEmailNormalized: 'hoangdung@skycinema.vn',
      seats: [
        { code: 'F5', type: 'vip', priceVnd: 95_000, seatCount: 1 },
        { code: 'F6', type: 'vip', priceVnd: 95_000, seatCount: 1 },
      ],
      combos: [],
      seatsSubtotalVnd: 190_000,
      combosSubtotalVnd: 0,
      totalVnd: 190_000,
      status: 'confirmed',
      checkInStatus: 'checked_in',
      checkedInAtIso: '2026-12-20T19:15:00+07:00',
      checkedInBy: 'Nhân viên quầy 01',
      holdExpiresAtIso: null,
      createdAtIso: '2026-12-19T16:10:00+07:00',
      statusHistory: [
        {
          label: 'Đã xác nhận & phát hành vé',
          atIso: '2026-12-19T16:12:00+07:00',
        },
        {
          label: 'Đã check-in tại quầy 01',
          atIso: '2026-12-20T19:15:00+07:00',
        },
      ],
      demoMode: true,
    },
    {
      bookingId: 'demo-booking-09',
      bookingCode: 'SKC-20261220-1C5N',
      ticketCode: 'TK-1C5N-4V7W',
      showtimeId: 'demo-showtime-01',
      movieTitle: 'Đào, Phở và Piano',
      ageRating: 'T13',
      formatLabel: '2D Phụ đề · 100 phút',
      cinemaId: 'demo-cinema-01',
      cinemaName: 'SkyCinema Nguyễn Trãi',
      roomName: 'Phòng 03',
      startsAtIso: '2026-12-20T19:30:00+07:00',
      customerNameMasked: 'Bùi *** Hạnh',
      customerEmailMasked: 'bu***@skycinema.vn',
      customerEmailNormalized: 'buihanh@skycinema.vn',
      seats: [
        { code: 'C1', type: 'standard', priceVnd: 75_000, seatCount: 1 },
        { code: 'C2', type: 'standard', priceVnd: 75_000, seatCount: 1 },
      ],
      combos: [],
      seatsSubtotalVnd: 150_000,
      combosSubtotalVnd: 0,
      totalVnd: 150_000,
      status: 'confirmed',
      checkInStatus: 'not_checked_in',
      checkedInAtIso: null,
      checkedInBy: null,
      holdExpiresAtIso: null,
      createdAtIso: '2026-12-19T17:00:00+07:00',
      statusHistory: [
        {
          label: 'Đã xác nhận & phát hành vé',
          atIso: '2026-12-19T17:02:00+07:00',
        },
      ],
      demoMode: true,
    },
  ];
}
