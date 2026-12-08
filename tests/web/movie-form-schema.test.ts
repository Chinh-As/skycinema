import { describe, expect, it } from 'vitest';
import {
  genreNameSchema,
  movieFormSchema,
  type MovieFormValues,
} from '../../apps/web/src/features/movies/admin/movie-schema';

const validForm: MovieFormValues = {
  title: '  Qua Tầng Mây ',
  originalTitle: '',
  description: 'Một chuyến bay qua những tầng mây.',
  durationMinutes: '118',
  releaseDate: '2026-12-20',
  ageRating: 'T13',
  status: 'draft',
  genreIds: ['demo-genre-01'],
  director: ' ',
  cast: '',
  posterUrl: '/images/posters/qua-tang-may.webp',
  backdropUrl: '',
  trailerUrl: 'https://www.youtube.com/watch?v=abc',
  featuredRank: '',
};

function errorsOf(values: MovieFormValues) {
  const result = movieFormSchema.safeParse(values);
  if (result.success) return {};
  return Object.fromEntries(
    result.error.issues.map((issue) => [issue.path.join('.'), issue.message]),
  );
}

describe('movie form schema', () => {
  it('turns form strings into API input', () => {
    const result = movieFormSchema.parse(validForm);
    expect(result).toMatchObject({
      title: 'Qua Tầng Mây',
      originalTitle: null,
      durationMinutes: 118,
      director: null,
      backdropUrl: null,
      featuredRank: null,
    });
  });

  it('reports Vietnamese messages next to each invalid field', () => {
    expect(
      errorsOf({
        ...validForm,
        title: '   ',
        durationMinutes: '',
        releaseDate: '',
        ageRating: '',
        genreIds: [],
        posterUrl: 'ftp://poster',
        trailerUrl: '/trailer',
        featuredRank: '0',
      }),
    ).toEqual({
      title: 'Nhập tên phim',
      durationMinutes: 'Nhập thời lượng bằng số phút',
      releaseDate: 'Chọn ngày khởi chiếu',
      ageRating: 'Chọn nhãn tuổi',
      genreIds: 'Chọn ít nhất một thể loại',
      posterUrl: 'Đường dẫn ảnh bắt đầu bằng http(s):// hoặc /',
      trailerUrl: 'URL trailer bắt đầu bằng http:// hoặc https://',
      featuredRank: 'Thứ tự nổi bật từ 1 đến 20',
    });
  });

  it('keeps featured rank within the database range 1-20', () => {
    expect(
      movieFormSchema.parse({ ...validForm, featuredRank: '20' }).featuredRank,
    ).toBe(20);
    expect(errorsOf({ ...validForm, featuredRank: '21' })).toEqual({
      featuredRank: 'Thứ tự nổi bật từ 1 đến 20',
    });
    expect(
      movieFormSchema.parse({ ...validForm, featuredRank: '  ' }).featuredRank,
    ).toBeNull();
  });

  it('rejects out-of-range durations and too many genres', () => {
    expect(
      errorsOf({
        ...validForm,
        durationMinutes: '601',
        genreIds: ['a', 'b', 'c', 'd', 'e', 'f'],
      }),
    ).toEqual({
      durationMinutes: 'Thời lượng từ 1 đến 600 phút',
      genreIds: 'Chọn tối đa 5 thể loại',
    });
  });

  it('validates genre names', () => {
    expect(genreNameSchema.parse('  Hoạt hình ')).toBe('Hoạt hình');
    expect(genreNameSchema.safeParse('  ').success).toBe(false);
    expect(genreNameSchema.safeParse('a'.repeat(51)).success).toBe(false);
  });
});
