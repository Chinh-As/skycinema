import { useRelatedMovies } from '../hooks/use-movies';
import type { MovieLinkState } from './movie-card';
import { MovieListing } from './movie-listing-card';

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
    <section aria-labelledby="related-movies" className="mt-12 md:mt-14">
      <h2
        id="related-movies"
        className="mb-5 font-display text-[30px] leading-tight text-foreground md:text-[36px]"
      >
        Phim cùng thể loại
      </h2>
      <MovieListing movies={movies.slice(0, 4)} linkState={linkState} />
    </section>
  );
}
