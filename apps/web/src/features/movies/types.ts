import type { AgeRating } from '../../components/ui/age-rating-badge';

export type MovieStatus = 'draft' | 'active' | 'inactive';

export type Genre = {
  id: string;
  name: string;
  slug: string;
};

export type Movie = {
  id: string;
  title: string;
  originalTitle: string | null;
  description: string;
  durationMinutes: number;
  releaseDate: string;
  ageRating: AgeRating;
  status: MovieStatus;
  genreIds: string[];
  posterUrl: string | null;
  backdropUrl: string | null;
  trailerUrl: string | null;
  director: string | null;
  cast: string | null;
  featuredRank: number | null;
};

export type Cinema = {
  id: string;
  name: string;
};

export type ShowtimeFormat = '2D' | '3D' | 'IMAX';

export type Showtime = {
  id: string;
  movieId: string;
  cinemaId: string;
  roomName: string;
  format: ShowtimeFormat;
  startsAt: string;
  priceFrom: number;
  soldOut: boolean;
};
