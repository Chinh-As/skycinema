import { createBrowserRouter, Link, useRouteError } from 'react-router-dom';
import { CustomerLayout } from './layouts/customer-layout';
import { AdminLayout } from './layouts/admin-layout';
function ErrorPage() {
  useRouteError();
  return (
    <main className="shell mx-auto my-12 max-w-xl space-y-4">
      <h1 className="text-2xl font-bold text-foreground">Không thể mở trang</h1>
      <p className="text-base text-muted-foreground">
        Vui lòng thử lại hoặc quay về trang chủ.
      </p>
      <Link
        to="/"
        className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-sky-800"
      >
        Về trang chủ
      </Link>
    </main>
  );
}
const placeholder = async () => ({
  Component: (await import('./pages/placeholder')).default,
});
export const router = createBrowserRouter([
  {
    path: '/',
    Component: CustomerLayout,
    errorElement: <ErrorPage />,
    children: [
      {
        index: true,
        lazy: async () => ({
          Component: (await import('./pages/home')).default,
        }),
      },
      {
        path: 'showtimes/:showtimeId/seats',
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/seat-selection-page')
          ).default,
        }),
      },
      {
        path: 'checkout/:bookingId',
        lazy: async () => ({
          Component: (await import('./features/bookings/pages/checkout-page'))
            .default,
        }),
      },
      {
        path: 'lookup',
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/ticket-lookup-page')
          ).default,
        }),
      },
      {
        path: 'bookings',
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/booking-history-page')
          ).default,
        }),
      },
      {
        path: 'bookings/:id',
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/booking-detail-page')
          ).default,
        }),
      },
      ...[
        'movies',
        'movies/:id',
        'login',
        'register',
        'profile',
        'payments',
        'payments/result',
      ].map((path) => ({ path, lazy: placeholder })),
      {
        path: '*',
        element: (
          <section className="mx-auto my-12 max-w-xl space-y-4 rounded-2xl border border-border bg-card p-6">
            <h1 className="text-2xl font-bold text-foreground">
              404 · Không tìm thấy trang
            </h1>
            <p className="text-base text-muted-foreground">
              Đường dẫn bạn truy cập không tồn tại trong hệ thống.
            </p>
            <Link
              to="/"
              className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-sky-800"
            >
              Về trang chủ
            </Link>
          </section>
        ),
      },
    ],
  },
  {
    path: '/admin',
    Component: AdminLayout,
    errorElement: <ErrorPage />,
    children: [
      { index: true, lazy: placeholder },
      {
        path: 'bookings',
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/admin-bookings-page')
          ).default,
        }),
      },
      {
        path: 'check-in',
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/admin-checkin-page')
          ).default,
        }),
      },
      {
        path: 'showtimes/:showtimeId/audience',
        lazy: async () => ({
          Component: (
            await import('./features/bookings/pages/admin-checkin-page')
          ).default,
        }),
      },
      ...['users', 'movies', 'cinemas', 'reports'].map((path) => ({
        path,
        lazy: placeholder,
      })),
    ],
  },
]);
