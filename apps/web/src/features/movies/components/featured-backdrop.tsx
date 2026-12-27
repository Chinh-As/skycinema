import { useState } from 'react';
import { cn } from '../../../lib/utils';
import type { MovieDetail } from '../types';
import { PosterArt } from './poster';

const TMDB_WIDE = /^(https:\/\/image\.tmdb\.org\/t\/p\/)w1280\//;

function backdropSrcSet(url: string) {
  if (!TMDB_WIDE.test(url)) return undefined;
  return `${url.replace(TMDB_WIDE, '$1w780/')} 780w, ${url} 1280w`;
}

export function BackdropLayer({
  movie,
  active = true,
  loading = 'lazy',
  sizes = '(min-width: 768px) 680px, 100vw',
}: {
  movie: MovieDetail;
  active?: boolean;
  loading?: 'lazy' | 'eager';
  sizes?: string;
}) {
  const [failed, setFailed] = useState<readonly string[]>([]);
  const usable = (url: string | null) =>
    url !== null && !failed.includes(url) ? url : null;
  const backdrop = usable(movie.backdropUrl);
  const poster = usable(movie.posterUrl);
  const src = backdrop ?? poster;

  return (
    <div
      className={cn(
        'absolute inset-0 overflow-hidden motion-safe:transition-opacity motion-safe:duration-500 motion-safe:starting:opacity-0',
        active ? 'opacity-100' : 'opacity-0',
      )}
    >
      {src ? (
        <img
          key={src}
          src={src}
          srcSet={backdropSrcSet(src)}
          sizes={sizes}
          alt=""
          loading={loading}
          decoding="async"
          onError={() => setFailed((urls) => [...urls, src])}
          className={cn(
            'size-full object-cover',
            !backdrop && 'scale-125 opacity-80 blur-2xl',
          )}
        />
      ) : (
        <PosterArt seed={movie.id} title={movie.title} variant="banner" />
      )}
    </div>
  );
}

type FeaturedBackdropProps = {
  movie: MovieDetail;
  next?: MovieDetail;
};

export function FeaturedBackdrop({ movie, next }: FeaturedBackdropProps) {
  const [shown, setShown] = useState<readonly MovieDetail[]>([movie]);
  if (shown[0]?.id !== movie.id) setShown([movie, ...shown.slice(0, 1)]);

  const layers = new Map(
    [...shown, movie, ...(next ? [next] : [])].map((item) => [item.id, item]),
  );

  return (
    <div
      aria-hidden="true"
      className="featured-backdrop pointer-events-none relative -z-10 aspect-video md:absolute md:inset-y-0 md:right-0 md:max-w-[68%]"
    >
      {[...layers.values()]
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((item) => (
          <BackdropLayer
            key={item.id}
            movie={item}
            active={item.id === movie.id}
          />
        ))}
    </div>
  );
}
