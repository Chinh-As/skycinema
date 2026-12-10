import type { Movie } from '../features/movies/types';

type MovieSeed = Omit<
  Movie,
  | 'posterUrl'
  | 'backdropUrl'
  | 'trailerUrl'
  | 'director'
  | 'cast'
  | 'originalTitle'
> &
  Partial<Pick<Movie, 'trailerUrl' | 'director' | 'cast' | 'originalTitle'>>;

const SEEDS: MovieSeed[] = [
  {
    id: 'demo-movie-01',
    title: 'Mùa Hoa Đá',
    description:
      'Mùa hoa nở, một cô gái trở về bản làng vùng cao để tìm lại khu vườn của mẹ. Những người giữ vườn giúp cô lần theo câu chuyện gia đình.',
    durationMinutes: 98,
    releaseDate: '2026-12-18',
    ageRating: 'T13',
    status: 'active',
    genreIds: ['demo-genre-01'],
    featuredRank: 2,
  },
  {
    id: 'demo-movie-02',
    title: 'Qua Tầng Mây',
    description:
      'Một người thợ chụp ảnh già lên đỉnh núi lần cuối để bắt khoảnh khắc biển mây mà ông đã chờ suốt ba mươi năm.',
    durationMinutes: 112,
    releaseDate: '2026-12-05',
    ageRating: 'P',
    status: 'active',
    genreIds: ['demo-genre-02', 'demo-genre-01'],
    featuredRank: 3,
  },
  {
    id: 'demo-movie-03',
    title: 'Dưới Lòng Biển',
    description:
      'Hành trình của đội thợ lặn ghi lại đời sống rạn san hô miền Trung trong một mùa biển động.',
    durationMinutes: 105,
    releaseDate: '2026-12-11',
    ageRating: 'P',
    status: 'active',
    genreIds: ['demo-genre-03'],
    featuredRank: 4,
  },
  {
    id: 'demo-movie-04',
    title: 'Dấu Chân Rừng Già',
    description:
      'Một nữ kiểm lâm trẻ lần theo dấu chân lạ giữa cánh rừng nguyên sinh trước mùa mưa lũ.',
    durationMinutes: 108,
    releaseDate: '2026-12-12',
    ageRating: 'T13',
    status: 'active',
    genreIds: ['demo-genre-02'],
    featuredRank: 5,
  },
  {
    id: 'demo-movie-05',
    title: 'Đêm Qua Phố',
    description:
      'Một đêm mưa ở thành phố, người tài xế xe ôm vô tình trở thành nhân chứng duy nhất của một vụ trộm.',
    durationMinutes: 96,
    releaseDate: '2026-12-13',
    ageRating: 'T16',
    status: 'active',
    genreIds: ['demo-genre-07'],
    featuredRank: 6,
  },
  {
    id: 'demo-movie-06',
    title: 'Gió Đầu Mùa',
    description:
      'Cô bé tám tuổi cùng ông nội làm chiếc diều lớn nhất làng để kịp hội thả diều đầu mùa gió.',
    durationMinutes: 101,
    releaseDate: '2026-12-04',
    ageRating: 'P',
    status: 'active',
    genreIds: ['demo-genre-05'],
    featuredRank: 7,
  },
  {
    id: 'demo-movie-07',
    title: 'Bến Nắng',
    description:
      'Gia đình ngư dân giữ con thuyền cũ qua mùa bão và học cách bắt đầu lại sau mất mát.',
    durationMinutes: 110,
    releaseDate: '2026-11-28',
    ageRating: 'K',
    status: 'active',
    genreIds: ['demo-genre-05', 'demo-genre-01'],
    featuredRank: null,
  },
  {
    id: 'demo-movie-08',
    title: 'Dư Âm',
    description:
      'Nữ nghệ sĩ cello mất dần thính lực chuẩn bị cho buổi hòa nhạc cuối cùng của dàn nhạc.',
    durationMinutes: 94,
    releaseDate: '2026-12-15',
    ageRating: 'T13',
    status: 'active',
    genreIds: ['demo-genre-06', 'demo-genre-01'],
    featuredRank: 8,
  },
  {
    id: 'demo-movie-09',
    title: 'Sao Đỏ',
    description:
      'Một phi hành gia lần theo tín hiệu lạ giữa những thung lũng trên Sao Hỏa.',
    durationMinutes: 116,
    releaseDate: '2026-12-25',
    ageRating: 'T13',
    status: 'active',
    genreIds: ['demo-genre-04'],
    featuredRank: 1,
  },
  {
    id: 'demo-movie-10',
    title: 'Chuyến Tàu Xuân',
    description:
      'Những hành khách xa lạ gặp nhau trên chuyến tàu đêm cuối cùng trước Tết và cùng giữ một bí mật nhỏ.',
    durationMinutes: 103,
    releaseDate: '2027-01-08',
    ageRating: 'P',
    status: 'active',
    genreIds: ['demo-genre-05'],
    featuredRank: 9,
  },
  {
    id: 'demo-movie-11',
    title: 'Lối Về Cao Nguyên',
    description:
      'Hai anh em đi bộ xuyên cao nguyên để đưa con chó già của cha về nhà.',
    durationMinutes: 92,
    releaseDate: '2027-01-15',
    ageRating: 'P',
    status: 'draft',
    genreIds: ['demo-genre-01'],
    featuredRank: null,
  },
  {
    id: 'demo-movie-12',
    title: 'Chiều Trên Biển',
    description:
      'Ba thế hệ phụ nữ trong một gia đình làng chài cùng nhìn lại mùa biển năm ấy.',
    durationMinutes: 104,
    releaseDate: '2026-11-20',
    ageRating: 'K',
    status: 'inactive',
    genreIds: ['demo-genre-05'],
    featuredRank: null,
  },
];

export const MOVIES: Movie[] = SEEDS.map((seed) => ({
  originalTitle: null,
  trailerUrl: null,
  director: null,
  cast: null,
  ...seed,
  posterUrl: null,
  backdropUrl: null,
}));
