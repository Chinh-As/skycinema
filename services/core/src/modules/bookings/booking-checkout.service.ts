import type {
  BookingCombosResponse,
  BookingDetailResponse,
  CreateBookingRequest,
} from '@skycinema/contracts';
import { toBookingDetailData, toShowtimeSnapshot } from './booking-helpers';
import { BookingsError } from './bookings.errors';
import type { BookingsRepository } from './bookings.repository';
import type { ComboCatalogProvider } from './combo-catalog-provider';
import type { BookingRequestContext } from './guest-session';
import { priceCombos } from './price-combos';
import type { SeatLayoutProvider } from './seat-layout-provider';

export class BookingCheckoutService {
  constructor(
    private readonly repository: BookingsRepository,
    private readonly layoutProvider: SeatLayoutProvider,
    private readonly comboCatalogProvider: ComboCatalogProvider,
  ) {}

  async listBookingCombos(
    cinemaId: string,
  ): Promise<BookingCombosResponse['data'] & { cinemaId: string }> {
    const result = await this.comboCatalogProvider.listActiveCombos(cinemaId);
    return {
      cinemaId,
      source: result.source,
      combos: result.combos,
    };
  }

  async createBooking(
    input: CreateBookingRequest,
    context: BookingRequestContext,
  ): Promise<BookingDetailResponse['data']> {
    if (!context.auth && !context.guestSessionHash) {
      throw new BookingsError(
        401,
        'UNAUTHORIZED',
        'Vui lòng giữ ghế hoặc đăng nhập trước khi tạo đặt chỗ.',
      );
    }

    const hold = await this.repository.getHoldById(input.holdId, context);
    const provided = await this.layoutProvider.getShowtimeLayout(
      hold.showtimeId,
    );
    if (!provided) {
      throw new BookingsError(
        404,
        'SHOWTIME_NOT_FOUND',
        `Không tìm thấy suất chiếu "${hold.showtimeId}".`,
      );
    }

    // Canonical screenings use the cinema's locked prices inside the booking transaction.
    const real = provided.source === 'cinemas_api';
    const comboLines = real
      ? []
      : priceCombos(
          input.combos,
          (
            await this.comboCatalogProvider.listActiveCombos(
              provided.layout.cinemaId,
            )
          ).combos,
        );

    const showtimeSnapshot = toShowtimeSnapshot(provided.layout);
    const record = await this.repository.createBookingFromHold({
      holdId: input.holdId,
      startsAt: new Date(provided.layout.startsAtIso),
      showtimeSnapshot,
      context,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      customerPhone: input.customerPhone,
      combos: comboLines,
      cinemaSelections: real ? input.combos : undefined,
    });

    return toBookingDetailData(record, showtimeSnapshot, 'full');
  }
}
