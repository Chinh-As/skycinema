import { useQuery } from '@tanstack/react-query';
import { moviesApi, type MovieListParams } from '../api/movies-api';
import { movieKeys } from './query-keys';

export function useMovieList(params: MovieListParams) {
  return useQuery({
    queryKey: movieKeys.list(params),
    queryFn: () => moviesApi.list(params),
  });
}

export function useFeaturedMovies() {
  return useQuery({
    queryKey: movieKeys.featured(),
    queryFn: moviesApi.featured,
  });
}
