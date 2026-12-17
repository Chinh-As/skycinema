import type { UserRole, UserStatus } from '@skycinema/contracts';

export const ROLE_LABELS: Record<UserRole, string> = {
  customer: 'Khách hàng',
  staff: 'Nhân viên',
  manager: 'Quản lý rạp',
  admin: 'Quản trị viên',
};

export const STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Đang hoạt động',
  pending_verification: 'Chờ xác thực email',
  locked: 'Đã khóa',
};

export const STATUS_BADGE_TONES: Record<
  UserStatus,
  'active' | 'draft' | 'locked'
> = {
  active: 'active',
  pending_verification: 'draft',
  locked: 'locked',
};

export const DEMO_CINEMA_NAMES: Record<string, string> = {
  '00000000-0000-4000-8000-000000000401': 'SkyCinema Nguyễn Trãi (Mẫu)',
};
