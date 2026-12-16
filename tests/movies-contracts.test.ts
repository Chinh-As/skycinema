import { describe, expect, it } from 'vitest';
import {
  movieInputSchema,
  movieListQuerySchema,
  movieUpdateSchema,
} from '@skycinema/contracts';
import {
  escapeLike,
  ORDER_BY,
  resolveSort,
  slugify,
} from '../services/core/src/modules/movies/movies.helpers';

const genreId = '00000000-0000-4000-8000-000000000201';
const validMovie = {
  title: 'Mùa Hoa Đá',
  originalTitle: null,
  description: 'Một câu chuyện vùng cao.',
  durationMinutes: 98,
  releaseDate: '2026-12-14',
  ageRating: 'T13',
  status: 'active',
  genreIds: [genreId],
  director: null,
  cast: null,
  posterUrl: '/posters/mua-hoa-da.jpg',
  backdropUrl: null,
  trailerUrl: null,
  featuredRank: 2,
};

describe('movie input schema', () => {
  it('accepts a complete movie', () => {
    expect(movieInputSchema.parse(validMovie).title).toBe('Mùa Hoa Đá');
  });

  it.each([
    ['blank title', { title: '   ' }],
    ['duration over 600', { durationMinutes: 601 }],
    ['unknown age rating', { ageRating: 'R' }],
    ['featured rank over 20', { featuredRank: 21 }],
    ['no genre', { genreIds: [] }],
    ['duplicate genre', { genreIds: [genreId, genreId] }],
    ['javascript trailer', { trailerUrl: 'javascript:alert(1)' }],
    ['extra field', { id: genreId }],
  ])('rejects %s', (_name, patch) => {
    expect(
      movieInputSchema.safeParse({ ...validMovie, ...patch }).success,
    ).toBe(false);
  });

  it('keeps script tags as plain text for React to escape', () => {
    const title = '<script>alert(1)</script>';
    expect(movieInputSchema.parse({ ...validMovie, title }).title).toBe(title);
  });

  it('requires at least one field when updating', () => {
    expect(movieUpdateSchema.safeParse({}).success).toBe(false);
    expect(movieUpdateSchema.parse({ status: 'inactive' })).toEqual({
      status: 'inactive',
    });
  });
});

describe('movie list query schema', () => {
  it('fills defaults from an empty query string', () => {
    expect(movieListQuerySchema.parse({})).toMatchObject({
      releaseState: 'now-showing',
      page: 1,
      pageSize: 12,
    });
  });

  it.each([
    ['page size over 100', { pageSize: '101' }],
    ['sort outside the allowlist', { sort: 'title; DROP TABLE movies --' }],
    ['injected sort', { sort: "' OR 1=1 --" }],
    ['unknown parameter', { orderBy: 'title' }],
    ['non-uuid cinema', { cinemaId: '1 OR 1=1' }],
    ['bad date', { date: '2026-13-01' }],
  ])('rejects %s', (_name, query) => {
    expect(movieListQuerySchema.safeParse(query).success).toBe(false);
  });

  it('accepts a search text with SQL characters as data', () => {
    expect(movieListQuerySchema.parse({ q: "' OR 1=1 --" }).q).toBe(
      "' OR 1=1 --",
    );
  });
});

describe('movie helpers', () => {
  it('maps every allowed sort to a fixed ORDER BY', () => {
    expect(Object.keys(ORDER_BY).sort()).toEqual(
      ['-releaseDate', 'featured', 'releaseDate', 'title'].sort(),
    );
  });

  it('chooses the default sort by release state', () => {
    expect(resolveSort({ releaseState: 'now-showing' })).toBe('featured');
    expect(resolveSort({ releaseState: 'coming-soon' })).toBe('releaseDate');
    expect(resolveSort({ releaseState: 'coming-soon', sort: 'title' })).toBe(
      'title',
    );
  });

  it('escapes LIKE wildcards', () => {
    expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
  });

  it('builds Vietnamese slugs', () => {
    expect(slugify('Đời Thường & Tâm Lý')).toBe('doi-thuong-tam-ly');
  });
});
