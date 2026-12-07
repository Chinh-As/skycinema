export type BookingsErrorCode =
  | 'VALIDATION_ERROR'
  | 'SHOWTIME_NOT_FOUND'
  | 'ONLINE_SALES_CLOSED'
  | 'INVALID_SEAT_SELECTION'
  | 'COUPLE_SEAT_INCOMPLETE'
  | 'SEAT_LIMIT_EXCEEDED'
  | 'SEAT_CONFLICT'
  | 'HOLD_NOT_FOUND'
  | 'HOLD_FORBIDDEN'
  | 'HOLD_ALREADY_CLOSED'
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
