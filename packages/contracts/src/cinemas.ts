import { z } from 'zod';

const id = z.uuid();
const code = z
  .string()
  .trim()
  .max(32)
  .regex(/^[A-Z0-9]+(-[A-Z0-9]+)*$/);
const name = z.string().trim().min(1).max(120);
const address = z.string().trim().min(1).max(255);
const cinemaFields = { code, name, address, isActive: z.boolean() };
const roomFields = { code, name, isActive: z.boolean() };
const timestampFields = {
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const cinemaParamsSchema = z.object({ cinemaId: id });
export const cinemaRoomParamsSchema = cinemaParamsSchema.extend({ roomId: id });

function queryInteger(max: number) {
  return z.preprocess(
    (value) =>
      typeof value === 'string' && /^[1-9][0-9]*$/.test(value)
        ? Number(value)
        : value,
    z.number().int().min(1).max(max),
  );
}

export const cinemasListQuerySchema = z.strictObject({
  page: queryInteger(1_000_000).default(1),
  pageSize: queryInteger(100).default(20),
});
const paginationSchema = z.object({
  page: z.number().int().positive(),
  pageSize: z.number().int().min(1).max(100),
  total: z.number().int().nonnegative(),
});

const nonEmptyPatch = (value: object) => Object.keys(value).length > 0;
export const createCinemaSchema = z
  .strictObject(cinemaFields)
  .partial({ isActive: true });
export const updateCinemaSchema = createCinemaSchema
  .partial()
  .refine(nonEmptyPatch);
export const createCinemaRoomSchema = z
  .strictObject(roomFields)
  .partial({ isActive: true });
export const updateCinemaRoomSchema = createCinemaRoomSchema
  .partial()
  .refine(nonEmptyPatch);

const cinemaSchema = z.object({ id, ...cinemaFields, ...timestampFields });
const cinemaRoomSchema = z.object({
  id,
  cinemaId: id,
  ...roomFields,
  ...timestampFields,
});
export const cinemaResponseSchema = z.object({ data: cinemaSchema });
export const cinemaRoomResponseSchema = z.object({ data: cinemaRoomSchema });
export const cinemasListResponseSchema = z.object({
  data: z.array(cinemaSchema),
  pagination: paginationSchema,
});
export const cinemaRoomsListResponseSchema = z.object({
  data: z.array(cinemaRoomSchema),
  pagination: paginationSchema,
});

const seatLocation = {
  isAvailable: z.boolean(),
  id,
  code,
  row: z.string().regex(/^[A-Z]{1,3}$/),
  col: z.number().int().min(1).max(100),
};
const physicalSeatSchema = z.discriminatedUnion('type', [
  z.object({
    ...seatLocation,
    type: z.enum(['standard', 'vip']),
    seatCount: z.literal(1),
  }),
  z.object({
    ...seatLocation,
    type: z.literal('couple'),
    seatCount: z.literal(2),
    pairId: id,
  }),
]);
export const MAX_LAYOUT_SEATS = 1000;
export const saveRoomSeatsSchema = z.strictObject({
  confirmPublishedChanges: z.boolean().optional(),
  version: z.int().nonnegative(),
  seats: z
    .array(
      z.strictObject({
        isAvailable: z.boolean().optional(),
        row: seatLocation.row,
        col: seatLocation.col,
        type: z.enum(['standard', 'vip', 'couple']),
      }),
    )
    .min(1)
    .max(MAX_LAYOUT_SEATS)
    .refine(
      (seats) =>
        new Set(seats.map((s) => s.row + ':' + s.col)).size === seats.length,
      'Vị trí ghế bị trùng',
    ),
});
export type SaveRoomSeats = z.infer<typeof saveRoomSeatsSchema>;
export type SeatPosition = SaveRoomSeats['seats'][number];

// Columns are selectable units. A couple occupies one column and has two ticket numbers.
export function numberRoomSeats(seats: SeatPosition[]) {
  const last = new Map<string, number>();
  return [...seats]
    .sort(
      (a, b) =>
        a.row.length - b.row.length ||
        a.row.localeCompare(b.row) ||
        a.col - b.col,
    )
    .map((seat) => {
      const n = (last.get(seat.row) ?? 0) + 1;
      const pair = seat.type === 'couple';
      last.set(seat.row, pair ? n + 1 : n);
      return {
        ...seat,
        code: seat.row + n + (pair ? '-' + seat.row + (n + 1) : ''),
      };
    });
}

export const cinemaRoomSeatsResponseSchema = z.object({
  data: z.object({
    cinemaId: id,
    roomId: id,
    version: z.int().nonnegative(),
    locked: z.boolean(),
    maintenanceOnly: z.boolean(),
    capacity: z.number().int().nonnegative(),
    sellableCapacity: z.number().int().nonnegative(),
    rows: z.array(seatLocation.row),
    seats: z.array(physicalSeatSchema),
  }),
});

export const cinemaShowtimeLayoutParamsSchema = z.object({
  showtimeId: id.refine((value) => value === value.toLowerCase()),
});

const priceVnd = z.number().int().nonnegative();
const pricedSeatSchema = z.discriminatedUnion('type', [
  physicalSeatSchema.options[0].extend({
    priceVnd,
    studentPriceVnd: priceVnd.optional(),
  }),
  physicalSeatSchema.options[1].extend({
    priceVnd,
    studentPriceVnd: priceVnd.optional(),
  }),
]);

export const cinemaShowtimeLayoutResponseSchema = z.object({
  data: z.object({
    showtimeId: id,
    movieId: id,
    movieTitle: z.string().min(1),
    ageRating: z.string().min(1),
    formatLabel: z.string().min(1),
    durationMinutes: z.number().int().positive(),
    cinemaId: id,
    cinemaName: name,
    roomName: name,
    startsAtIso: z.iso.datetime(),
    rows: z.array(seatLocation.row).min(1),
    seats: z.array(pricedSeatSchema).min(1),
  }),
});

export type CinemasListQuery = z.infer<typeof cinemasListQuerySchema>;
export type CreateCinema = z.infer<typeof createCinemaSchema>;
export type UpdateCinema = z.infer<typeof updateCinemaSchema>;
export type CreateCinemaRoom = z.infer<typeof createCinemaRoomSchema>;
export type UpdateCinemaRoom = z.infer<typeof updateCinemaRoomSchema>;
export type Cinema = z.infer<typeof cinemaSchema>;
export type CinemaRoom = z.infer<typeof cinemaRoomSchema>;
export type CinemaRoomSeats = z.infer<
  typeof cinemaRoomSeatsResponseSchema
>['data'];
export type PhysicalSeat = z.infer<typeof physicalSeatSchema>;
export type CinemaShowtimeLayout = z.infer<
  typeof cinemaShowtimeLayoutResponseSchema
>['data'];
