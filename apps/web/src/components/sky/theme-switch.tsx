import { useId } from 'react';
import { cn } from '../../lib/utils';
import { SKY_MODE_LABELS, useSkyMode } from '../../theme/sky-mode-context';

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];
const SPARK = 'M0-1Q.12-.12 1 0Q.12.12 0 1Q-.12.12-1 0Q-.12-.12 0-1Z';

function Spark({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <path
      d={SPARK}
      transform={`translate(${x} ${y}) scale(${size})`}
      fill="#ffe2a0"
    />
  );
}

function DayScene() {
  return (
    <svg viewBox="0 0 104 40">
      <path
        className="theme-switch-day-trail"
        d="M43 25C50 27 56 25 59 20.5C61.5 16 55 13 54.5 17.5C54 22 64 22 72 15"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeDasharray="2.4 2.2"
      />
      <g className="theme-switch-day-clouds">
        <circle cx="78" cy="32" r="9" fill="#f6ead9" />
        <circle cx="94" cy="30" r="13" fill="#fbf4e9" />
        <circle cx="61" cy="43" r="9" fill="#dfe3e8" />
        <circle cx="73" cy="43" r="10" fill="#f3e2cb" />
        <circle cx="87" cy="45" r="11" fill="#e9e6e6" />
      </g>
    </svg>
  );
}

function NightScene() {
  return (
    <svg viewBox="0 0 104 40">
      <path
        className="theme-switch-night-trail"
        d="M16 21C20 16 24 22 29 17.5"
        fill="none"
        stroke="#ffffff"
        strokeWidth="1.1"
        strokeLinecap="round"
        strokeDasharray="2.4 2.2"
      />
      <g className="theme-switch-stars" fill="#ffe9c0">
        <Spark x={18} y={8} size={3.6} />
        <Spark x={58} y={7} size={3} />
        <Spark x={52} y={23} size={1.8} />
        <circle cx="9" cy="14" r=".7" />
        <circle cx="29" cy="5" r=".6" />
        <circle cx="45" cy="5.5" r=".7" />
        <circle cx="49" cy="15" r=".7" />
        <circle cx="60" cy="16" r=".6" />
        <circle cx="42" cy="23" r=".5" />
      </g>
      <g className="theme-switch-night-clouds">
        <circle cx="5" cy="32" r="12" fill="#29558f" />
        <circle cx="22" cy="35" r="9" fill="#3f78b8" />
        <circle cx="45" cy="42" r="7.5" fill="#2f659f" />
        <circle cx="35" cy="41" r="9" fill="#386fae" />
        <circle cx="18" cy="46" r="13" fill="#5590cf" />
      </g>
    </svg>
  );
}

function PaperPlane() {
  return (
    <svg viewBox="0 0 28 18" className="theme-switch-plane">
      <path d="M0 6.5 28 0 6 10.8Z" fill="#fff6e6" />
      <path d="M6 10.8 28 0 5.6 17.4Z" fill="#dd9a4c" />
      <path d="M10.4 11.4 28 0 20 16Z" fill="#ffe3bb" />
      <path d="M10.4 11.4 28 0 5.6 17.4Z" fill="#c9823a" />
    </svg>
  );
}

function SunIcon() {
  return (
    <svg
      viewBox="-12 -12 24 24"
      className="theme-switch-sun"
      fill="none"
      stroke="#fffaf0"
      strokeWidth="1.7"
      strokeLinecap="round"
    >
      <circle r="3.4" />
      <g className="theme-switch-rays">
        {RAYS.map((angle) => (
          <path key={angle} d="M0-5.6V-7.8" transform={`rotate(${angle})`} />
        ))}
      </g>
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="-12 -12 24 24">
      <path
        className="theme-switch-crescent"
        d="M-1.4-6A6.4 6.4 0 1 0 6 3.4 6.6 6.6 0 0 1-1.4-6Z"
        fill="#f9d28b"
      />
      <g className="theme-switch-stars">
        <Spark x={3.2} y={-4.6} size={2.6} />
        <Spark x={6.6} y={-0.6} size={1.7} />
      </g>
    </svg>
  );
}

export function ThemeSwitch({ className }: { className?: string }) {
  const { mode, setMode } = useSkyMode();
  const night = mode === 'night';
  const next = night ? 'day' : 'night';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={night}
      aria-label={SKY_MODE_LABELS.night}
      title={`Chuyển sang ${SKY_MODE_LABELS[next]}`}
      onClick={() => setMode(next)}
      className={cn('theme-switch', className)}
    >
      <span aria-hidden="true" className="theme-switch-track">
        <DayScene />
        <NightScene />
        <PaperPlane />
        <span className="theme-switch-thumb">
          <SunIcon />
          <MoonIcon />
        </span>
      </span>
    </button>
  );
}

export function ThemeSwitchRow({
  titleClassName,
}: {
  titleClassName?: string;
}) {
  const { mode } = useSkyMode();
  const titleId = useId();

  return (
    <div
      role="group"
      aria-labelledby={titleId}
      className="flex items-center justify-between gap-4"
    >
      <div>
        <p id={titleId} className={titleClassName}>
          Giao diện
        </p>
        <p className="text-sm text-muted-foreground">{SKY_MODE_LABELS[mode]}</p>
      </div>
      <ThemeSwitch />
    </div>
  );
}
