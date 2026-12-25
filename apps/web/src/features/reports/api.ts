import {
  reportFiltersResponseSchema,
  reportsSummaryResponseSchema,
  type ReportsExportQuery,
  type ReportsSummaryQuery,
  type ReportsSummaryResponse,
} from '@skycinema/contracts';
import { apiClient } from '../../lib/api';

function toQueryString(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) search.set(k, v);
  }
  return search.toString();
}

export async function fetchReportFilters(accessToken?: string | null) {
  const res = await apiClient.get('/admin/reports/filters', {
    schema: reportFiltersResponseSchema,
    accessToken: accessToken ?? undefined,
  });
  return res.data;
}

export async function fetchReportsSummary(
  query: ReportsSummaryQuery,
  accessToken?: string | null,
): Promise<ReportsSummaryResponse['data']> {
  const qs = toQueryString({
    from: query.from,
    to: query.to,
    cinemaId: query.cinemaId,
    movieId: query.movieId,
    granularity: query.granularity,
  });
  const res = await apiClient.get(`/admin/reports/summary?${qs}`, {
    schema: reportsSummaryResponseSchema,
    accessToken: accessToken ?? undefined,
  });
  return res.data;
}

export async function downloadReportsCsv(
  query: ReportsExportQuery,
  accessToken?: string | null,
): Promise<void> {
  const base = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/+$/, '');
  const qs = toQueryString({
    from: query.from,
    to: query.to,
    cinemaId: query.cinemaId,
    movieId: query.movieId,
  });
  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await fetch(`${base}/admin/reports/export.csv?${qs}`, {
    method: 'GET',
    credentials: 'include',
    headers,
  });
  if (!response.ok) {
    throw new Error('Không thể xuất báo cáo CSV lúc này.');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `skycinema-report-${query.from}-${query.to}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
