import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  SeatConflictError,
  SeatUnavailableError,
  ShowtimeNotFoundError,
  createSeatHold,
  fetchOnSaleShowtimes,
  fetchSeatHoldById,
  fetchShowtimeSeatMap,
  releaseSeatHold,
} from '../apps/web/src/features/bookings/seat-map-api';
import {
  EMPTY_TICKET_QUANTITIES,
  MAX_SEAT_UNITS,
  assignStudentSeatIds,
  buildTicketTypeOptions,
  calculateSeatsSubtotalVnd,
  computeRemainingHoldSeconds,
  computeServerClockOffsetMs,
  countRequestedTicketUnits,
  countSelectedSeatUnits,
  countSelectedSeatsByGroup,
  doesSelectionMatchQuantities,
  formatCountdown,
  formatShowtimeDateTime,
  formatVnd,
  isOnlineBookingClosed,
  quantitiesFromSelectedSeats,
  toggleSeatSelection,
  trimSelectedSeatsToQuantities,
  type SeatItem,
} from '../apps/web/src/features/bookings/seat-map-logic';
import {
  initialSeatSelectionState,
  seatSelectionReducer,
  type SeatSelectionAction,
  type SeatSelectionState,
} from '../apps/web/src/features/bookings/seat-selection-reducer';

const sampleSeats: SeatItem[] = [
  ...Array.from({ length: 10 }, (_, idx) => ({
    id: `seat-A${idx + 1}`,
    code: `A${idx + 1}`,
    row: 'A',
    col: idx + 1,
    type: 'standard' as const,
    status: 'available' as const,
    priceVnd: 75_000,
    seatCount: 1 as const,
  })),
  {
    id: 'seat-D4',
    code: 'D4',
    row: 'D',
    col: 4,
    type: 'vip',
    status: 'held_by_other',
    priceVnd: 95_000,
    seatCount: 1,
  },
  {
    id: 'seat-E3',
    code: 'E3',
    row: 'E',
    col: 3,
    type: 'vip',
    status: 'sold',
    priceVnd: 95_000,
    seatCount: 1,
  },
  {
    id: 'seat-E5',
    code: 'E5',
    row: 'E',
    col: 5,
    type: 'vip',
    status: 'available',
    priceVnd: 95_000,
    seatCount: 1,
  },
  {
    id: 'seat-H3-H4',
    code: 'H3-H4',
    row: 'H',
    col: 2,
    type: 'couple',
    status: 'available',
    priceVnd: 210_000,
    seatCount: 2,
    pairId: 'pair-H3-H4',
  },
];

