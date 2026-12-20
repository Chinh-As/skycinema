import { createBrowserRouter, type RouteObject } from 'react-router-dom';
import type { RouteHandle } from './app/route-handle';
import {
  ADMIN_PLACEHOLDERS,
  CUSTOMER_PLACEHOLDERS,
  type PlaceholderRoute,
} from './app/route-owners';
import { CustomerLayout } from './layouts/customer-layout';
import { ErrorPage } from './pages/error-page';

const ownerPlaceholder = async () => ({
  Component: (await import('./pages/owner-placeholder')).default,
});

function placeholderRoute(
  route: PlaceholderRoute,
  area: 'customer' | 'admin',
): RouteObject {
  const handle: RouteHandle = {
    title: route.title,
    placeholder: { ...route, area },
  };
  return route.path === ''
    ? { index: true, handle, lazy: ownerPlaceholder }
    : { path: route.path, handle, lazy: ownerPlaceholder };
}

const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/_ui',
        lazy: async () => ({
          Component: (await import('./pages/ui-kit')).default,
        }),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  ...devRoutes,
  {
    path: '/',
    Component: CustomerLayout,
    errorElement: <ErrorPage />,
    children: [
      {
        index: true,
        handle: {
          title: 'Trang chủ',
          headerOverlay: 'below-lg',
        } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/movies/pages/home-page'))
            .default,
        }),
      },
      {
        path: 'movies',
        handle: { title: 'Phim' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/movies/pages/movies-page'))
            .default,
        }),
      },
      {
        path: 'movies/:movieId',
        handle: { title: 'Chi tiết phim' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/movies/pages/movie-detail-page'))
            .default,
        }),
      },
      {
        path: 'showtimes',
        handle: { title: 'Lịch chiếu' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/movies/pages/showtimes-page'))
            .default,
        }),
      },
      {
        path: 'login',
        handle: { title: 'Đăng nhập' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/auth/pages/login-page')).default,
        }),
      },
      {
        path: 'register',
        handle: { title: 'Đăng ký' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/auth/pages/register-page'))
            .default,
        }),
      },
      {
        path: 'verify-email',
        handle: { title: 'Xác thực email' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/auth/pages/verify-email-page'))
            .default,
        }),
      },
      {
        path: 'forgot-password',
        handle: { title: 'Quên mật khẩu' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/auth/pages/forgot-password-page')
          ).default,
        }),
      },
      {
        path: 'reset-password',
        handle: { title: 'Đặt lại mật khẩu' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/auth/pages/reset-password-page'))
            .default,
        }),
      },
      {
        path: 'profile',
        handle: { title: 'Hồ sơ cá nhân' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/auth/pages/profile-page'))
            .default,
        }),
      },
      {
        path: 'showtimes/:showtimeId/seats',
        handle: { title: 'Chọn ghế' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/seat-selection-page')
          ).default,
        }),
      },
      {
        path: 'checkout/:bookingId',
        handle: { title: 'Combo và thông tin' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/bookings/pages/checkout-page'))
            .default,
        }),
      },
      {
        path: 'lookup',
        handle: { title: 'Tra cứu vé' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/ticket-lookup-page')
          ).default,
        }),
      },
      {
        path: 'bookings',
        handle: { title: 'Vé của tôi' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/booking-history-page')
          ).default,
        }),
      },
      {
        path: 'bookings/:bookingId',
        handle: { title: 'Chi tiết vé' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/booking-detail-page')
          ).default,
        }),
      },
      {
        path: 'payments',
        handle: { title: 'Thanh toán' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/payments/payment-preview-layout')
          ).default,
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (
                await import('./features/payments/pages/payment-page')
              ).default,
            }),
          },
          {
            path: 'result',
            handle: { title: 'Kết quả thanh toán' } satisfies RouteHandle,
            lazy: async () => ({
              Component: (
                await import('./features/payments/pages/payment-result-page')
              ).default,
            }),
          },
        ],
      },
      ...CUSTOMER_PLACEHOLDERS.map((route) =>
        placeholderRoute(route, 'customer'),
      ),
      {
        path: '*',
        lazy: async () => ({
          Component: (await import('./pages/not-found')).default,
        }),
      },
    ],
  },
  {
    path: '/admin',
    lazy: async () => ({
      Component: (await import('./layouts/admin-layout')).AdminLayout,
    }),
    errorElement: <ErrorPage />,
    children: [
      {
        path: 'users',
        handle: { title: 'Người dùng' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/auth/pages/admin-users-page'))
            .default,
        }),
      },
      {
        path: 'movies',
        handle: { title: 'Phim' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/movies/admin/admin-movies-page'))
            .default,
        }),
      },
      {
        path: 'genres',
        handle: { title: 'Thể loại' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (await import('./features/movies/admin/admin-genres-page'))
            .default,
        }),
      },
      {
        lazy: async () => ({
          Component: (
            await import('./features/cinemas/admin/cinema-admin-layout')
          ).default,
        }),
        children: [
          {
            path: 'showtimes',
            handle: { title: 'Suất chiếu' },
            lazy: async () => ({
              Component: (
                await import('./features/cinemas/pages/scheduling-page')
              ).default,
            }),
          },
          {
            path: 'pricing',
            handle: { title: 'Giá vé' },
            lazy: async () => ({
              Component: (
                await import('./features/cinemas/pages/scheduling-page')
              ).default,
            }),
          },
          {
            path: 'combos',
            handle: { title: 'Combo' },
            lazy: async () => ({
              Component: (
                await import('./features/cinemas/pages/scheduling-page')
              ).default,
            }),
          },
          {
            path: 'cinemas',
            handle: { title: 'Rạp' } satisfies RouteHandle,
            lazy: async () => ({
              Component: (
                await import('./features/cinemas/pages/admin-cinemas-page')
              ).default,
            }),
          },
          {
            path: 'cinemas/:cinemaId/rooms',
            handle: { title: 'Phòng chiếu' } satisfies RouteHandle,
            lazy: async () => ({
              Component: (
                await import('./features/cinemas/pages/admin-cinemas-page')
              ).default,
            }),
          },
          {
            path: 'rooms/:roomId/seats',
            handle: { title: 'Sơ đồ ghế' } satisfies RouteHandle,
            lazy: async () => ({
              Component: (
                await import('./features/cinemas/pages/admin-room-seats-page')
              ).default,
            }),
          },
        ],
      },
      {
        path: 'bookings',
        handle: { title: 'Đặt chỗ' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/admin-bookings-page')
          ).default,
        }),
      },
      {
        path: 'check-in',
        handle: { title: 'Soát vé' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/admin-checkin-page')
          ).default,
        }),
      },
      {
        path: 'showtimes/:showtimeId/audience',
        handle: { title: 'Khán giả của suất' } satisfies RouteHandle,
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/admin-audience-page')
          ).default,
        }),
      },
      ...ADMIN_PLACEHOLDERS.map((route) => placeholderRoute(route, 'admin')),
    ],
  },
];

export const router = createBrowserRouter(routes);
