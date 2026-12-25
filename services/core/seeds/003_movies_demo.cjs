const genreId = (n) =>
  `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
const movieId = (n) =>
  `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;

const posterUrl = (slug) => `/images/posters/${slug}.webp`;

const GENRES = [
  { n: 1, name: 'Tâm lý', slug: 'tam-ly' },
  { n: 2, name: 'Phiêu lưu', slug: 'phieu-luu' },
  { n: 3, name: 'Tài liệu', slug: 'tai-lieu' },
  { n: 4, name: 'Viễn tưởng', slug: 'vien-tuong' },
  { n: 5, name: 'Gia đình', slug: 'gia-dinh' },
  { n: 6, name: 'Âm nhạc', slug: 'am-nhac' },
  { n: 7, name: 'Hình sự', slug: 'hinh-su' },
];

const MOVIES = [
  {
    n: 1,
    title: 'Mùa Hoa Đá',
    description:
      'Mùa hoa nở, một cô gái trở về bản làng vùng cao để tìm lại khu vườn của mẹ. Những người giữ vườn giúp cô lần theo câu chuyện gia đình.',
    duration: 98,
    releaseOffset: -2,
    ageRating: 'T13',
    status: 'active',
    genres: [1],
    featuredRank: 2,
    poster: posterUrl('mua-hoa-da'),
  },
  {
    n: 2,
    title: 'Qua Tầng Mây',
    description:
      'Một người thợ chụp ảnh già lên đỉnh núi lần cuối để bắt khoảnh khắc biển mây mà ông đã chờ suốt ba mươi năm.',
    duration: 112,
    releaseOffset: -15,
    ageRating: 'P',
    status: 'active',
    genres: [2, 1],
    featuredRank: 3,
    poster: posterUrl('qua-tang-may'),
  },
  {
    n: 3,
    title: 'Dưới Lòng Biển',
    description:
      'Hành trình của đội thợ lặn ghi lại đời sống rạn san hô miền Trung trong một mùa biển động.',
    duration: 105,
    releaseOffset: -9,
    ageRating: 'P',
    status: 'active',
    genres: [3],
    featuredRank: 4,
    poster: posterUrl('duoi-long-bien'),
  },
  {
    n: 4,
    title: 'Dấu Chân Rừng Già',
    description:
      'Một nữ kiểm lâm trẻ lần theo dấu chân lạ giữa cánh rừng nguyên sinh trước mùa mưa lũ.',
    duration: 108,
    releaseOffset: -8,
    ageRating: 'T13',
    status: 'active',
    genres: [2],
    featuredRank: 5,
    poster: posterUrl('dau-chan-rung-gia'),
  },
  {
    n: 5,
    title: 'Đêm Qua Phố',
    description:
      'Một đêm mưa ở thành phố, người tài xế xe ôm vô tình trở thành nhân chứng duy nhất của một vụ trộm.',
    duration: 96,
    releaseOffset: -7,
    ageRating: 'T16',
    status: 'active',
    genres: [7],
    featuredRank: 6,
    poster: posterUrl('dem-qua-pho'),
  },
  {
    n: 6,
    title: 'Gió Đầu Mùa',
    description:
      'Cô bé tám tuổi cùng ông nội làm chiếc diều lớn nhất làng để kịp hội thả diều đầu mùa gió.',
    duration: 101,
    releaseOffset: -16,
    ageRating: 'P',
    status: 'active',
    genres: [5],
    featuredRank: 7,
    poster: posterUrl('gio-dau-mua'),
  },
  {
    n: 7,
    title: 'Bến Nắng',
    description:
      'Gia đình ngư dân giữ con thuyền cũ qua mùa bão và học cách bắt đầu lại sau mất mát.',
    duration: 110,
    releaseOffset: -22,
    ageRating: 'K',
    status: 'active',
    genres: [5, 1],
    featuredRank: null,
    poster: posterUrl('ben-nang'),
  },
  {
    n: 8,
    title: 'Dư Âm',
    description:
      'Nữ nghệ sĩ cello mất dần thính lực chuẩn bị cho buổi hòa nhạc cuối cùng của dàn nhạc.',
    duration: 94,
    releaseOffset: -5,
    ageRating: 'T13',
    status: 'active',
    genres: [6, 1],
    featuredRank: 8,
    poster: posterUrl('du-am'),
  },
  {
    n: 9,
    title: 'Sao Đỏ',
    description:
      'Một phi hành gia lần theo tín hiệu lạ giữa những thung lũng trên Sao Hỏa.',
    duration: 116,
    releaseOffset: 5,
    ageRating: 'T13',
    status: 'active',
    genres: [4],
    featuredRank: 1,
    poster: posterUrl('sao-do'),
  },
  {
    n: 10,
    title: 'Chuyến Tàu Xuân',
    description:
      'Những hành khách xa lạ gặp nhau trên chuyến tàu đêm cuối cùng trước Tết và cùng giữ một bí mật nhỏ.',
    duration: 103,
    releaseOffset: 19,
    ageRating: 'P',
    status: 'active',
    genres: [5],
    featuredRank: 9,
    poster: posterUrl('chuyen-tau-xuan'),
  },
  {
    n: 11,
    title: 'Lối Về Cao Nguyên',
    description:
      'Hai anh em đi bộ xuyên cao nguyên để đưa con chó già của cha về nhà.',
    duration: 92,
    releaseOffset: 26,
    ageRating: 'P',
    status: 'draft',
    genres: [1],
    featuredRank: null,
    poster: null,
  },
  {
    n: 12,
    title: 'Chiều Trên Biển',
    description:
      'Ba thế hệ phụ nữ trong một gia đình làng chài cùng nhìn lại mùa biển năm ấy.',
    duration: 104,
    releaseOffset: -30,
    ageRating: 'K',
    status: 'inactive',
    genres: [5],
    featuredRank: null,
    poster: null,
  },
];