describe('bookings seat-map logic', () => {
  it('selects and deselects an available seat', () => {
    const first = toggleSeatSelection(sampleSeats, [], 'seat-E5');
    expect(first.error).toBeUndefined();
    expect(first.nextSelectedIds).toEqual(['seat-E5']);

    const second = toggleSeatSelection(
      sampleSeats,
      first.nextSelectedIds,
      'seat-E5',
    );
    expect(second.error).toBeUndefined();
    expect(second.nextSelectedIds).toEqual([]);
  });

  it('rejects sold seats', () => {
    const res = toggleSeatSelection(sampleSeats, [], 'seat-E3');
    expect(res.nextSelectedIds).toEqual([]);
    expect(res.error).toContain('đã được bán');
  });

  it('rejects seats held by another user', () => {
    const res = toggleSeatSelection(sampleSeats, [], 'seat-D4');
    expect(res.nextSelectedIds).toEqual([]);
    expect(res.error).toContain('khách khác giữ');
  });

  it('counts a couple seat unit as 2 seats and toggles as one item', () => {
    const res = toggleSeatSelection(sampleSeats, ['seat-E5'], 'seat-H3-H4');
    expect(res.error).toBeUndefined();
    expect(countSelectedSeatUnits(sampleSeats, res.nextSelectedIds)).toBe(3);

    const deselected = toggleSeatSelection(
      sampleSeats,
      res.nextSelectedIds,
      'seat-H3-H4',
    );
    expect(deselected.nextSelectedIds).toEqual(['seat-E5']);
  });

  it('enforces the 8-seat limit including couple seats', () => {
    const sevenSeats = [
      'seat-A1',
      'seat-A2',
      'seat-A3',
      'seat-A4',
      'seat-A5',
      'seat-A6',
      'seat-A7',
    ];
    expect(countSelectedSeatUnits(sampleSeats, sevenSeats)).toBe(7);

    // Adding a couple seat (2 units) would exceed MAX_SEAT_UNITS (8)
    const blocked = toggleSeatSelection(sampleSeats, sevenSeats, 'seat-H3-H4');
    expect(blocked.error).toContain(`${MAX_SEAT_UNITS}`);
    expect(blocked.nextSelectedIds).toEqual(sevenSeats);

    // Adding a single seat (1 unit) fits exactly at 8
    const allowed = toggleSeatSelection(sampleSeats, sevenSeats, 'seat-A8');
    expect(allowed.error).toBeUndefined();
    expect(countSelectedSeatUnits(sampleSeats, allowed.nextSelectedIds)).toBe(
      8,
    );
  });

  it('calculates VND subtotal accurately', () => {
    const subtotal = calculateSeatsSubtotalVnd(sampleSeats, [
      'seat-A1',
      'seat-E5',
      'seat-H3-H4',
    ]);
    expect(subtotal).toBe(75_000 + 95_000 + 210_000);
  });

  it('computes remaining hold seconds and clamps expired holds to 0', () => {
    const now = Date.parse('2026-12-20T12:00:00.000Z');
    const expires = '2026-12-20T12:04:38.000Z';
    expect(computeRemainingHoldSeconds(expires, now)).toBe(278);

    const expired = '2026-12-20T11:59:55.000Z';
    expect(computeRemainingHoldSeconds(expired, now)).toBe(0);
    expect(computeRemainingHoldSeconds(null, now)).toBe(0);
  });

  it('detects the 15-minute online booking cutoff before showtime', () => {
    const showtime = '2026-12-20T19:30:00+07:00';
    const sixteenMinBefore = Date.parse('2026-12-20T19:14:00+07:00');
    const fifteenMinBefore = Date.parse('2026-12-20T19:15:00+07:00');
    expect(isOnlineBookingClosed(showtime, sixteenMinBefore)).toBe(false);
    expect(isOnlineBookingClosed(showtime, fifteenMinBefore)).toBe(true);
  });

  it('formats VND currency, Asia/Ho_Chi_Minh date/time, and MM:SS countdown', () => {
    expect(formatVnd(400_000)).toBe('400.000\u00A0₫');
    expect(formatShowtimeDateTime('2026-12-20T19:30:00+07:00')).toEqual({
      date: '20/12/2026',
      time: '19:30',
    });
    expect(formatCountdown(278)).toBe('04:38');
    expect(formatCountdown(-5)).toBe('00:00');
  });

  it('builds the 4 ticket categories from room seats and enforces per-group quantities', () => {
    const options = buildTicketTypeOptions(sampleSeats);
    expect(options.map((o) => [o.id, o.label, o.unitSize, o.priceVnd])).toEqual(
      [
        ['adult', 'Người lớn', 1, 75_000],
        ['student', 'HSSV-U22', 1, 75_000],
        ['adultCouple', 'Người lớn đôi', 2, 210_000],
        ['studentCouple', 'HSSV-U22 đôi', 2, 210_000],
      ],
    );

    const discounted = sampleSeats.map((seat) => ({
      ...seat,
      studentPriceVnd: seat.priceVnd - 10_000,
    }));
    expect(
      buildTicketTypeOptions(discounted).map((o) => [o.id, o.priceVnd]),
    ).toEqual([
      ['adult', 75_000],
      ['student', 65_000],
      ['adultCouple', 210_000],
      ['studentCouple', 200_000],
    ]);

    const target = { ...EMPTY_TICKET_QUANTITIES, adult: 1, adultCouple: 1 };
    expect(countRequestedTicketUnits(target)).toBe(3);

    // Standard and VIP single seats share the same single-seat quota
    const stdOk = toggleSeatSelection(sampleSeats, [], 'seat-E5', target);
    expect(stdOk.error).toBeUndefined();
    const stdFull = toggleSeatSelection(
      sampleSeats,
      stdOk.nextSelectedIds,
      'seat-A2',
      target,
    );
    expect(stdFull.error).toContain('đã chọn đủ 1 vé Ghế đơn');

    // Rejects a seat group that has no requested tickets
    const coupleDenied = toggleSeatSelection(sampleSeats, [], 'seat-H3-H4', {
      ...EMPTY_TICKET_QUANTITIES,
      adult: 1,
    });
    expect(coupleDenied.nextSelectedIds).toEqual([]);
    expect(coupleDenied.error).toContain('chưa chọn số lượng vé Ghế đôi');

    const coupleOk = toggleSeatSelection(
      sampleSeats,
      stdOk.nextSelectedIds,
      'seat-H3-H4',
      target,
    );
    expect(coupleOk.error).toBeUndefined();
    expect(
      countSelectedSeatsByGroup(sampleSeats, coupleOk.nextSelectedIds),
    ).toEqual({ single: 1, couple: 1 });
    expect(
      doesSelectionMatchQuantities(
        sampleSeats,
        coupleOk.nextSelectedIds,
        target,
      ),
    ).toBe(true);

    // Trims only the reduced seat group while keeping the other group intact
    const trimmed = trimSelectedSeatsToQuantities(
      sampleSeats,
      ['seat-A1', 'seat-A2', 'seat-H3-H4'],
      { ...EMPTY_TICKET_QUANTITIES, adult: 1, adultCouple: 1 },
    );
    expect(trimmed).toEqual(['seat-A1', 'seat-H3-H4']);
  });

  it('assigns adult slots first, restores quantities and prices student seats', () => {
    const seats = sampleSeats.map((seat) => ({
      ...seat,
      studentPriceVnd: seat.priceVnd - 10_000,
    }));
    const selected = ['seat-A1', 'seat-E5', 'seat-H3-H4'];
    const quantities = {
      ...EMPTY_TICKET_QUANTITIES,
      adult: 1,
      student: 1,
      studentCouple: 1,
    };
    const studentSeatIds = assignStudentSeatIds(seats, selected, quantities);
    expect(studentSeatIds).toEqual(['seat-E5', 'seat-H3-H4']);
    expect(
      quantitiesFromSelectedSeats(seats, selected, studentSeatIds),
    ).toEqual(quantities);
    expect(calculateSeatsSubtotalVnd(seats, selected, studentSeatIds)).toBe(
      75_000 + 85_000 + 200_000,
    );
  });
});

