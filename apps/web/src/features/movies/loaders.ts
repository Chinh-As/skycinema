import type {
  LoaderFunctionArgs,
  ShouldRevalidateFunctionArgs,
} from 'react-router';
import { DEMO_STATES, type DemoState } from '../../hooks/use-demo-state';
import { demoResponse } from '../../lib/demo-response';
import { queryClient } from '../../lib/query-client';
import { parseMovieFilters } from './movie-filters';
import {
  movieListParams,
  movieQueries,
  MOVIES_PAGE_SIZE,
  showtimeQueries,
} from './queries';

const ignoreError = () => undefined;

export function revalidateOnPathChange({
  currentUrl,
  nextUrl,
}: ShouldRevalidateFunctionArgs) {
  return currentUrl.pathname !== nextUrl.pathname;
}

function prefetchShowtimeFilters() {
  void queryClient.query(showtimeQueries.dates()).catch(ignoreError);
  void queryClient.query(showtimeQueries.cinemas()).catch(ignoreError);
}

export function homeLoader() {
  void queryClient.query(movieQueries.featured()).catch(ignoreError);
  void queryClient
    .query(
      movieQueries.list({
        releaseState: 'now-showing',
        pageSize: MOVIES_PAGE_SIZE,
      }),
    )
    .catch(ignoreError);
  return null;
}

export function moviesLoader({ request }: LoaderFunctionArgs) {
  const filters = parseMovieFilters(new URL(request.url).searchParams);
  void queryClient
    .query(movieQueries.list(movieListParams(filters)))
    .catch(ignoreError);
  void queryClient.query(movieQueries.genres()).catch(ignoreError);
  prefetchShowtimeFilters();
  return null;
}

export function showtimesLoader() {
  prefetchShowtimeFilters();
  void queryClient.query(showtimeQueries.movies()).catch(ignoreError);
  return null;
}

function demoStateOf(request: Request): DemoState | undefined {
  if (!import.meta.env.DEV) return undefined;
  const state = new URL(request.url).searchParams.get('_state');
  return DEMO_STATES.find((value) => value === state);
}

export async function movieDetailLoader({
  params,
  request,
}: LoaderFunctionArgs) {
  const query = movieQueries.detail(params.movieId ?? '');
  const demoState = demoStateOf(request);

  function cancel() {
    void queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
  }
  request.signal.addEventListener('abort', cancel, { once: true });

  try {
    void queryClient
      .query(showtimeQueries.list({ movieId: params.movieId }))
      .catch(ignoreError);
    prefetchShowtimeFilters();

    const movie = await (demoState
      ? demoResponse(demoState, null)
      : queryClient.query(query));
    if (!movie) {
      throw new Response(null, { status: 404, statusText: 'Not Found' });
    }
    return { movie };
  } finally {
    request.signal.removeEventListener('abort', cancel);
  }
}
