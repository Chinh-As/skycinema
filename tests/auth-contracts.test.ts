import { describe, it, expect } from 'vitest';
import {
  adminCreateUserRequestSchema,
  adminUsersQuerySchema,
  authUserSchema,
  getUtf8ByteLength,
  loginRequestSchema,
  passwordSchema,
  registerFormSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
  sanitizeReturnTo,
} from '@skycinema/contracts';

describe('Auth contracts', () => {
  it('accepts valid registration payload and trims name/email', () => {
    const parsed = registerRequestSchema.parse({
      fullName: '  Nguyễn Văn A  ',
      email: '  customer@skycinema.demo  ',
      password: 'Password123',
    });
    expect(parsed.fullName).toBe('Nguyễn Văn A');
    expect(parsed.email).toBe('customer@skycinema.demo');
  });

  it('rejects weak password missing uppercase or digit', () => {
    expect(() =>
      registerRequestSchema.parse({
        fullName: 'Nguyễn Văn A',
        email: 'customer@skycinema.demo',
        password: 'password123',
      }),
    ).toThrow();
    expect(() =>
      registerRequestSchema.parse({
        fullName: 'Nguyễn Văn A',
        email: 'customer@skycinema.demo',
        password: 'PasswordOnly',
      }),
    ).toThrow();
  });

  it('enforces UTF-8 72-byte bcrypt limit for ASCII and Unicode passwords', () => {
    const exactAscii72 = 'Aa1' + 'a'.repeat(69);
    const overAscii73 = 'Aa1' + 'a'.repeat(70);
    expect(getUtf8ByteLength(exactAscii72)).toBe(72);
    expect(passwordSchema.safeParse(exactAscii72).success).toBe(true);
    expect(passwordSchema.safeParse(overAscii73).success).toBe(false);

    // 'ế' is 3 UTF-8 bytes: 3 + 23*3 = 72 bytes (only 26 characters!)
    const unicode72Bytes = 'Aa1' + 'ế'.repeat(23);
    const unicode75Bytes = 'Aa1' + 'ế'.repeat(24);
    expect(unicode72Bytes.length).toBe(26);
    expect(getUtf8ByteLength(unicode72Bytes)).toBe(72);
    expect(getUtf8ByteLength(unicode75Bytes)).toBe(75);

    expect(
      registerRequestSchema.safeParse({
        fullName: 'Nguyễn Văn A',
        email: 'customer@skycinema.demo',
        password: unicode72Bytes,
      }).success,
    ).toBe(true);

    expect(
      registerRequestSchema.safeParse({
        fullName: 'Nguyễn Văn A',
        email: 'customer@skycinema.demo',
        password: unicode75Bytes,
      }).success,
    ).toBe(false);

    expect(
      loginRequestSchema.safeParse({
        email: 'customer@skycinema.demo',
        password: unicode75Bytes,
      }).success,
    ).toBe(false);
  });

  it('rejects mismatched confirmPassword in registerFormSchema', () => {
    const result = registerFormSchema.safeParse({
      fullName: 'Nguyễn Văn A',
      email: 'customer@skycinema.demo',
      password: 'Password123',
      confirmPassword: 'Password456',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.path).toEqual(['confirmPassword']);
    }
  });

  it('validates loginRequestSchema with non-empty password', () => {
    const parsed = loginRequestSchema.parse({
      email: 'staff@skycinema.demo',
      password: 'any-non-empty-password',
    });
    expect(parsed.email).toBe('staff@skycinema.demo');

    expect(() =>
      loginRequestSchema.parse({ email: 'invalid-email', password: '' }),
    ).toThrow();
  });

  it('rejects short token in resetPasswordRequestSchema', () => {
    expect(() =>
      resetPasswordRequestSchema.parse({
        token: 'short',
        newPassword: 'Password123',
      }),
    ).toThrow();
  });

  it('validates adminCreateUserRequestSchema defaults and cinemaIds UUIDs', () => {
    const parsed = adminCreateUserRequestSchema.parse({
      email: 'staff2@skycinema.demo',
      fullName: 'Nhân viên Rạp 1',
      password: 'Password123',
      role: 'staff',
    });
    expect(parsed.cinemaIds).toEqual([]);

    expect(() =>
      adminCreateUserRequestSchema.parse({
        email: 'staff2@skycinema.demo',
        fullName: 'Nhân viên Rạp 1',
        password: 'Password123',
        role: 'superadmin',
      }),
    ).toThrow();
  });

  it('coerces pagination defaults in adminUsersQuerySchema', () => {
    const parsed = adminUsersQuerySchema.parse({
      page: '2',
      limit: '15',
      role: 'manager',
    });
    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(15);
    expect(parsed.role).toBe('manager');

    const defaults = adminUsersQuerySchema.parse({});
    expect(defaults.page).toBe(1);
    expect(defaults.limit).toBe(20);
  });

  it('validates authUserSchema payload', () => {
    const user = authUserSchema.parse({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'admin@skycinema.demo',
      fullName: 'Quản trị viên',
      phone: null,
      role: 'admin',
      status: 'active',
      cinemaIds: [],
      emailVerifiedAt: '2026-12-04T00:00:00.000Z',
      createdAt: '2026-12-04T00:00:00.000Z',
    });
    expect(user.role).toBe('admin');
  });

  it('keeps safe internal returnTo paths and rejects external URLs', () => {
    expect(sanitizeReturnTo('/bookings')).toBe('/bookings');
    expect(sanitizeReturnTo('/movies/demo-01?date=2026-12-20#showtimes')).toBe(
      '/movies/demo-01?date=2026-12-20#showtimes',
    );
    expect(sanitizeReturnTo(undefined)).toBe('/');
    expect(sanitizeReturnTo('')).toBe('/');
    expect(sanitizeReturnTo('https://evil.example/phish')).toBe('/');
    expect(sanitizeReturnTo('//evil.example/phish')).toBe('/');
    expect(sanitizeReturnTo('/\\evil.example')).toBe('/');
  });
});
