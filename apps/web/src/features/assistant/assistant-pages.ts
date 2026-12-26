import { matchPath } from 'react-router-dom';

export type AssistantPageId =
  | 'home'
  | 'movies'
  | 'movie'
  | 'showtimes'
  | 'seats'
  | 'checkout'
  | 'payment'
  | 'payment-result'
  | 'tickets'
  | 'ticket-detail'
  | 'other';

export type AssistantPage = {
  id: AssistantPageId;
  greeting: string;
  starters: readonly string[];
  invite: string | null;
  isBooking: boolean;
};

const DEFAULT_GREETING = 'Hôm nay bạn muốn xem gì?';

const PAGES: (AssistantPage & { path: string })[] = [
  {
    id: 'home',
    path: '/',
    greeting: DEFAULT_GREETING,
    invite: 'Bạn muốn Mây tìm một bộ phim hợp gu không?',
    starters: ['Tối nay có phim gì?', 'Phim đi với bạn bè', 'Phim cho cả nhà'],
    isBooking: false,
  },
  {
    id: 'movies',
    path: '/movies',
    greeting: 'Bạn thích phim kiểu nào?',
    invite: 'Khó chọn quá thì để Mây gợi ý nhé?',
    starters: ['Phim hài đang chiếu', 'Phim dưới 2 tiếng', 'Phim sắp chiếu'],
    isBooking: false,
  },
  {
    id: 'movie',
    path: '/movies/:movieId',
    greeting: 'Bạn muốn biết gì về phim này?',
    invite: 'Mây tìm suất gần nhất của phim này nhé?',
    starters: [
      'Phim này còn suất nào?',
      'Phim này dành cho mấy tuổi?',
      'Có phim nào tương tự phim này?',
    ],
    isBooking: false,
  },
  {
    id: 'showtimes',
    path: '/showtimes',
    greeting: 'Bạn muốn xem lúc nào?',
    invite: 'Bạn rảnh khoảng mấy giờ để Mây lọc suất?',
    starters: ['Suất sau 19h hôm nay', 'Suất nào rẻ nhất?', 'Suất IMAX'],
    isBooking: false,
  },
  {
    id: 'seats',
    path: '/showtimes/:showtimeId/seats',
    greeting: 'Bạn cần hỏi gì trước khi chọn ghế?',
    invite: 'Bạn cần Mây tìm hai ghế cạnh nhau không?',
    starters: ['2 ghế cạnh nhau', 'Ghế gần giữa', 'Còn ghế đôi không?'],
    isBooking: true,
  },
  {
    id: 'checkout',
    path: '/checkout/:bookingId',
    greeting: 'Bạn cần hỏi gì trước khi thanh toán?',
    invite: 'Bạn muốn Mây tính thử combo cho cả nhóm?',
    starters: ['Combo cho 2 người', 'Combo nào rẻ nhất?', 'Vé gửi về đâu?'],
    isBooking: true,
  },
  {
    id: 'payment-result',
    path: '/payments/result',
    greeting: 'Bạn cần Mây hướng dẫn gì không?',
    invite: 'Bạn cần Mây hướng dẫn về vé hoặc thanh toán không?',
    starters: [
      'Vé của tôi ở đâu?',
      'Thanh toán lỗi thì làm sao?',
      'Vào rạp cần mang gì?',
    ],
    isBooking: true,
  },
  {
    id: 'payment',
    path: '/payments',
    greeting: 'Bạn cần Mây hướng dẫn gì không?',
    invite: null,
    starters: [
      'Thanh toán lỗi thì làm sao?',
      'Giữ ghế được bao lâu?',
      'Vé gửi về đâu?',
    ],
    isBooking: true,
  },
  ...['/lookup', '/bookings'].map((path) => ({
    id: 'tickets' as const,
    path,
    greeting: 'Bạn cần tìm vé phải không?',
    invite: 'Bạn chưa tìm thấy vé? Để Mây chỉ nhé.',
    starters: [
      'Mã đặt chỗ ở đâu?',
      'Chưa nhận được email vé',
      'Hủy vé được không?',
    ],
    isBooking: true,
  })),
  {
    id: 'ticket-detail',
    path: '/bookings/:bookingId',
    greeting: 'Bạn cần hỏi gì về vé này?',
    invite: null,
    starters: [
      'Vào rạp cần mang gì?',
      'Hủy vé được không?',
      'Chưa nhận được email vé',
    ],
    isBooking: true,
  },
];

const OTHER_PAGE: AssistantPage = {
  id: 'other',
  greeting: DEFAULT_GREETING,
  invite: null,
  starters: [],
  isBooking: false,
};

export function assistantPageOf(pathname: string): AssistantPage {
  return PAGES.find(({ path }) => matchPath(path, pathname)) ?? OTHER_PAGE;
}
