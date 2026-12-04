const bcrypt = require('bcrypt');

const DEMO_USERS = {
  admin: '00000000-0000-4000-8000-000000000001',
  manager: '00000000-0000-4000-8000-000000000002',
  staff: '00000000-0000-4000-8000-000000000003',
  customer: '00000000-0000-4000-8000-000000000004',
};

const DEMO_CINEMA_ID = '00000000-0000-4000-8000-000000000101';

exports.seed = async function (knex) {
  const now = new Date();
  // Demo-only password for local development and evaluation accounts.
  const demoPasswordHash = await bcrypt.hash('SkyCinema@2026', 10);

  await knex('roles')
    .insert([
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
    ])
    .onConflict('code')
    .merge(['name', 'description']);

  await knex('users')
    .insert([
      {
        id: DEMO_USERS.admin,
        email: 'admin@skycinema.demo',
        password_hash: demoPasswordHash,
        full_name: 'Quản trị viên SkyCinema',
        phone: '0901000001',
        role: 'admin',
        status: 'active',
        email_verified_at: now,
      },
      {
        id: DEMO_USERS.manager,
        email: 'manager@skycinema.demo',
        password_hash: demoPasswordHash,
        full_name: 'Quản lý Rạp Mẫu 01',
        phone: '0901000002',
        role: 'manager',
        status: 'active',
        email_verified_at: now,
      },
      {
        id: DEMO_USERS.staff,
        email: 'staff@skycinema.demo',
        password_hash: demoPasswordHash,
        full_name: 'Nhân viên Soát Vé 01',
        phone: '0901000003',
        role: 'staff',
        status: 'active',
        email_verified_at: now,
      },
      {
        id: DEMO_USERS.customer,
        email: 'customer@skycinema.demo',
        password_hash: demoPasswordHash,
        full_name: 'Khách hàng Mẫu',
        phone: '0901000004',
        role: 'customer',
        status: 'active',
        email_verified_at: now,
      },
    ])
    .onConflict('id')
    .merge([
      'email',
      'password_hash',
      'full_name',
      'phone',
      'role',
      'status',
      'email_verified_at',
    ]);

  await knex('user_cinema_assignments')
    .insert([
      {
        id: '00000000-0000-4000-8000-000000000201',
        user_id: DEMO_USERS.manager,
        cinema_id: DEMO_CINEMA_ID,
        assigned_by: DEMO_USERS.admin,
      },
      {
        id: '00000000-0000-4000-8000-000000000202',
        user_id: DEMO_USERS.staff,
        cinema_id: DEMO_CINEMA_ID,
        assigned_by: DEMO_USERS.admin,
      },
    ])
    .onConflict(['user_id', 'cinema_id'])
    .ignore();
};
