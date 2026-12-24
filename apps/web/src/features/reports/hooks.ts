import { useQuery } from '@tanstack/react-query';
import type { ReportsSummaryQuery } from '@skycinema/contracts';
import { useAuth } from '../auth/auth-context';
import { fetchReportsSummary } from './api';

export function useReportsSummary(
  query: ReportsSummaryQuery,
  options?: { enabled?: boolean },
) {
  const { accessToken, user } = useAuth();
  return useQuery({
    queryKey: ['admin-reports-summary', user?.id ?? null, query],
    queryFn: () => fetchReportsSummary(query, accessToken),
    enabled: Boolean(accessToken) && (options?.enabled ?? true),
  });
}