const todayInVietnam = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date(),
  );

const addDays = (isoDate, days) => {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

exports.seed = async function (knex) {
  const today = todayInVietnam();

  await knex.transaction(async (trx) => {
    await trx('genres')
      .insert(
        GENRES.map((genre) => ({
          id: genreId(genre.n),
          name: genre.name,
          slug: genre.slug,
        })),
      )
      .onConflict()
      .ignore();

    const insertedMovies = await trx('movies')
      .insert(
        MOVIES.map((movie) => ({
          id: movieId(movie.n),
          title: movie.title,
          description: movie.description,
          duration_minutes: movie.duration,
          release_date: addDays(today, movie.releaseOffset),
          age_rating: movie.ageRating,
          status: movie.status,
          featured_rank: movie.featuredRank,
          poster_url: movie.poster,
        })),
      )
      .onConflict()
      .ignore()
      .returning('id');

    for (const movie of MOVIES.filter(({ poster }) => poster !== null)) {
      await trx('movies')
        .where({ id: movieId(movie.n), title: movie.title })
        .whereNull('poster_url')
        .update({ poster_url: movie.poster });
    }

    const newMovieIds = new Set(insertedMovies.map((row) => row.id));
    if (newMovieIds.size === 0) return;

    const storedGenres = await trx('genres')
      .whereIn(
        'slug',
        GENRES.map((genre) => genre.slug),
      )
      .orWhereIn(
        'id',
        GENRES.map((genre) => genreId(genre.n)),
      )
      .select('id', 'slug');
    const idBySlug = new Map(storedGenres.map((row) => [row.slug, row.id]));
    const storedIds = new Set(storedGenres.map((row) => row.id));

    const resolveGenreId = (n) => {
      const genre = GENRES.find((item) => item.n === n);
      const fixedId = genreId(n);
      return (
        idBySlug.get(genre.slug) ?? (storedIds.has(fixedId) ? fixedId : null)
      );
    };

    const links = MOVIES.filter((movie) => newMovieIds.has(movieId(movie.n)))
      .flatMap((movie) =>
        movie.genres.map((n) => ({
          movie_id: movieId(movie.n),
          genre_id: resolveGenreId(n),
        })),
      )
      .filter((link) => link.genre_id !== null);

    if (links.length === 0) return;

    await trx('movie_genres')
      .insert(links)
      .onConflict(['movie_id', 'genre_id'])
      .ignore();
  });
};
