import { genreLabel } from '@skycinema/contracts';
import { normalizeSearchText } from '../../lib/text';
import type { Genre } from './types';

const COMMON_GENRES = [
  'hanh dong',
  'phieu luu',
  'hoat hinh',
  'kinh di',
  'hai',
  'lang man',
];

function rank(genre: Genre) {
  const index = COMMON_GENRES.indexOf(
    normalizeSearchText(genreLabel(genre.name)),
  );
  return index === -1 ? COMMON_GENRES.length : index;
}

export function sortGenres(genres: readonly Genre[]) {
  return [...genres].sort((a, b) => rank(a) - rank(b));
}

export function splitGenres(
  genres: readonly Genre[],
  selectedIds: readonly string[],
) {
  const sorted = sortGenres(genres);
  const common = sorted.filter((genre) => rank(genre) < COMMON_GENRES.length);
  const shown = common.length > 0 ? common : sorted.slice(0, 6);
  const rest = sorted.filter((genre) => !shown.includes(genre));
  return {
    shown: [
      ...shown,
      ...rest.filter((genre) => selectedIds.includes(genre.id)),
    ],
    rest,
  };
}

export function mainGenre(
  genres: readonly Genre[],
  selectedIds: readonly string[] = [],
) {
  return (
    genres.find((genre) => selectedIds.includes(genre.id)) ??
    sortGenres(genres)[0]
  );
}
