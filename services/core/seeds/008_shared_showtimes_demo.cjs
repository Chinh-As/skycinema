const DAYS_AHEAD = 7;
const MIN_LEAD_MS = 30 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const SLOTS = ['09:30', '13:30', '18:00', '22:15'];

const demoId = (suffix) =>
  `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;

const CINEMAS = [
  {
    id: demoId(402),
    code: 'DEMO-THU-DUC',
    name: 'SkyCinema Thủ Đức',
    address: 'Địa chỉ mẫu, TP. Thủ Đức, TP. Hồ Chí Minh',
  },
  {
    id: demoId(403),
    code: 'DEMO-DA-NANG',
    name: 'SkyCinema Đà Nẵng',
    address: 'Địa chỉ mẫu, quận Hải Châu, Đà Nẵng',
  },
];

const ROOMS = [
  {
    n: 2,
    cinema: 402,
    code: 'ROOM-01',
    name: 'Phòng 01',
    formats: ['2D', '3D'],
  },
  { n: 3, cinema: 402, code: 'IMAX-01', name: 'Phòng IMAX', formats: ['IMAX'] },
  { n: 4, cinema: 403, code: 'ROOM-01', name: 'Phòng 01', formats: ['2D'] },
  {
    n: 5,
    cinema: 403,
    code: 'ROOM-02',
    name: 'Phòng 02',
    formats: ['3D', '2D'],
  },
];
const roomId = (n) => demoId(500 + n);

const SEAT_ROWS = [
  { row: 'A', type: 'standard' },
  { row: 'B', type: 'standard' },
  { row: 'C', type: 'standard' },
  { row: 'D', type: 'vip' },
  { row: 'E', type: 'vip' },
  { row: 'F', type: 'couple' },
];

const PRICES = {
  '2D': { standard: 75_000, vip: 95_000, couple: 210_000 },
  '3D': { standard: 95_000, vip: 115_000, couple: 250_000 },
  IMAX: { standard: 120_000, vip: 150_000, couple: 320_000 },
};

const MOVIE_IDS = Array.from({ length: 10 }, (_, index) => demoId(301 + index));

const dateKey = (time) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    time,
  );

function seatsOf(room) {
  return SEAT_ROWS.flatMap(({ row, type }) =>
    Array.from({ length: type === 'couple' ? 4 : 8 }, (_, index) => ({
      code:
        type === 'couple'
          ? `${row}${index * 2 + 1}-${row}${index * 2 + 2}`
          : `${row}${index + 1}`,
      row_label: row,
      column_number: index + 1,
      seat_type: type,
    })),
  ).map((seat, index) => ({
    ...seat,
    id: demoId(6_00_000 + room.n * 1_000 + index + 1),
    room_id: roomId(room.n),
  }));
}

function buildShowtimes(movies, now) {
  const rows = [];
  for (let offset = 0; offset <= DAYS_AHEAD; offset += 1) {
    const date = dateKey(now + offset * DAY_MS);
    const dayNumber = Date.parse(date) / DAY_MS;
    const released = movies.filter((movie) => movie.release_date <= date);
    if (released.length === 0) continue;
    ROOMS.forEach((room, roomIndex) =>
      SLOTS.forEach((slot, slotIndex) => {
        const startsAt = new Date(`${date}T${slot}:00+07:00`);
        if (startsAt.getTime() < now + MIN_LEAD_MS) return;
        const turn = dayNumber + roomIndex * SLOTS.length + slotIndex;
        const movie = released[turn % released.length];
        rows.push({
          id: demoId(
            `8${date.slice(2).replaceAll('-', '')}${room.n}${slotIndex + 1}`,
          ),
          room_id: roomId(room.n),
          movie_id: movie.id,
          format: room.formats[slotIndex % room.formats.length],
          status: 'on_sale',
          starts_at: startsAt,
          ends_at: new Date(
            startsAt.getTime() + movie.duration_minutes * 60_000,
          ),
        });
      }),
    );
  }
  return rows;
}

exports.seed = async function (knex) {
  await knex.transaction(async (trx) => {
    await trx('cinemas').insert(CINEMAS).onConflict().ignore();
    const cinemaIds = await trx('cinemas')
      .whereIn(
        'id',
        CINEMAS.map((cinema) => cinema.id),
      )
      .pluck('id');
    const rooms = ROOMS.filter((room) =>
      cinemaIds.includes(demoId(room.cinema)),
    );
    if (rooms.length === 0) return;

    const newRooms = await trx('rooms')
      .insert(
        rooms.map((room) => ({
          id: roomId(room.n),
          cinema_id: demoId(room.cinema),
          code: room.code,
          name: room.name,
        })),
      )
      .onConflict()
      .ignore()
      .returning('id');
    const newRoomIds = new Set(newRooms.map((room) => room.id));
    const newSeats = rooms
      .filter((room) => newRoomIds.has(roomId(room.n)))
      .flatMap(seatsOf);
    if (newSeats.length > 0) await trx('seats').insert(newSeats);

    const openRoomIds = await trx('rooms as r')
      .join('cinemas as c', 'c.id', 'r.cinema_id')
      .whereIn(
        'r.id',
        ROOMS.map((room) => roomId(room.n)),
      )
      .where({ 'r.is_active': true, 'c.is_active': true })
      .whereExists(
        trx('seats').select(trx.raw('1')).whereRaw('seats.room_id = r.id'),
      )
      .pluck('r.id');
    const movies = await trx('movies')
      .whereIn('id', MOVIE_IDS)
      .where('status', 'active')
      .orderBy('id')
      .select(
        'id',
        'duration_minutes',
        trx.raw(`to_char(release_date, 'YYYY-MM-DD') as release_date`),
      );
    const showtimes = buildShowtimes(movies, Date.now()).filter((showtime) =>
      openRoomIds.includes(showtime.room_id),
    );
    if (showtimes.length === 0) return;

    const inserted = await trx('showtimes')
      .insert(showtimes)
      .onConflict()
      .ignore()
      .returning(['id', 'format']);
    const prices = inserted.flatMap((showtime) =>
      Object.entries(PRICES[showtime.format]).map(([seatType, price]) => ({
        showtime_id: showtime.id,
        seat_type: seatType,
        price_vnd: price,
      })),
    );
    if (prices.length > 0) await trx('price_rules').insert(prices);
  });
};
