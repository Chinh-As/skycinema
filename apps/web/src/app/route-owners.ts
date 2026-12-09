export const OWNERS = {
  an: { name: 'An', member: 'TV2' },
  nhat: { name: 'Nhật', member: 'TV1' },
  viet: { name: 'Việt', member: 'TV3' },
  thai: { name: 'Thái', member: 'TV4' },
  chinh: { name: 'Chính', member: 'TV5, trưởng nhóm' },
} as const;

export type OwnerKey = keyof typeof OWNERS;

export type PlaceholderRoute = {
  path: string;
  title: string;
  owner: OwnerKey;
  note?: string;
};

export const CUSTOMER_PLACEHOLDERS: PlaceholderRoute[] = [
  { path: 'login', title: 'Đăng nhập', owner: 'nhat' },
  { path: 'register', title: 'Đăng ký', owner: 'nhat' },
  { path: 'verify-email', title: 'Xác minh email', owner: 'nhat' },
  { path: 'forgot-password', title: 'Quên mật khẩu', owner: 'nhat' },
  { path: 'reset-password', title: 'Đặt lại mật khẩu', owner: 'nhat' },
  { path: 'profile', title: 'Hồ sơ', owner: 'nhat' },
  { path: 'payments', title: 'Thanh toán', owner: 'chinh' },
  { path: 'payments/result', title: 'Kết quả thanh toán', owner: 'chinh' },
];

export const ADMIN_PLACEHOLDERS: PlaceholderRoute[] = [
  { path: '', title: 'Tổng quan quản trị', owner: 'chinh' },
  { path: 'users', title: 'Người dùng', owner: 'nhat' },
  { path: 'cinemas', title: 'Rạp', owner: 'viet' },
  { path: 'cinemas/:cinemaId/rooms', title: 'Phòng chiếu', owner: 'viet' },
  { path: 'rooms/:roomId/seats', title: 'Sơ đồ ghế', owner: 'viet' },
  { path: 'showtimes', title: 'Suất chiếu', owner: 'viet' },
  { path: 'pricing', title: 'Giá vé', owner: 'viet' },
  { path: 'combos', title: 'Combo', owner: 'viet' },
  { path: 'reports', title: 'Báo cáo', owner: 'chinh' },
];
