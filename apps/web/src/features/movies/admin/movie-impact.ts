import type { AdminMovie } from './admin-movies-api';

export function hiddenShowtimesNotice({
  upcomingShowtimeCount: showtimes,
  upcomingBookingCount: bookings,
}: Pick<AdminMovie, 'upcomingShowtimeCount' | 'upcomingBookingCount'>) {
  if (!showtimes) return null;
  const hidden = `${showtimes} suất sắp chiếu đang mở bán sẽ ẩn theo, khách không đặt thêm vé được.`;
  return bookings
    ? `${hidden} ${bookings} đơn đã thanh toán của các suất này vẫn giữ nguyên, rạp cần tiếp tục phục vụ hoặc hoàn tiền.`
    : hidden;
}