describe('bookings seat-map-api client (T016)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches showtime seat map with credentials: include and does not fallback to mocks on API errors', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'SHOWTIME_NOT_FOUND',
              message: 'Không tìm thấy suất chiếu "missing-st".',
            },
            requestId: 'req-404',
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'INTERNAL_ERROR',
              message: 'Lỗi hệ thống',
            },
            requestId: 'req-500',
          }),
          { status: 500, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    await expect(fetchShowtimeSeatMap('missing-st')).rejects.toBeInstanceOf(
      ShowtimeNotFoundError,
    );
    await expect(fetchShowtimeSeatMap('demo-showtime-01')).rejects.toThrow(
      'Lỗi hệ thống',
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/showtimes/demo-showtime-01/seats',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('parses 409 SEAT_CONFLICT details and executes release hold with credentials: include', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'SEAT_CONFLICT',
              message: 'Ghế E5 vừa được khách khác giữ.',
              details: {
                conflictSeatCodes: ['E5'],
                conflictSeatIds: ['seat-E5'],
              },
            },
            requestId: 'req-409',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              released: true,
              holdId: '11111111-1111-4111-8111-111111111111',
              status: 'released',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    try {
      await createSeatHold('demo-showtime-01', ['seat-E5']);
      expect.unreachable('Should throw SeatConflictError');
    } catch (err) {
      expect(err).toBeInstanceOf(SeatConflictError);
      expect((err as SeatConflictError).conflictSeatCodes).toEqual(['E5']);
    }

    const released = await releaseSeatHold(
      '11111111-1111-4111-8111-111111111111',
    );
    expect(released).toEqual({
      released: true,
      holdId: '11111111-1111-4111-8111-111111111111',
      status: 'released',
    });
  });

  it('compensates client clock skew via computeServerClockOffsetMs and preserves serverNowIso (T033)', async () => {
    const serverNowIso = '2026-12-20T12:00:00.000Z';
    const expiresAtIso = '2026-12-20T12:05:00.000Z';
    const skewedFastClientMs = Date.parse('2026-12-20T12:10:00.000Z');
    const skewedSlowClientMs = Date.parse('2026-12-20T11:50:00.000Z');

    const fastOffset = computeServerClockOffsetMs(
      serverNowIso,
      skewedFastClientMs,
    );
    const slowOffset = computeServerClockOffsetMs(
      serverNowIso,
      skewedSlowClientMs,
    );

    expect(
      computeRemainingHoldSeconds(
        expiresAtIso,
        skewedFastClientMs + fastOffset,
      ),
    ).toBe(300);
    expect(
      computeRemainingHoldSeconds(
        expiresAtIso,
        skewedSlowClientMs + slowOffset,
      ),
    ).toBe(300);
    expect(computeServerClockOffsetMs(undefined, skewedFastClientMs)).toBe(0);

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              showtimeId: 'demo-showtime-01',
              movieId: 'movie-1',
              movieTitle: 'Phim Test',
              ageRating: 'P',
              formatLabel: '2D',
              durationMinutes: 100,
              cinemaId: 'cinema-1',
              cinemaName: 'Rạp Test',
              roomName: 'Phòng 01',
              startsAtIso: '2026-12-20T19:30:00+07:00',
              onlineBookingClosed: false,
              serverNowIso,
              layoutSource: 'seeded_fallback',
              rows: ['A'],
              seats: [
                {
                  id: 'seat-A1',
                  code: 'A1',
                  row: 'A',
                  col: 1,
                  type: 'standard',
                  status: 'available',
                  priceVnd: 75_000,
                  seatCount: 1,
                },
              ],
              activeHold: null,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: {
              holdId: '11111111-1111-4111-8111-111111111111',
              showtimeId: 'demo-showtime-01',
              seatIds: ['seat-A1'],
              seatCodes: ['A1'],
              expiresAtIso,
              serverNowIso,
              subtotalVnd: 75_000,
            },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const mapData = await fetchShowtimeSeatMap('demo-showtime-01');
    expect(mapData.serverNowIso).toBe(serverNowIso);

    const hold = await createSeatHold('demo-showtime-01', ['seat-A1']);
    expect(hold.serverNowIso).toBe(serverNowIso);
  });

  it('sends Authorization Bearer header when accessToken is provided and parses fetchSeatHoldById', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          data: {
            holdId: '11111111-1111-4111-8111-111111111111',
            showtimeId: 'demo-showtime-01',
            movieId: 'movie-1',
            movieTitle: 'Đào, Phở và Piano',
            ageRating: 'T13',
            formatLabel: '2D Phụ đề',
            cinemaId: 'cinema-nguyen-trai',
            cinemaName: 'SkyCinema Nguyễn Trãi',
            roomName: 'Phòng 03',
            startsAtIso: '2026-12-20T19:30:00+07:00',
            seats: [
              {
                id: 'seat-A1',
                code: 'A1',
                type: 'standard',
                seatCount: 1,
                unitPriceVnd: 75_000,
              },
            ],
            seatsSubtotalVnd: 75_000,
            expiresAtIso: '2026-12-20T19:05:00+07:00',
            serverNowIso: '2026-12-20T19:00:00+07:00',
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const detail = await fetchSeatHoldById(
      '11111111-1111-4111-8111-111111111111',
      { accessToken: 'test-jwt-token' },
    );
    expect(detail.seatsSubtotalVnd).toBe(75_000);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/holds/11111111-1111-4111-8111-111111111111',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.objectContaining({
          Authorization: 'Bearer test-jwt-token',
        }),
      }),
    );
  });

  it('parses SeatUnavailableError (409 SEAT_UNAVAILABLE) and fetches real on-sale showtimes', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: 'SEAT_UNAVAILABLE',
              message:
                'Ghế "A2" hiện không khả dụng (đang bảo trì hoặc tạm khóa).',
            },
            requestId: 'req-unavail-1',
          }),
          { status: 409, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              {
                id: '22222222-2222-4222-8222-222222222222',
                movieId: '33333333-3333-4333-8333-333333333333',
                roomId: '44444444-4444-4444-8444-444444444444',
                cinemaId: '55555555-5555-4555-8555-555555555555',
                movieTitle: 'Đào, Phở và Piano',
                cinemaName: 'SkyCinema Nguyễn Trãi',
                roomName: 'Phòng 01',
                ageRating: 'T13',
                durationMinutes: 100,
                posterUrl: null,
                startsAtIso: '2026-12-20T19:30:00+07:00',
                endsAtIso: '2026-12-20T14:10:00.000Z',
                format: '2D',
                status: 'on_sale',
                minPriceVnd: 75_000,
                onlineBookingClosed: false,
                capacityAtSale: 100,
                prices: { standard: 75_000 },
              },
            ],
            pagination: { page: 1, pageSize: 20, total: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    await expect(
      createSeatHold('22222222-2222-4222-8222-222222222222', ['seat-A2']),
    ).rejects.toBeInstanceOf(SeatUnavailableError);

    const showtimes = await fetchOnSaleShowtimes({ movieId: 'movie-1' });
    expect(showtimes).toHaveLength(1);
    expect(showtimes[0]?.id).toBe('22222222-2222-4222-8222-222222222222');
    expect(showtimes[0]?.roomName).toBe('Phòng 01');
  });
});

