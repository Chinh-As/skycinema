import { createBrowserRouter, Link, useRouteError } from 'react-router-dom';
import { CustomerLayout } from './layouts/customer-layout';
import { AdminLayout } from './layouts/admin-layout';
function ErrorPage() {
  useRouteError();
  return (
    <main className="shell hero">
      <h1>Không thể mở trang</h1>
      <p>Vui lòng thử lại hoặc về trang chủ.</p>
      <Link to="/">Về trang chủ</Link>
    </main>
  );
}
const placeholder = async () => ({
  Component: (await import('./pages/placeholder')).default,
});
const devRoutes = import.meta.env.DEV
  ? [
      {
        path: '/_ui',
        lazy: async () => ({
          Component: (await import('./pages/ui-kit')).default,
        }),
      },
    ]
  : [];
export const router = createBrowserRouter([
  ...devRoutes,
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
      ...[
        'movies',
        'movies/:id',
        'login',
        'register',
        'profile',
        'bookings',
        'bookings/:id',
        'payments',
        'payments/result',
      ].map((path) => ({ path, lazy: placeholder })),
      {
        path: '*',
        element: (
          <section className="hero">
            <h1>404 · Không tìm thấy trang</h1>
            <Link to="/">Về trang chủ</Link>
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
      ...['users', 'movies', 'cinemas', 'bookings', 'reports'].map((path) => ({
        path,
        lazy: placeholder,
      })),
    ],
  },
]);
