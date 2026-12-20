import {
  Navigate,
  Outlet,
  useLocation,
  useOutletContext,
} from 'react-router-dom';
import { useAuth } from '../../auth/auth-context';
import { EmptyState } from '../../../components/ui/empty-state';
import { createCoreCinemaApi, type CinemaAdminApi } from '../api/cinemas-api';
import { createSchedulingApi } from '../api/scheduling-api';

type CinemaAdminContext = {
  api: CinemaAdminApi;
  schedule: ReturnType<typeof createSchedulingApi>;
  isAdmin: boolean;
  queryKey: readonly string[];
};
export function useCinemaAdmin() {
  return useOutletContext<CinemaAdminContext>();
}

export default function CinemaAdminLayout() {
  const { user, accessToken } = useAuth();
  const { pathname, search } = useLocation();
  if (!accessToken || !user)
    return (
      <Navigate
        replace
        to={'/login?returnTo=' + encodeURIComponent(pathname + search)}
      />
    );
  const isAdmin = user.role === 'admin';
  if (!isAdmin && (user.role !== 'manager' || /\/combos\/*$/i.test(pathname)))
    return <EmptyState title="Bạn không có quyền truy cập trang này" />;
  const context: CinemaAdminContext = {
    api: createCoreCinemaApi(accessToken),
    schedule: createSchedulingApi(accessToken),
    isAdmin,
    queryKey: ['admin', 'cinemas', user.id, user.role, ...user.cinemaIds],
  };
  return <Outlet context={context} />;
}
