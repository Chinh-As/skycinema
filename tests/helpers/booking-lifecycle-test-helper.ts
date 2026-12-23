import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import {
  bookingDetailResponseSchema,
  type BookingDetailData,
} from '@skycinema/contracts';
import {
  createTicketQrEnvelope,
  createMultiAdmissionTickets,
} from './ticket-lifecycle-fixtures';

export function paidBookingFixture(overrides: Partial<BookingDetailData> = {}) {
  const bookingCode = `SKY-${randomUUID().slice(0, 8).toUpperCase()}`;
  const tickets = createMultiAdmissionTickets({
    bookingCode,
    seats: [
      { seatCode: 'A1', seatCount: 1 },
      { seatCode: 'C1-C2', seatCount: 2 },
    ],
  });
  const now = new Date().toISOString();
  const booking = {
    id: randomUUID(),
    bookingCode,
    status: 'confirmed' as const,
    visibility: 'full' as const,
    showtime: {
      showtimeId: 'showtime-lifecycle-01',
      movieId: 'movie-lifecycle',
      movieTitle: 'Phim kiểm thử',
      ageRating: 'P',
      formatLabel: '2D',
      cinemaId: 'cinema-lifecycle',
      cinemaName: 'SkyCinema',
      roomName: 'Phòng 1',
      startsAtIso: new Date(Date.now() + 3 * 60 * 60_000).toISOString(),
    },
    seats: [
      {
        seatId: 'lifecycle-A1',
        seatCode: 'A1',
        seatType: 'standard' as const,
        seatCount: 1 as const,
        unitPriceVnd: 75000,
      },
      {
        seatId: 'lifecycle-C1',
        seatCode: 'C1-C2',
        seatType: 'couple' as const,
        seatCount: 2 as const,
        unitPriceVnd: 150000,
      },
    ],
    combos: [],
    seatsSubtotalVnd: 225000,
    combosSubtotalVnd: 0,
    totalVnd: 225000,
    holdExpiresAtIso: now,
    confirmedAtIso: now,
    cancelledAtIso: null,
    expiredAtIso: null,
    serverNowIso: now,
    createdAtIso: now,
    canSimulatePayment: false,
    paymentTransactionRef: randomUUID(),
    customer: {
      name: 'Nguyễn An',
      email: 'an@example.com',
      phone: '0900000000',
      nameMasked: 'N*** A***',
      emailMasked: 'a***@example.com',
      phoneMasked: '090***0000',
    },
    tickets: tickets.map((t) => ({
      ticketCode: t.ticketCode,
      seatCode: t.seatCode,
      qrPayload: t.qrPayload,
      status: 'valid' as const,
      issuedAtIso: now,
    })),
    ticket: {
      ticketCode: tickets[0].ticketCode,
      seatCode: tickets[0].seatCode,
      qrPayload: tickets[0].qrPayload,
      status: 'valid' as const,
      issuedAtIso: now,
    },
    statusHistory: [],
    refundStatus: 'none' as const,
    refundAmountVnd: 0,
    ...overrides,
  };
  return bookingDetailResponseSchema.parse({ data: booking }).data;
}

export function staffCinemaScopeFixture(
  cinemaIds: string[] = ['cinema-lifecycle'],
) {
  return { userId: randomUUID(), role: 'staff' as const, cinemaIds };
}

export function assertNoAudienceContactFields(row: Record<string, unknown>) {
  expect(row).not.toHaveProperty('email');
  expect(row).not.toHaveProperty('phone');
  expect(row).not.toHaveProperty('customerEmail');
  expect(row).not.toHaveProperty('customerPhone');
}

export function createMailpitMessageFixture() {
  return {
    ID: randomUUID(),
    Subject: 'Vé xem phim',
    To: [{ Address: 'an@example.com' }],
  };
}

export function assertTicketQrMatchesBooking(
  payload: string,
  bookingCode: string,
  ticketCode: string,
) {
  expect(payload).toBe(createTicketQrEnvelope({ bookingCode, ticketCode }));
}
