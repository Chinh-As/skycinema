import { useState } from 'react';
import {
  LOGO_CLOUD_PATH,
  LOGO_STAND_PATH,
} from '../../../components/brand/logo';
import { cn } from '../../../lib/utils';

const PALETTES = [
  ['#9cc9dc', '#2f6f95', '#0f3b5f'],
  ['#f0a27a', '#8a4f7d', '#3b2a5a'],
  ['#b7cf9a', '#3f6b4f', '#1d3b2f'],
  ['#f2b36b', '#9c3b2e', '#4a1f24'],
  ['#c3b6e0', '#4a4f8a', '#1f2747'],
  ['#e7d6a8', '#3f7f7a', '#24413f'],
] as const;

function paletteFor(seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return PALETTES[hash % PALETTES.length];
}

type PosterArtProps = {
  seed: string;
  title: string;
  variant?: 'poster' | 'banner';
  className?: string;
};

export function PosterArt({
  seed,
  title,
  variant = 'poster',
  className,
}: PosterArtProps) {
  const palette = paletteFor(seed) ?? ['#9cc9dc', '#2f6f95', '#0f3b5f'];
  const [light, mid, dark] = palette;
  const isBanner = variant === 'banner';

  return (
    <div
      aria-hidden="true"
      className={cn('relative size-full overflow-hidden', className)}
      style={{
        backgroundImage: isBanner
          ? `linear-gradient(100deg, ${dark} 0%, ${dark} 30%, ${mid} 68%, ${light} 100%)`
          : `linear-gradient(165deg, ${light} 0%, ${mid} 48%, ${dark} 100%)`,
      }}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={0.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={cn(
          'absolute text-white/25',
          isBanner
            ? 'top-1/2 right-[6%] h-[150%] -translate-y-1/2'
            : '-top-[6%] -right-[18%] w-[90%]',
        )}
      >
        <path d={LOGO_CLOUD_PATH} />
        <path d={LOGO_STAND_PATH} />
      </svg>
      {!isBanner && (
        <div className="absolute inset-x-0 bottom-0 grid gap-1 bg-linear-to-t from-black/45 to-transparent p-3 pt-10 sm:p-4 sm:pt-12">
          <span className="text-[10px] font-semibold tracking-[0.18em] text-white/75 uppercase">
            SkyCinema
          </span>
          <span className="line-clamp-3 font-display text-xl leading-tight text-cream sm:text-2xl">
            {title}
          </span>
        </div>
      )}
    </div>
  );
}

type PosterProps = {
  movie: { id: string; title: string; posterUrl: string | null };
  alt?: string;
  loading?: 'lazy' | 'eager';
  className?: string;
  imageClassName?: string;
};

export function Poster({
  movie,
  alt = '',
  loading = 'lazy',
  className,
  imageClassName,
}: PosterProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = movie.posterUrl !== null && failedUrl !== movie.posterUrl;

  return (
    <div
      className={cn(
        'relative aspect-[2/3] overflow-hidden rounded-poster bg-muted',
        className,
      )}
    >
      {showImage ? (
        <img
          src={movie.posterUrl ?? undefined}
          alt={alt}
          loading={loading}
          decoding="async"
          width={400}
          height={600}
          onError={() => setFailedUrl(movie.posterUrl)}
          className={cn('size-full object-cover', imageClassName)}
        />
      ) : (
        <PosterArt
          seed={movie.id}
          title={movie.title}
          className={imageClassName}
        />
      )}
    </div>
  );
}
