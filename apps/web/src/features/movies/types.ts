import type { ScheduleItem } from '@skycinema/contracts';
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

export type ReleaseState = 'now-showing' | 'coming-soon';

export type NextShowtime = {
  id: string;
  startsAt: string;
  cinemaName: string;
};

export type MovieListItem = Movie & {
  releaseState: ReleaseState;
  nextShowtime?: NextShowtime | null;
};

export type MovieDetail = MovieListItem & { genres: Genre[] };

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
};

export type Cinema = {
  id: string;
  name: string;
};

export type ShowtimeMovie = {
  id: string;
  title: string;
  dates: string[];
};

export type ShowtimeFormat = '2D' | '3D' | 'IMAX';

export type Showtime = {
  id: string;
  movieId: string;
  cinemaId: string;
  roomName: string;
  format: ShowtimeFormat;
  startsAt: string;
  endsAt?: string;
  priceFrom: number;
  prices?: ScheduleItem['prices'];
  soldOut: boolean;
  almostFull?: boolean;
  onlineBookingClosed?: boolean;
};

export type ShowtimeWithMovie = Showtime & {
  movie: Pick<
    Movie,
    'id' | 'title' | 'ageRating' | 'durationMinutes' | 'posterUrl'
  >;
};
