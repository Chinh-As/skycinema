import type { AssistantLanguage } from '@skycinema/contracts';
import { ArrowRight } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/button';
import { cn } from '../../lib/utils';
import { voiceOf, type Voice } from './assistant-voice';
import type { SeatPreview } from './types';

const SEAT_WIDTH = 0.82;
const SEAT_HEIGHT = 0.66;
const ROW_HEIGHT = 0.92;
const SCREEN_HEIGHT = 0.9;

const SEAT_CLASSES = {
  free: 'fill-highlight',
  taken: 'fill-transparent stroke-muted-foreground/60',
  picked: 'fill-gold stroke-foreground',
};

const SEAT_STROKES = { free: 0, taken: 0.06, picked: 0.12 };
const LEGEND_SCALE = 14;

const LEGEND = [
  { state: 'picked', label: ['Mây gợi ý', 'My pick'] },
  { state: 'free', label: ['Còn trống', 'Free'] },
  { state: 'taken', label: ['Đã có người', 'Taken'] },
] as const;

function layout(rows: SeatPreview['rows']) {
  const measured = rows.map((row) => {
    const unit = row.seats.some((seat) => seat.isPair) ? 2 : 1;
    const columns = row.seats.map((seat) => seat.col);
    const first = Math.min(...columns);
    return {
      ...row,
      unit,
      first,
      width: (Math.max(...columns) - first + 1) * unit,
    };
  });
  const width = Math.max(...measured.map((row) => row.width));
  return { rows: measured, width };
}

type SeatMapPictureProps = { preview: SeatPreview; say: Voice['say'] };

function SeatMapPicture({ preview, say }: SeatMapPictureProps) {
  const titleId = useId();
  const { rows, width } = layout(preview.rows);
  const height = SCREEN_HEIGHT + rows.length * ROW_HEIGHT;
  return (
    <svg
      role="img"
      aria-labelledby={titleId}
      viewBox={`-1 0 ${width + 2} ${height}`}
      className="mx-auto max-h-56 w-full max-w-80"
    >
      <title id={titleId}>
        {preview.picked
          ? say(
              `Sơ đồ ghế thu nhỏ, Mây gợi ý ghế ${preview.picked}`,
              `Small seat map, suggested seats ${preview.picked}`,
            )
          : say('Sơ đồ ghế thu nhỏ', 'Small seat map')}
      </title>
      <path
        d={`M0 0.45Q${width / 2} -0.15 ${width} 0.45`}
        className="fill-none stroke-highlight"
        strokeWidth={0.12}
        strokeLinecap="round"
      />
      {rows.map((row, index) => {
        const y = SCREEN_HEIGHT + index * ROW_HEIGHT;
        const offset = (width - row.width) / 2;
        return (
          <g key={row.label}>
            <text
              x={-0.55}
              y={y + SEAT_HEIGHT / 2}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={0.46}
              className="fill-muted-foreground font-semibold"
            >
              {row.label}
            </text>
            {row.seats.map((seat) => (
              <rect
                key={seat.code}
                x={offset + (seat.col - row.first) * row.unit + 0.09}
                y={y}
                width={row.unit - (1 - SEAT_WIDTH)}
                height={SEAT_HEIGHT}
                rx={0.18}
                strokeWidth={SEAT_STROKES[seat.state]}
                className={SEAT_CLASSES[seat.state]}
              />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

type SeatSuggestionProps = {
  preview: SeatPreview;
  language: AssistantLanguage;
  onNavigate: () => void;
};

export function SeatSuggestion({
  preview,
  language,
  onNavigate,
}: SeatSuggestionProps) {
  const { say } = voiceOf(language);
  return (
    <article className="grid gap-3 rounded-2xl border border-border bg-accent/45 p-3.5">
      <div className="text-center">
        <h3 className="font-display text-xl leading-7 font-bold text-foreground">
          {preview.movieTitle}
        </h3>
        <p className="text-sm leading-5 text-foreground">
          <span className="font-semibold">
            {preview.time} {say('ngày', 'on')} {preview.day}, {preview.format}
          </span>
          <br />
          {preview.place}
        </p>
      </div>
      <SeatMapPicture preview={preview} say={say} />
      <ul
        aria-label={say('Chú thích sơ đồ', 'Seat map legend')}
        className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
      >
        {LEGEND.map(({ state, label }) => (
          <li key={state} className="inline-flex items-center gap-1.5">
            <svg aria-hidden="true" viewBox="0 0 14 12" className="h-3 w-3.5">
              <rect
                x={1}
                y={1}
                width={12}
                height={10}
                rx={3}
                strokeWidth={SEAT_STROKES[state] * LEGEND_SCALE}
                className={SEAT_CLASSES[state]}
              />
            </svg>
            {say(label[0], label[1])}
          </li>
        ))}
      </ul>
      {preview.picked && (
        <p className="text-center text-foreground">
          <span className="block text-base leading-6 font-bold">
            {say('Gợi ý ghế', 'Suggested seats')} {preview.picked}
          </span>
          <span className="block text-sm">
            {preview.kind}, {say('tổng', 'total')} {preview.total}
          </span>
        </p>
      )}
      <Button
        asChild
        className={cn('w-full rounded-full', preview.isOpen && 'sm:hidden')}
      >
        <Link to={preview.to} onClick={onNavigate}>
          {preview.isOpen
            ? say('Về sơ đồ ghế', 'Back to the seat map')
            : say('Xem sơ đồ ghế', 'Open the seat map')}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
      <p className="text-center text-xs leading-4 text-muted-foreground">
        {say(
          'Mây chưa giữ ghế. Người khác có thể chọn trước bạn.',
          'These seats are not on hold. Someone else may take them first.',
        )}
      </p>
    </article>
  );
}
