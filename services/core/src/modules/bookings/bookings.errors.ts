export type BookingsErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'SHOWTIME_NOT_FOUND'
  | 'ONLINE_SALES_CLOSED'
  | 'INVALID_SEAT_SELECTION'
  | 'COUPLE_SEAT_INCOMPLETE'
  | 'SEAT_LIMIT_EXCEEDED'
  | 'SEAT_COUNT_MISMATCH'
  | 'SEAT_UNAVAILABLE'
  | 'SEAT_CONFLICT'
  | 'HOLD_NOT_FOUND'
  | 'HOLD_FORBIDDEN'
  | 'HOLD_EXPIRED'
  | 'HOLD_ALREADY_CONVERTED'
  | 'HOLD_ALREADY_CLOSED'
  | 'INVALID_COMBO_SELECTION'
  | 'BOOKING_NOT_FOUND'
  | 'BOOKING_LOOKUP_FAILED'
  | 'BOOKING_EXPIRED'
  | 'BOOKING_NOT_PAYABLE'
  | 'PAYMENT_NOT_FOUND'
  | 'REFUND_CONFLICT'
  | 'REFUND_NOT_ALLOWED'
  | 'CANCELLATION_NOT_ALLOWED'
  | 'CANCELLATION_CUTOFF'
  | 'BOOKING_ALREADY_CHECKED_IN'
  | 'TICKET_NOT_FOUND'
  | 'TICKET_INVALID'
  | 'PAYMENT_NOT_CONFIRMED'
  | 'TICKET_VOIDED'
  | 'ALREADY_USED'
  | 'WRONG_SHOWTIME'
  | 'WRONG_CINEMA'
  | 'PAYMENT_NOT_CONFIGURED'
  | 'PAYMENT_SERVICE_ERROR'
  | 'PAYMENT_SIGNATURE_INVALID'
  | 'UPSTREAM_CINEMAS_UNAVAILABLE';

export class BookingsError extends Error {
  readonly status: number;
  readonly code: BookingsErrorCode;
  readonly details?: unknown;

  constructor(
    status: number,
    code: BookingsErrorCode,
    message: string,
    details?: unknown,
  ) {
    super(message);
    this.name = 'BookingsError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function isBookingsError(err: unknown): err is BookingsError {
  return err instanceof BookingsError;
}
