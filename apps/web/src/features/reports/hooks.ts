import { useQuery } from '@tanstack/react-query';
import type { ReportsSummaryQuery } from '@skycinema/contracts';
import { useAuth } from '../auth/auth-context';
import { fetchReportFilters, fetchReportsSummary } from './api';

export function useReportFilters() {
  const { accessToken, user } = useAuth();
  return useQuery({
    queryKey: ['admin-report-filters', user?.id, user?.role, user?.cinemaIds],
    queryFn: () => fetchReportFilters(accessToken),
    enabled: Boolean(accessToken),
  });
}

export function useReportsSummary(
  query: ReportsSummaryQuery,
  options?: { enabled?: boolean },
) {
  const { accessToken, user } = useAuth();
  return useQuery({
    queryKey: [
      'admin-reports-summary',
      user?.id ?? null,
      user?.role,
      user?.cinemaIds,
      query,
    ],
    queryFn: () => fetchReportsSummary(query, accessToken),
    enabled: Boolean(accessToken) && (options?.enabled ?? true),
  });
}
