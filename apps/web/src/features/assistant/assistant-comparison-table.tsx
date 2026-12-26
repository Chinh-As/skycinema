import type { AssistantLanguage } from '@skycinema/contracts';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Poster } from '../movies/components/poster';
import { voiceOf } from './assistant-voice';
import type { MovieComparison } from './types';

type ComparisonTableProps = {
  comparison: MovieComparison;
  language: AssistantLanguage;
  onNavigate: () => void;
};

export function ComparisonTable({
  comparison: { movies, rows },
  language,
  onNavigate,
}: ComparisonTableProps) {
  const { say } = voiceOf(language);
  return (
    <div className="rounded-2xl border border-border bg-accent/45 p-3 text-foreground">
      <table className="w-full table-fixed text-left text-sm leading-5">
        <caption className="sr-only">
          {say('So sánh', 'Comparing')}{' '}
          {movies.map(({ title }) => title).join(say(' với ', ' and '))}
        </caption>
        <colgroup>
          <col className="w-[4.75rem]" />
          <col />
          <col />
        </colgroup>
        <thead>
          <tr>
            <td />
            {movies.map((movie) => (
              <th key={movie.id} scope="col" className="px-1.5 pb-2 align-top">
                <Link
                  to={movie.to}
                  onClick={onNavigate}
                  className="grid gap-1.5 rounded-sm font-bold underline-offset-4 hover:underline"
                >
                  <Poster
                    movie={movie}
                    className="w-16 rounded-lg [&_span]:hidden"
                  />
                  {movie.title}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className="border-t border-field/60">
              <th
                scope="row"
                className="py-2 pr-1 align-top font-normal text-muted-foreground"
              >
                {row.label}
              </th>
              {row.values.map((value, index) => (
                <td
                  key={movies[index]?.id}
                  className="px-1.5 py-2 align-top font-semibold break-words"
                >
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            {movies.map((movie) => (
              <td key={movie.id} className="px-1.5">
                <Link
                  to={movie.to}
                  onClick={onNavigate}
                  className="inline-flex min-h-11 items-center gap-0.5 font-semibold text-accent-foreground underline-offset-4 hover:underline"
                >
                  {say('Chọn suất', 'Showtimes')}
                  <span className="sr-only"> {movie.title}</span>
                  <ChevronRight aria-hidden="true" className="size-4" />
                </Link>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
