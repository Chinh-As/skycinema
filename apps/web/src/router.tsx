import { createBrowserRouter, type RouteObject } from 'react-router';
import type { UserRole } from '@skycinema/contracts';
import type { RouteHandle } from './app/route-handle';
import { RequireRole } from './features/auth/require-role';
import { MovieDetailFallback } from './features/movies/components/movie-detail-fallback';
import {
  homeLoader,
  movieDetailLoader,
  moviesLoader,
  revalidateOnPathChange,
  showtimesLoader,
} from './features/movies/loaders';
import { CustomerLayout } from './layouts/customer-layout';
import { ErrorPage } from './pages/error-page';

const ADMIN_ONLY: readonly UserRole[] = ['admin'];
const ADMIN_OR_MANAGER: readonly UserRole[] = ['admin', 'manager'];
const STAFF_AND_ABOVE: readonly UserRole[] = ['admin', 'manager', 'staff'];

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
          headerOverlay: true,
        } satisfies RouteHandle,
        loader: homeLoader,
        shouldRevalidate: revalidateOnPathChange,
        lazy: async () => ({
          Component: (await import('./features/movies/pages/home-page'))
            .default,
        }),
      },
      {
        path: 'movies',
        handle: { title: 'Phim' } satisfies RouteHandle,
        loader: moviesLoader,
        shouldRevalidate: revalidateOnPathChange,
        lazy: async () => ({
          Component: (await import('./features/movies/pages/movies-page'))
            .default,
        }),
      },
      {
        path: 'movies/:movieId',
        handle: { title: 'Chi tiết phim' } satisfies RouteHandle,
        loader: movieDetailLoader,
        shouldRevalidate: revalidateOnPathChange,
        HydrateFallback: MovieDetailFallback,
        lazy: async () => {
          const page =
            await import('./features/movies/pages/movie-detail-page');
          return { Component: page.default, ErrorBoundary: page.ErrorBoundary };
        },
      },
      {
        path: 'showtimes',
        handle: { title: 'Lịch chiếu' } satisfies RouteHandle,
        loader: showtimesLoader,
        shouldRevalidate: revalidateOnPathChange,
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
        handle: { title: 'Xác minh email' } satisfies RouteHandle,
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
        handle: { title: 'Hồ sơ' } satisfies RouteHandle,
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
        lazy: async () => {
          const module =
            await import('./features/bookings/pages/ticket-lookup-page');
          return {
            Component: module.default,
            action: module.ticketLookupAction,
          };
        },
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
    element: <RequireRole roles={STAFF_AND_ABOVE} />,
    errorElement: <ErrorPage />,
    children: [
      {
        lazy: async () => ({
          Component: (await import('./layouts/admin-layout')).AdminLayout,
        }),
        children: [
          {
            element: <RequireRole roles={ADMIN_ONLY} />,
            children: [
              {
                path: 'movies',
                handle: { title: 'Phim' } satisfies RouteHandle,
                lazy: async () => ({
                  Component: (
                    await import('./features/movies/admin/admin-movies-page')
                  ).default,
                }),
              },
              {
                path: 'genres',
                handle: { title: 'Thể loại' } satisfies RouteHandle,
                lazy: async () => ({
                  Component: (
                    await import('./features/movies/admin/admin-genres-page')
                  ).default,
                }),
              },
              {
                path: 'users',
                handle: { title: 'Người dùng' } satisfies RouteHandle,
                lazy: async () => ({
                  Component: (
                    await import('./features/admin-users/pages/admin-users-page')
                  ).default,
                }),
              },
            ],
          },
          {
            element: <RequireRole roles={ADMIN_OR_MANAGER} />,
            children: [
              {
                index: true,
                handle: { title: 'Tổng quan quản trị' } satisfies RouteHandle,
                lazy: async () => ({
                  Component: (
                    await import('./features/reports/pages/admin-dashboard-page')
                  ).default,
                }),
              },
              {
                path: 'reports',
                handle: { title: 'Báo cáo' } satisfies RouteHandle,
                lazy: async () => ({
                  Component: (
                    await import('./features/reports/pages/admin-reports-page')
                  ).default,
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
        ],
      },
    ],
  },
];

export const router = createBrowserRouter(routes);