describe('seat selection reducer', () => {
  const room: SeatItem[] = [
    ...sampleSeats.filter((seat) => seat.id.startsWith('seat-A')),
    sampleSeats.find((seat) => seat.id === 'seat-E3')!,
    sampleSeats.find((seat) => seat.id === 'seat-D4')!,
    sampleSeats.find((seat) => seat.id === 'seat-H3-H4')!,
  ];
  const run = (
    actions: SeatSelectionAction[],
    from: SeatSelectionState = initialSeatSelectionState,
  ) => actions.reduce(seatSelectionReducer, from);
  const quantity = (
    category: 'adult' | 'student' | 'adultCouple' | 'studentCouple',
    value: number,
  ): SeatSelectionAction => ({
    type: 'quantityChanged',
    category,
    quantity: value,
    seats: room,
  });
  const toggle = (seatId: string): SeatSelectionAction => ({
    type: 'seatToggled',
    seatId,
    seats: room,
  });
  const hold = {
    holdId: 'hold-1',
    showtimeId: 'st-1',
    seatIds: ['seat-A1', 'seat-A2'],
    studentSeatIds: ['seat-A2'],
    expiresAtIso: '2099-01-01T00:00:00.000Z',
    subtotalVnd: 150_000,
  };

  it('caps quantities at 8 seat units, never goes negative and trims seats on decrease', () => {
    let state = run([
      quantity('adult', 3),
      toggle('seat-A1'),
      toggle('seat-A2'),
    ]);
    expect(state.selectedIds).toEqual(['seat-A1', 'seat-A2']);

    state = run([quantity('adult', 1)], state);
    expect(state.selectedIds).toEqual(['seat-A1']);
    expect(state.selectionError).toBeNull();

    state = run([quantity('adult', -4)], state);
    expect(state.ticketQuantities.adult).toBe(0);
    expect(state.selectedIds).toEqual([]);

    state = run([quantity('adult', 6), quantity('adultCouple', 2)]);
    expect(state.ticketQuantities).toMatchObject({ adult: 6, adultCouple: 0 });
    expect(
      run([quantity('adult', 6), quantity('studentCouple', 1)]).ticketQuantities
        .studentCouple,
    ).toBe(1);
  });

  it('ignores quantity changes while a hold exists', () => {
    const held = run([quantity('adult', 2), { type: 'holdCreated', hold }]);
    expect(run([quantity('adult', 1)], held)).toBe(held);
  });

  it('rejects toggles without tickets, wrong group, sold or other-held seats', () => {
    expect(run([toggle('seat-A1')]).selectionError).toMatch(/số lượng vé/);

    const single = run([quantity('adult', 1)]);
    expect(run([toggle('seat-H3-H4')], single).selectionError).toMatch(
      /Ghế đôi/,
    );
    expect(run([toggle('seat-E3')], single).selectionError).toMatch(
      /đã được bán/,
    );
    expect(run([toggle('seat-D4')], single).selectionError).toMatch(
      /khách khác/,
    );
    expect(run([toggle('seat-E3')], single).selectedIds).toEqual([]);
  });

  it('selects and clears couple seats as one group and keeps valid picks on error', () => {
    const state = run([
      quantity('adult', 1),
      quantity('studentCouple', 1),
      toggle('seat-A1'),
      toggle('seat-H3-H4'),
    ]);
    expect(state.selectedIds).toEqual(['seat-A1', 'seat-H3-H4']);

    const afterError = run([toggle('seat-E3')], state);
    expect(afterError.selectedIds).toEqual(state.selectedIds);
    expect(afterError.selectionError).not.toBeNull();

    const afterOk = run([toggle('seat-A1')], afterError);
    expect(afterOk.selectedIds).toEqual(['seat-H3-H4']);
    expect(afterOk.selectionError).toBeNull();
  });

  it('drops conflicting or unavailable groups but keeps requested tickets and other seats', () => {
    const state = run([
      quantity('adult', 2),
      quantity('adultCouple', 1),
      toggle('seat-A1'),
      toggle('seat-H3-H4'),
    ]);
    const conflict = run(
      [
        {
          type: 'seatConflict',
          message: 'Ghế vừa bị người khác giữ.',
          conflictSeatIds: ['seat-H3-H4'],
          seats: room,
        },
      ],
      state,
    );
    expect(conflict.selectedIds).toEqual(['seat-A1']);
    expect(conflict.conflictMessage).toBe('Ghế vừa bị người khác giữ.');
    expect(conflict.selectionError).toBeNull();
    expect(conflict.ticketQuantities).toEqual(state.ticketQuantities);

    const soldMap = room.map((seat) =>
      seat.id === 'seat-A1' ? { ...seat, status: 'sold' as const } : seat,
    );
    const pruned = run(
      [{ type: 'unavailableSeatsPruned', seats: soldMap }],
      state,
    );
    expect(pruned.selectedIds).toEqual(['seat-H3-H4']);
    expect(pruned.ticketQuantities).toEqual(state.ticketQuantities);

    const unchanged = run(
      [{ type: 'unavailableSeatsPruned', seats: room }],
      state,
    );
    expect(unchanged).toBe(state);
  });

  it('restores quantities from a server hold and keeps the student split', () => {
    const state = run([{ type: 'holdRestored', hold, seats: room }]);
    expect(state.holdSession).toBe(hold);
    expect(state.selectedIds).toEqual(['seat-A1', 'seat-A2']);
    expect(state.ticketQuantities).toMatchObject({ adult: 1, student: 1 });
  });

  it('releases a hold without an expiry notice', () => {
    const released = run([
      { type: 'holdRestored', hold, seats: room },
      { type: 'holdReleased' },
    ]);
    expect(released).toEqual(initialSeatSelectionState);
  });

  it('expires a hold once, remembers the released seat codes and ignores stale holds', () => {
    const held = run([{ type: 'holdRestored', hold, seats: room }]);

    expect(
      run(
        [{ type: 'holdExpired', holdId: 'old-hold', seatCodes: ['A9'] }],
        held,
      ),
    ).toBe(held);

    const expired = run(
      [{ type: 'holdExpired', holdId: 'hold-1', seatCodes: ['A1', 'A2'] }],
      held,
    );
    expect(expired).toMatchObject({
      holdSession: null,
      selectedIds: [],
      expiredSeatCodes: ['A1', 'A2'],
      isExpiredDialogOpen: true,
    });
    expect(expired.ticketQuantities).toEqual(
      initialSeatSelectionState.ticketQuantities,
    );

    const fresh = run(
      [quantity('adult', 1), toggle('seat-A3')],
      run([{ type: 'expiredDialogClosed' }], expired),
    );
    const duplicate = run(
      [{ type: 'holdExpired', holdId: 'hold-1', seatCodes: ['A1'] }],
      fresh,
    );
    expect(duplicate).toBe(fresh);
    expect(duplicate.selectedIds).toEqual(['seat-A3']);
  });

  it('resets everything when the showtime changes and manages the switch dialog', () => {
    const dirty = run([
      quantity('adult', 1),
      toggle('seat-A1'),
      toggle('seat-E3'),
      { type: 'switchDialogOpened', pendingShowtimeId: 'st-2' },
    ]);
    expect(dirty).toMatchObject({
      isSwitchShowtimeOpen: true,
      pendingSwitchShowtimeId: 'st-2',
    });
    expect(run([{ type: 'switchDialogClosed' }], dirty)).toMatchObject({
      isSwitchShowtimeOpen: false,
      pendingSwitchShowtimeId: null,
    });
    expect(run([{ type: 'showtimeChanged' }], dirty)).toEqual(
      initialSeatSelectionState,
    );
  });

  it('clears map errors on refresh and when a new hold submit starts', () => {
    const errored = run([toggle('seat-A1')]);
    expect(errored.selectionError).not.toBeNull();
    expect(
      run([{ type: 'mapRefreshRequested' }], errored).selectionError,
    ).toBeNull();
    expect(
      run([{ type: 'holdSubmitStarted' }], errored).selectionError,
    ).toBeNull();
  });
});
