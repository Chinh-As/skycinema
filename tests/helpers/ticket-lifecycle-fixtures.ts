import { randomUUID } from 'node:crypto';

export const BOOKING_LIFECYCLE_SHOWTIME_ID = 'showtime-lifecycle-01';
export const BOOKING_LIFECYCLE_CINEMA_ID =
  '00000000-0000-4000-8000-0000000000c1';
export const BOOKING_LIFECYCLE_SEATS = {
  single: { id: 'lifecycle-A1', code: 'A1', seatCount: 1 as const },
  couple: [
    {
      id: 'lifecycle-C1',
      code: 'C1',
      pairId: 'lifecycle-couple-1',
      seatCount: 1 as const,
    },
    {
      id: 'lifecycle-C2',
      code: 'C2',
      pairId: 'lifecycle-couple-1',
      seatCount: 1 as const,
    },
  ],
} as const;

export function createTicketQrEnvelope(input: {
  ticketCode: string;
  bookingCode: string;
}): string {
  return JSON.stringify({
    v: 1,
    ticketCode: input.ticketCode,
    bookingCode: input.bookingCode,
  });
}

export function createMultiAdmissionTickets(input: {
  bookingCode: string;
  seats: readonly { seatCode: string; seatCount: number }[];
}) {
  return input.seats.flatMap(({ seatCode, seatCount }) =>
    Array.from({ length: seatCount }, () => {
      const ticketCode = `T-${randomUUID()}`;
      return {
        ticketCode,
        seatCode,
        qrPayload: createTicketQrEnvelope({
          ticketCode,
          bookingCode: input.bookingCode,
        }),
      };
    }),
  );
}
