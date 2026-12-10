import type { Cinema, CinemaRoom, PhysicalSeat } from '@skycinema/contracts';
import { mockResponse } from '../../../lib/mock-response';
import {
  CINEMA_PAGE_SIZE,
  CinemaAdminError,
  type CinemaAdminApi,
} from './cinemas-api';

const DEMO_CINEMA_ID = '00000000-0000-4000-8000-000000000401';
const DEMO_ROOM_ID = '00000000-0000-4000-8000-000000000501';
const demoTimestamp = '2026-12-05T07:00:00.000Z';
const cinemas: Cinema[] = [
  {
    id: DEMO_CINEMA_ID,
    code: 'DEMO-CINEMA',
    name: 'SkyCinema Nguyễn Trãi',
    address: 'Địa chỉ mẫu, đường Nguyễn Trãi, TP. Hồ Chí Minh',
    isActive: true,
    createdAt: demoTimestamp,
    updatedAt: demoTimestamp,
  },
];
const rooms: CinemaRoom[] = [
  {
    id: DEMO_ROOM_ID,
    cinemaId: DEMO_CINEMA_ID,
    code: 'ROOM-01',
    name: 'Phòng 01',
    isActive: true,
    createdAt: demoTimestamp,
    updatedAt: demoTimestamp,
  },
];
const demoSeats: PhysicalSeat[] = [
  ['A1', 'A2', 'A3'],
  ['B1', 'B2', 'B3'],
  ['C1-C2', 'C3-C4'],
]
  .flat()
  .map((code, index): PhysicalSeat => {
    const id = `00000000-0000-4000-8000-0000000006${String(index + 1).padStart(2, '0')}`;
    const seat = { id, code, row: code[0], col: (index % 3) + 1 };
    return index >= 6
      ? { ...seat, type: 'couple', seatCount: 2, pairId: id }
      : { ...seat, type: index < 3 ? 'standard' : 'vip', seatCount: 1 };
  });

function findCinema(id: string) {
  const match = cinemas.find((cinema) => cinema.id === id);
  if (!match) throw new CinemaAdminError('Không tìm thấy rạp', 404);
  return match;
}

function findRoom(cinemaId: string, id: string) {
  const match = rooms.find(
    (room) => room.cinemaId === cinemaId && room.id === id,
  );
  if (!match) throw new CinemaAdminError('Không tìm thấy phòng chiếu', 404);
  return match;
}

export function findPreviewRoomCinema(roomId: string) {
  return rooms.find((room) => room.id === roomId)?.cinemaId;
}

function pageOf<T extends { code: string }>(records: T[], page: number) {
  const offset = (page - 1) * CINEMA_PAGE_SIZE;
  return {
    data: records
      .toSorted((a, b) => a.code.localeCompare(b.code))
      .slice(offset, offset + CINEMA_PAGE_SIZE),
    pagination: { page, pageSize: CINEMA_PAGE_SIZE, total: records.length },
  };
}

function saveRecord<T extends Cinema | CinemaRoom>(
  collection: T[],
  previous: T | undefined,
  updated: T,
  conflict: (record: T) => boolean,
) {
  if (
    collection.some(
      (record) =>
        record.id !== updated.id &&
        record.code === updated.code &&
        conflict(record),
    )
  ) {
    throw new CinemaAdminError('Mã đã được sử dụng', 409);
  }
  if (previous) collection[collection.indexOf(previous)] = updated;
  else collection.push(updated);
  return updated;
}

function recordMetadata(previous?: Cinema | CinemaRoom) {
  const now = new Date().toISOString();
  return {
    id: previous?.id ?? crypto.randomUUID(),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  };
}

export const previewCinemaApi: CinemaAdminApi = {
  listCinemas: (page) => mockResponse(() => pageOf(cinemas, page)),
  getCinema: (id) => mockResponse(() => findCinema(id)),
  saveCinema: (input, id) =>
    mockResponse(() => {
      const previous = id ? findCinema(id) : undefined;
      return saveRecord(
        cinemas,
        previous,
        {
          ...input,
          ...recordMetadata(previous),
          isActive: input.isActive ?? previous?.isActive ?? true,
        },
        () => true,
      );
    }),
  listRooms: (cinemaId, page) =>
    mockResponse(() => {
      findCinema(cinemaId);
      return pageOf(
        rooms.filter((room) => room.cinemaId === cinemaId),
        page,
      );
    }),
  getRoom: (cinemaId, id) => mockResponse(() => findRoom(cinemaId, id)),
  saveRoom: (cinemaId, input, id) =>
    mockResponse(() => {
      findCinema(cinemaId);
      const previous = id ? findRoom(cinemaId, id) : undefined;
      return saveRecord(
        rooms,
        previous,
        {
          ...input,
          ...recordMetadata(previous),
          cinemaId,
          isActive: input.isActive ?? previous?.isActive ?? true,
        },
        (room) => room.cinemaId === cinemaId,
      );
    }),
  getSeats: (cinemaId, id) =>
    mockResponse(() => {
      findRoom(cinemaId, id);
      const seats = id === DEMO_ROOM_ID ? demoSeats : [];
      return {
        cinemaId,
        roomId: id,
        capacity: seats.reduce((total, seat) => total + seat.seatCount, 0),
        rows: [...new Set(seats.map((seat) => seat.row))],
        seats,
      };
    }),
};
