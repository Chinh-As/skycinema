const DEMO_USER_IDS = {
  admin: '00000000-0000-4000-8000-000000000001',
  manager: '00000000-0000-4000-8000-000000000002',
  staff: '00000000-0000-4000-8000-000000000003',
  customer: '00000000-0000-4000-8000-000000000004',
};

const DEMO_CINEMA_ID = '00000000-0000-4000-8000-000000000401';

// Demo-only password for local development and evaluation accounts.
const DEMO_PLAIN_PASSWORD = 'SkyCinema@2026';

const DEMO_ROLES = [
  {
    code: 'customer',
    name: 'Khách hàng',
    description:
      'Đặt vé trực tuyến, xem lịch sử đặt chỗ và quản lý hồ sơ cá nhân',
  },
  {
    code: 'staff',
    name: 'Nhân viên rạp',
    description:
      'Xem danh sách khán giả và thực hiện check-in vé tại cụm rạp được phân công',
  },
  {
    code: 'manager',
    name: 'Quản lý rạp',
    description:
      'Vận hành cụm rạp, suất chiếu, báo cáo và quản lý nhân viên trong phạm vi rạp được gán',
  },
  {
    code: 'admin',
    name: 'Quản trị viên',
    description:
      'Toàn quyền quản trị hệ thống, phim, rạp, người dùng và báo cáo',
  },
];

const DEMO_USERS = [
  {
    id: DEMO_USER_IDS.admin,
    email: 'admin@skycinema.demo',
    full_name: 'Quản trị viên SkyCinema',
    phone: '0901000001',
    role: 'admin',
  },
  {
    id: DEMO_USER_IDS.manager,
    email: 'manager@skycinema.demo',
    full_name: 'Quản lý Rạp Mẫu 01',
    phone: '0901000002',
    role: 'manager',
  },
  {
    id: DEMO_USER_IDS.staff,
    email: 'staff@skycinema.demo',
    full_name: 'Nhân viên Soát Vé 01',
    phone: '0901000003',
    role: 'staff',
  },
  {
    id: DEMO_USER_IDS.customer,
    email: 'customer@skycinema.demo',
    full_name: 'Khách hàng Mẫu',
    phone: '0901000004',
    role: 'customer',
  },
];

const DEMO_CINEMA_ASSIGNMENTS = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    user_id: DEMO_USER_IDS.manager,
    cinema_id: DEMO_CINEMA_ID,
    assigned_by: DEMO_USER_IDS.admin,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    user_id: DEMO_USER_IDS.staff,
    cinema_id: DEMO_CINEMA_ID,
    assigned_by: DEMO_USER_IDS.admin,
  },
];

module.exports = {
  DEMO_USER_IDS,
  DEMO_CINEMA_ID,
  DEMO_PLAIN_PASSWORD,
  DEMO_ROLES,
  DEMO_USERS,
  DEMO_CINEMA_ASSIGNMENTS,
};
