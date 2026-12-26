const genreId = (n) =>
  `00000000-0000-4000-8000-0000000002${String(n).padStart(2, '0')}`;
const movieId = (n) =>
  `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;

const GENRES = [
  {
    n: 11,
    name: 'Phim Gia Đình',
    slug: 'phim-gia-dinh',
  },
  {
    n: 12,
    name: 'Phim Giả Tượng',
    slug: 'phim-gia-tuong',
  },
  {
    n: 13,
    name: 'Phim Hài',
    slug: 'phim-hai',
  },
  {
    n: 14,
    name: 'Phim Hoạt Hình',
    slug: 'phim-hoat-hinh',
  },
  {
    n: 15,
    name: 'Phim Phiêu Lưu',
    slug: 'phim-phieu-luu',
  },
  {
    n: 16,
    name: 'Phim Chính Kịch',
    slug: 'phim-chinh-kich',
  },
  {
    n: 17,
    name: 'Phim Gây Cấn',
    slug: 'phim-gay-can',
  },
  {
    n: 18,
    name: 'Phim Hành Động',
    slug: 'phim-hanh-dong',
  },
  {
    n: 19,
    name: 'Phim Khoa Học Viễn Tưởng',
    slug: 'phim-khoa-hoc-vien-tuong',
  },
  {
    n: 20,
    name: 'Phim Hình Sự',
    slug: 'phim-hinh-su',
  },
  {
    n: 21,
    name: 'Phim Kinh Dị',
    slug: 'phim-kinh-di',
  },
];

const MOVIES = [
  {
    n: 1,
    title: 'Hexed: Thế Giới Phép Thuật',
    originalTitle: 'Hexed',
    description:
      'Một cô gái tuổi teen khác biệt phát hiện mình sở hữu những năng lực phép thuật bí mật. Khi sức mạnh ấy được giải phóng, cô bị cuốn vào một hành trình choáng ngợp qua thế giới ẩn giấu của các phù thủy.',
    duration: 103,
    releaseDate: '2026-11-25',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 4,
    genres: [11, 12, 13, 14, 15],
    director: 'Jason Hand, ฝน วีระสุนทร',
    cast: 'Hailee Steinfeld, Rashida Jones, Jodie Foster, Walton Goggins, Henry Winkler, Dan Stevens, Brett Gelman, Tracey Ullman, Stephen Fry, Samson Kayo',
    poster: 'https://image.tmdb.org/t/p/w500/kaujVsr4qhsVyQurU1TDG4y477I.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/wdjW11Tp4w9EfDBxbjyBJvDVHDA.jpg',
    trailer: 'https://www.youtube.com/watch?v=9ke5KSOUl-U',
  },
  {
    n: 2,
    title: 'Khởi Nguyên Giáng Sinh',
    originalTitle: 'Zero A.D.: The Birth of Christ',
    description:
      'Khởi Nguyên Giáng Sinh theo chân hành trình sinh tử của bà Ma-ri-a và ông Giu-se khi phải chạy trốn khỏi cuộc truy sát tàn bạo của vua Hê-rô-đê - kẻ ra lệnh truy sát những trẻ thơ vô tội tại Bê-lem nhằm ngăn chặn sự xuất hiện của vị vua đã được tiên tri. Trước hiểm họa cận kề đang đe dọa Hài Nhi Giê-su, đôi vợ chồng trẻ buộc phải vượt qua hành trình đầy hiểm nguy, nơi đức tin, lòng can đảm và tình yêu thương bị thử thách đến tận cùng. Đón xem Khởi Nguyên Giáng Sinh tại rạp để trải nghiệm câu chuyện sử thi bi tráng đầy kịch tính về sự ra đời của Đấng Cứu Độ và hành trình bảo vệ hy vọng giữa bóng tối tàn khốc.',
    duration: 115,
    releaseDate: '2026-12-03',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 9,
    genres: [16, 17],
    director: 'Alejandro Monteverde',
    cast: 'Deva Cassel, Jamie Ward, Jim Caviezel, Sam Worthington, Ben Mendelsohn, Gael García Bernal, James Oliver Wheatley, Yahya Mahayni, Marco Khan, Valentina Kamenova',
    poster: 'https://image.tmdb.org/t/p/w500/vgE0JH4MS3NF6IBeXFpskEPlVzu.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/mH4RXqdkpOzdV3730HDfssPUQvb.jpg',
    trailer: 'https://www.youtube.com/watch?v=lRF1Etsd4wo',
  },
  {
    n: 3,
    title: 'Avengers: Ngày Tận Thế',
    originalTitle: 'Avengers: Doomsday',
    description:
      'Avengers: Doomsday theo chân những người hùng được yêu mến đến từ ba vũ trụ khác nhau, khi họ bị cuốn vào một hành trình va chạm sinh tử và phải đối mặt với một mối đe dọa mang tính sống còn chưa từng có trong lịch sử.',
    duration: 165,
    releaseDate: '2026-12-16',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 1,
    genres: [18, 19, 15],
    director: 'Joe Russo, Anthony Russo',
    cast: 'Robert Downey Jr., Chris Evans, Chris Hemsworth, Pedro Pascal, Paul Rudd, Anthony Mackie, Florence Pugh, Vanessa Kirby, Ebon Moss-Bachrach, Wyatt Russell',
    poster: 'https://image.tmdb.org/t/p/w500/inryWtGNy6AYmZgV8qhMF1F9YUY.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/tXNt66khUBZcusc22INKCeGRr4l.jpg',
    trailer: 'https://www.youtube.com/watch?v=msxsRECi7F8',
  },
  {
    n: 4,
    title: 'Dune: Hành Tinh Cát - Phần Ba',
    originalTitle: 'Dune: Part Three',
    description:
      'Lấy bối cảnh gần hai thập kỷ sau khi Paul Atreides nắm quyền kiểm soát Đế chế, giờ đây, khi đã trở thành một Hoàng đế tàn nhẫn, Paul phải đối mặt với những hậu quả từ chính sự cai trị của mình. Những đồng minh cũ trở lại, những mối đe dọa mới trỗi dậy, và cả sự phản bội luôn lẩn khuất trong bóng tối. Bị ám ảnh bởi viễn cảnh Đế chế sụp đổ cùng sự trở lại của một người anh từng yêu thương, Paul bị cuốn vào một âm mưu hủy diệt - mà trung tâm của bí mật ấy lại chính là Chani. Cuộc nổi dậy dần nhen nhóm, những kẻ thù ngày một áp sát. Chính lúc này đây, Paul sẽ phải đối diện với cái giá thực sự của quyền lực, đánh đổi bằng định mệnh của những người quan trọng nhất cuộc đời anh.',
    duration: 150,
    releaseDate: '2026-12-15',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 2,
    genres: [16, 18, 19],
    director: 'Denis Villeneuve',
    cast: 'Timothée Chalamet, Zendaya, Jason Momoa, Florence Pugh, Anya Taylor-Joy, Robert Pattinson, Dave Whitehead, Ida Brooke, Nakoa-Wolf Momoa, Javier Bardem',
    poster: 'https://image.tmdb.org/t/p/w500/dsxmCGa2gxxtHO20G3T6W5OgcXE.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/Ab0xvjvnZIbqKUItfX08jf1qH17.jpg',
    trailer: 'https://www.youtube.com/watch?v=mWjLTxrXsxk',
  },
  {
    n: 5,
    title: 'Jumanji: Thế Giới Đảo Chiều',
    originalTitle: 'Jumanji: Open World',
    description:
      'Our heroes have escaped the ever-changing jungles of Jumanji before, but this time, the game comes home—as Jumanji breaks free of its console, unleashing its chaos into our world.',
    duration: 121,
    releaseDate: '2026-12-23',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 3,
    genres: [12, 13, 18, 15],
    director: 'Jake Kasdan',
    cast: "Dwayne Johnson, Kevin Hart, Jack Black, Karen Gillan, Alex Wolff, Morgan Turner, Madison Iseman, Ser'Darius Blain, Brittany O'Grady, Burn Gorman",
    poster: 'https://image.tmdb.org/t/p/w500/w1H9Xcb0VbQK5I0cbNSXcfbJTZI.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/a8xudyesPoFALJ7l56MY27MJivu.jpg',
    trailer: 'https://www.youtube.com/watch?v=SLiWA0DIMQw',
  },
  {
    n: 6,
    title: 'Phim Angry Birds 3',
    originalTitle: 'The Angry Birds Movie 3',
    description:
      'Red phải đối mặt với thử thách lớn nhất từ ​​trước đến nay: làm cha… trong khi vẫn phải giải cứu thế giới.',
    duration: 96,
    releaseDate: '2026-12-23',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 6,
    genres: [11, 13, 14, 19, 15],
    director: 'John Rice',
    cast: 'Jason Sudeikis, Josh Gad, Rachel Bloom, Emma Myers, Walker Scobell, Danny McBride, Marcello Hernández, Tim Robinson, Anna Cathcart, Maitreyi Ramakrishnan',
    poster: 'https://image.tmdb.org/t/p/w500/v8U7j1tHZviaZnDRVHpJdppFNtC.jpg',
    backdrop: 'https://image.tmdb.org/t/p/w1280/ieAytQ8YcWEZGQpbBy7vHVddwd.jpg',
    trailer: 'https://www.youtube.com/watch?v=FjYzudbOzlY',
  },
  {
    n: 7,
    title: 'Người Nhện: Khởi Đầu Mới',
    originalTitle: 'Spider-Man: Brand New Day',
    description:
      'Không còn Tony Stark, MJ hay Ned kề cận, Peter buộc phải đơn thân độc mã đối diện với phe đối đầu bí ẩn. Tuy nhiên, khi áp lực ngày càng gia tăng, nó kích hoạt một sự biến đổi thể chất bất ngờ, đe dọa chính sự tồn tại của anh. Đồng thời, một chuỗi tội phạm bí ẩn mới xuất hiện, kéo theo một trong những mối đe dọa mạnh mẽ nhất mà Spider-Man từng đối mặt.',
    duration: 150,
    releaseDate: '2026-07-29',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 5,
    genres: [18, 19, 15],
    director: 'Destin Daniel Cretton',
    cast: 'Tom Holland, Sadie Sink, Tramell Tillman, Zendaya, Jacob Batalon, Jon Bernthal, Mark Ruffalo, Florence Pugh, Liza Colón-Zayas, Marisa Tomei',
    poster: 'https://image.tmdb.org/t/p/w500/wqGZVSCUSXE92WH2zyol2REaqT4.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/subj7knTn4DeS6KS7qI66EQKe9i.jpg',
    trailer: 'https://www.youtube.com/watch?v=RKev8MVJViU',
  },
  {
    n: 8,
    title: 'Look Back: Liệu Ta Có Dám Nhìn Lại',
    originalTitle: 'ルックバック',
    description:
      'Câu chuyện kể về Fujino, nữ sinh năng động, được nhiều người yêu mến, và Kyomoto, cô gái sống khép kín với chứng lo âu xã hội nghiêm trọng. Cả hai có chung niềm đam mê sáng tác manga, dù ban đầu Fujino ganh tị với tài năng hội họa thiên bẩm của Kyomoto. Từ những trang truyện đầu tiên, họ dần trở nên thân thiết, cùng chia sẻ ước mơ và vượt qua những thử thách trên hành trình sáng tạo. Bộ phim khắc họa tình bạn sâu sắc giữa hai cô gái, đồng thời tái hiện quá trình trưởng thành và những thay đổi trong cuộc sống của họ.',
    duration: 100,
    releaseDate: '2026-09-11',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 7,
    genres: [16],
    director: 'Kore-eda Hirokazu',
    cast: 'Deguchi Natsuki, 蒔田彩珠, 七瀬ふうり, 岡田六花, Suda Masaki, Kudo Kankuro, 野呂佳代, 池田良, 佐々木みゆ, 山田真歩',
    poster: 'https://image.tmdb.org/t/p/w500/dPw373ge6dm9b579yzIHKLc0LK2.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/ceOdqFmZy5kKImbGThuDHuifGpm.jpg',
    trailer: 'https://www.youtube.com/watch?v=DeIUm7m_4q4',
  },
  {
    n: 9,
    title: 'Mật Vụ Ong 2',
    originalTitle: 'The Beekeeper 2',
    description:
      'Pulled back into the fight when the Beekeeper organization goes rogue and sets its sights on controlling the government, Clay must take on the very group that made him.',
    duration: 116,
    releaseDate: '2027-01-13',
    ageRating: 'T18',
    status: 'active',
    featuredRank: 8,
    genres: [17, 18, 20],
    director: 'Timo Tjahjanto',
    cast: 'Jason Statham, Jeremy Irons, Yara Shahidi, Emmy Raver-Lampman, Bobby Naderi, Jemma Redgrave, Pom Klementieff, Adam Copeland, Finlay Robertson, Erick Hayden',
    poster: 'https://image.tmdb.org/t/p/w500/5RBJOT7bk2fidlxVQZBowuE4EBk.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/zrjfnlSoBOdl6V5ph86tysQ6xBa.jpg',
    trailer: 'https://www.youtube.com/watch?v=5HK3wimDxBI',
  },
  {
    n: 10,
    title: 'River',
    originalTitle: 'River',
    description:
      "After the death of their father, three siblings take a boat trip to spread their dad's ashes. However, they discover they have inadvertently stumbled onto the hunting grounds of a strange pair of masked killers, and must fight for their lives on a busted motorboat.",
    duration: 93,
    releaseDate: '2027-01-14',
    ageRating: 'T18',
    status: 'active',
    featuredRank: null,
    genres: [17, 21],
    director: 'Joshua Giuliano',
    cast: 'Jane Levy, Jessica Rothe, Max Mattern, Dane DiLiegro, Mickey Dolan, Addison Smith, Aubree Liscotti, Westley Bator, Josh Nuncio, Lexy Dewland',
    poster: 'https://image.tmdb.org/t/p/w500/xe9V5utoUjyb92g5eBWbro1MSKd.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/6wg1yoSjhPZCTuTCJDYg97aB5Ar.jpg',
    trailer: 'https://www.youtube.com/watch?v=KsIH4VIRoB4',
  },
  {
    n: 11,
    title: 'Đêm Hung Tàn 2',
    originalTitle: 'Violent Night 2',
    description:
      'Khi Ông Già Noel quên mất ý nghĩa thực sự của Giáng sinh, ông bất ngờ lạc vào một khu trung tâm thương mại đang bị bọn côn đồ đe dọa. Mất đi phép thuật, ông buộc phải tìm lại niềm tin vào lòng tốt con người và nhờ đến sự giúp sức của người mà chẳng kẻ xấu nào dám đối đầu: Bà Claus.',
    duration: 110,
    releaseDate: '2026-12-02',
    ageRating: 'T18',
    status: 'draft',
    featuredRank: null,
    genres: [13, 18],
    director: 'Tommy Wirkola',
    cast: 'David Harbour, Jared Harris, Daniela Melchior, Kristen Bell, Joe Pantoliano, Maxwell Jacob Friedman, Andrew Bachelor, Maggie Robertson, Ashton Cressman, Sarah Luby',
    poster: 'https://image.tmdb.org/t/p/w500/m5ZVKQU1bqsH42vkw8TLc1bQzpb.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/1YOXsFT9UUZxs1R5j6RGjueI3G6.jpg',
    trailer: 'https://www.youtube.com/watch?v=FmM2giDwLAE',
  },
  {
    n: 12,
    title: 'Avatar',
    originalTitle: 'Avatar',
    description:
      'Avatar là câu chuyện về người anh hùng “bất đắc dĩ” Jake Sully – một cựu sĩ quan thủy quân lục chiến bị liệt nửa thân. Người anh em sinh đôi của anh được chọn để tham gia vào chương trình cấy gien với người ngoài hành tinh Na’vi nhằm tạo ra một giống loài mới có thể hít thở không khí tại hành tinh Pandora. Giống người mới này được gọi là Avatar. Sau khi anh của Jake bị giết, Jake được chọn để thay thế anh mình và đã trở thành một Avatar, Jake có nhiệm vụ đi tìm hiểu và nghiên cứu hành tinh Pandora. Những thông tin mà anh thu thập được rất có giá trị cho chiến dịch xâm chiếm hành tinh xanh thứ hai này của loài người.',
    duration: 162,
    releaseDate: '2009-12-16',
    ageRating: 'T18',
    status: 'inactive',
    featuredRank: null,
    genres: [18, 19, 15],
    director: 'James Cameron',
    cast: 'Sam Worthington, Zoe Saldaña, Sigourney Weaver, Stephen Lang, Michelle Rodriguez, Giovanni Ribisi, Joel David Moore, CCH Pounder, Wes Studi, Laz Alonso',
    poster: 'https://image.tmdb.org/t/p/w500/bxp5IUY05jLGeZ5bW85W2NF6Rgi.jpg',
    backdrop:
      'https://image.tmdb.org/t/p/w1280/vL5LR6WdxWPjLPFRLe133jXWsh5.jpg',
    trailer: 'https://www.youtube.com/watch?v=01PsgBXFuqA',
  },
];

exports.seed = async function (knex) {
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
          original_title: movie.originalTitle,
          description: movie.description,
          duration_minutes: movie.duration,
          release_date: movie.releaseDate,
          age_rating: movie.ageRating,
          status: movie.status,
          featured_rank: movie.featuredRank,
          director: movie.director,
          cast_members: movie.cast,
          poster_url: movie.poster,
          backdrop_url: movie.backdrop,
          trailer_url: movie.trailer,
        })),
      )
      .onConflict()
      .ignore()
      .returning('id');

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
