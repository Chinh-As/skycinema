import { useRelatedMovies } from '../hooks/use-movies';
import type { MovieLinkState } from './movie-card';
import { MovieGrid } from './movie-grid';

export function RelatedMovies({
  movieId,
  linkState,
}: {
  movieId: string;
  linkState?: MovieLinkState;
}) {
  const { data: movies } = useRelatedMovies(movieId);
  if (!movies?.length) return null;

  return (
    <section
      aria-labelledby="related-movies"
      className="mt-10 border-t border-border pt-8 md:mt-12"
    >
      <h2
        id="related-movies"
        className="mb-6 font-display text-[34px] leading-tight text-foreground md:text-[38px]"
      >
        Phim cùng thể loại
      </h2>
      <MovieGrid
        movies={movies}
        linkState={linkState}
        className="md:grid-cols-4"
      />
    </section>
  );
}
