export const CUSTOMER_NAV = [
  { to: '/movies', label: 'Phim' },
  { to: '/showtimes', label: 'Lịch chiếu' },
  { to: '/lookup', label: 'Tra cứu vé' },
] as const;

export const ACCOUNT_LINKS = [
  { to: '/profile', label: 'Hồ sơ' },
  { to: '/bookings', label: 'Vé của tôi' },
  { to: '/admin', label: 'Quản trị (xem trước)' },
] as const;
