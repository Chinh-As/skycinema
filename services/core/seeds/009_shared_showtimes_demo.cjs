const DAYS_AHEAD = 7;
const MIN_LEAD_MS = 30 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const SLOTS = [
  { time: '08:00', maxMinutes: 120 },
  { time: '14:00', maxMinutes: 195 },
  { time: '17:15', maxMinutes: 135 },
  { time: '22:15', maxMinutes: 585 },
];
const FORMATS = ['2D', '3D', 'IMAX'];

const demoId = (suffix) =>
  `00000000-0000-4000-8000-${String(suffix).padStart(12, '0')}`;

const ROOMS = [
  { number: 501, cinemaCode: 'DEMO-CINEMA' },
  { number: 502, cinemaCode: 'SKY-DN' },
  { number: 503, cinemaCode: 'SKY-DN' },
  { number: 504, cinemaCode: 'SKY-HN' },
  { number: 505, cinemaCode: 'SKY-HN' },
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

function buildShowtimes(rooms, movies, now) {
  const rows = [];
  for (let offset = 0; offset <= DAYS_AHEAD; offset += 1) {
    const date = dateKey(now + offset * DAY_MS);
    const dayNumber = Date.parse(date) / DAY_MS;
    const released = movies.filter((movie) => movie.release_date <= date);
    if (released.length === 0) continue;
    for (const room of rooms) {
      const roomIndex = ROOMS.indexOf(room);
      SLOTS.forEach(({ time, maxMinutes }, slotIndex) => {
        const startsAt = new Date(`${date}T${time}:00+07:00`);
        if (startsAt.getTime() < now + MIN_LEAD_MS) return;
        const fitting = released.filter(
          (movie) => movie.duration_minutes <= maxMinutes,
        );
        if (fitting.length === 0) return;
        const turn = dayNumber + roomIndex * SLOTS.length + slotIndex;
        const movie = fitting[turn % fitting.length];
        rows.push({
          id: demoId(
            `8${date.slice(2).replaceAll('-', '')}${roomIndex + 1}${slotIndex + 1}`,
          ),
          room_id: demoId(room.number),
          movie_id: movie.id,
          format: FORMATS[(roomIndex + slotIndex) % FORMATS.length],
          status: 'on_sale',
          starts_at: startsAt,
          ends_at: new Date(
            startsAt.getTime() + movie.duration_minutes * 60_000,
          ),
        });
      });
    }
  }
  return rows;
}

exports.seed = async function (knex) {
  await knex.transaction(async (trx) => {
    const openRooms = await trx('rooms as r')
      .join('cinemas as c', 'c.id', 'r.cinema_id')
      .whereIn(
        'r.id',
        ROOMS.map((room) => demoId(room.number)),
      )
      .where({ 'r.is_active': true, 'c.is_active': true })
      .whereExists(
        trx('seats')
          .select(trx.raw('1'))
          .whereRaw('seats.room_id = r.id')
          .where('seats.is_available', true),
      )
      .orderBy('r.id')
      .forUpdate('r')
      .select('r.id', 'c.code');
    const rooms = ROOMS.filter((room) =>
      openRooms.some(
        ({ id, code }) =>
          id === demoId(room.number) && code === room.cinemaCode,
      ),
    );
    const movies = await trx('movies')
      .whereIn('id', MOVIE_IDS)
      .where('status', 'active')
      .orderBy('id')
      .select(
        'id',
        'duration_minutes',
        trx.raw(`to_char(release_date, 'YYYY-MM-DD') as release_date`),
      );
    const showtimes = buildShowtimes(rooms, movies, Date.now());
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
