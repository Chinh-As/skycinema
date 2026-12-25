// Read-only cross-check of the OPS-01 handover against a deployed Core or web proxy.
import assert from 'node:assert/strict';
import {
  bookingCombosResponseSchema,
  cinemaShowtimeLayoutResponseSchema,
  comboListSchema,
  scheduleListSchema,
  scheduleQuerySchema,
  showtimeSeatsResponseSchema,
} from '@skycinema/contracts';

const origin = new URL(process.argv[2] ?? 'http://localhost:8080');
assert(
  ['http:', 'https:'].includes(origin.protocol) &&
    !origin.username &&
    !origin.password,
  'Expected an HTTP(S) origin without credentials',
);
const date =
  process.argv[3] ??
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(Date.now() + 86_400_000);
const cinemaId = '00000000-0000-4000-8000-000000000401';
const movieId = '00000000-0000-4000-8000-000000000301';
const roomId = '00000000-0000-4000-8000-000000000506';
const filters = {
  cinemaId,
  movieId,
  date,
  format: '2D',
  fromTime: '19:00',
  toTime: '19:01',
};
scheduleQuerySchema.parse(filters);
async function get(path: string) {
  const response = await fetch(new URL('/api/v1/' + path, origin), {
    signal: AbortSignal.timeout(90000),
    redirect: 'error',
  });
  assert(response.ok, path + ' HTTP ' + response.status);
  assert(
    response.headers.get('content-type')?.includes('application/json'),
    'Check the /api rewrite for ' + path,
  );
  return response.json();
}
const schedules = scheduleListSchema.parse(
  await get('showtimes?' + new URLSearchParams(filters)),
);
const show = schedules.data.find((item) => item.roomId === roomId);
assert(
  show,
  'Missing 19:00 OPS-01 show for ' +
    date +
    '. Check seed 010 and its sales window.',
);
assert.equal(show.status, 'on_sale');
assert.equal(show.onlineBookingClosed, false);
assert.equal(show.cinemaId, cinemaId);
assert.equal(show.movieId, movieId);
assert.equal(show.format, '2D');
assert.equal(
  Date.parse(show.startsAtIso),
  Date.parse(date + 'T19:00:00+07:00'),
);
assert.equal(
  Date.parse(show.endsAtIso) - Date.parse(show.startsAtIso),
  show.durationMinutes * 60000,
);
assert.deepEqual(show.prices, { standard: 75000, vip: 95000, couple: 190000 });
const path = 'showtimes/' + show.id;
const layout = cinemaShowtimeLayoutResponseSchema.parse(
  await get(path + '/seat-layout'),
).data;
const live = showtimeSeatsResponseSchema.parse(await get(path + '/seats')).data;
assert.equal(live.layoutSource, 'cinemas_api');
assert.equal(live.onlineBookingClosed, false);
for (const data of [layout, live]) {
  for (const key of [
    'cinemaId',
    'movieId',
    'movieTitle',
    'roomName',
    'startsAtIso',
  ] as const)
    assert.equal(data[key], show[key], key);
  assert.equal(data.showtimeId, show.id);
  assert.equal(data.seats.length, 8);
}
const byCode = new Map(live.seats.map((s) => [s.code, s]));
assert.equal(byCode.size, 8);
const codes = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1-C2', 'C3-C4'];
assert.deepEqual(layout.seats.map((s) => s.code).sort(), codes);
let physical = 0,
  capacity = 0,
  sold = 0,
  available = 0;
for (const seat of layout.seats) {
  const match = byCode.get(seat.code);
  assert(match, seat.code);
  assert.equal(
    seat.type,
    seat.code.startsWith('A')
      ? 'standard'
      : seat.code.startsWith('B')
        ? 'vip'
        : 'couple',
  );
  assert.equal(seat.priceVnd, show.prices[seat.type], seat.code);
  assert.equal(seat.isAvailable, seat.code !== 'A2', seat.code);
  for (const key of [
    'id',
    'type',
    'seatCount',
    'priceVnd',
    'row',
    'col',
  ] as const)
    assert.equal(match[key], seat[key], seat.code + ' ' + key);
  assert.equal(match.status === 'unavailable', !seat.isAvailable, seat.code);
  physical += seat.seatCount;
  if (seat.isAvailable) capacity += seat.seatCount;
  if (match.status === 'sold') sold += match.seatCount;
  if (match.status === 'available') available += match.seatCount;
}
assert.equal(physical, 10);
assert.equal(capacity, 9);
assert.equal(show.capacityAtSale, capacity);
const catalog = comboListSchema.parse(
  await get('combos?cinemaId=' + cinemaId + '&pageSize=100'),
);
const booking = bookingCombosResponseSchema.parse(
  await get('bookings/combos?cinemaId=' + cinemaId),
).data;
assert.equal(booking.source, 'cinemas_api');
for (const [code, price] of Object.entries({ SOLO: 65000, DUO: 95000 })) {
  const item = catalog.data.find(
    (c) => c.code === code && c.cinemaId === cinemaId,
  );
  assert(item, code);
  assert.equal(item.priceVnd, price, code);
  const offer = booking.combos.find((c) => c.id === item.id && c.isActive);
  assert.equal(offer?.priceVnd, price, code + ' booking');
}
console.log(
  JSON.stringify(
    {
      origin: origin.origin,
      date,
      showtimeId: show.id,
      film: show.movieTitle,
      cinema: show.cinemaName,
      room: show.roomName,
      prices: show.prices,
      physical,
      capacity,
      sold,
      available,
      held: capacity - sold - available,
      seatPath: '/showtimes/' + show.id + '/seats',
    },
    null,
    2,
  ),
);
