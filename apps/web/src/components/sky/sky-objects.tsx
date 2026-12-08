import type { CSSProperties } from 'react';
import type { SkyMode } from '../../theme/sky-mode-context';

type Placed = {
  top: string;
  left: string;
  size: number | string;
  delay: number;
  duration: number;
  wideOnly?: boolean;
};

const BALLOONS: (Placed & { color: string })[] = [
  {
    top: '37%',
    left: '3%',
    size: 'clamp(32px, 4vw, 42px)',
    delay: 0,
    duration: 9,
    color: '#e9816b',
  },
  {
    top: '64%',
    left: '91%',
    size: 20,
    delay: -3,
    duration: 11,
    color: '#f2c14e',
  },
  {
    top: '42%',
    left: '83%',
    size: 16,
    delay: -6,
    duration: 10,
    color: '#7fb7d9',
    wideOnly: true,
  },
];

const PETALS: Placed[] = [
  { top: '-6%', left: '18%', size: 10, delay: -2, duration: 22 },
  { top: '-6%', left: '42%', size: 8, delay: -11, duration: 26 },
  { top: '-6%', left: '67%', size: 11, delay: -6, duration: 20 },
  { top: '-6%', left: '88%', size: 9, delay: -16, duration: 24 },
  {
    top: '-6%',
    left: '30%',
    size: 7,
    delay: -19,
    duration: 28,
    wideOnly: true,
  },
  { top: '-6%', left: '78%', size: 8, delay: -8, duration: 30, wideOnly: true },
];

const STARS: Placed[] = [
  { top: '7%', left: '12%', size: 3, delay: 0, duration: 5 },
  { top: '14%', left: '27%', size: 2, delay: -2, duration: 6 },
  { top: '5%', left: '48%', size: 2, delay: -4, duration: 7 },
  { top: '11%', left: '63%', size: 3, delay: -1, duration: 5.5 },
  { top: '18%', left: '79%', size: 2, delay: -3, duration: 6.5 },
  { top: '8%', left: '91%', size: 3, delay: -5, duration: 7.5 },
  { top: '24%', left: '5%', size: 2, delay: -2.5, duration: 6, wideOnly: true },
  {
    top: '21%',
    left: '55%',
    size: 2,
    delay: -4.5,
    duration: 5,
    wideOnly: true,
  },
];

function placement({ top, left, size, delay, duration }: Placed) {
  return {
    top,
    left,
    width: size,
    animationDelay: `${delay}s`,
    animationDuration: `${duration}s`,
  } satisfies CSSProperties;
}

function visibility(item: Placed) {
  return item.wideOnly ? 'max-md:hidden' : '';
}

function Balloon({ color }: { color: string }) {
  return (
    <svg viewBox="0 0 24 32" className="block w-full">
      <path
        d="M12 1C6.2 1 2 5.4 2 11c0 5.2 4.6 9.6 8 12h4c3.4-2.4 8-6.8 8-12C22 5.4 17.8 1 12 1z"
        fill={color}
      />
      <path
        d="M12 1c-2.6 0-4.2 4.6-4.2 10S9.8 20.6 11 23h2c1.2-2.4 3.2-6.6 3.2-12S14.6 1 12 1z"
        fill="#ffffff"
        opacity="0.35"
      />
      <path
        d="M10 23l1 4M14 23l-1 4"
        stroke="#7a5a44"
        strokeWidth="0.8"
        fill="none"
      />
      <rect x="10" y="27" width="4" height="3.4" rx="0.6" fill="#8a5a3c" />
    </svg>
  );
}

function FilmKite() {
  return (
    <svg viewBox="0 0 60 120" className="block w-full">
      <path
        d="M30 34c-4 14 8 22 2 36s-12 20-4 34"
        stroke="#1f3550"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
        opacity="0.75"
      />
      <path
        d="M30 34c-4 14 8 22 2 36s-12 20-4 34"
        stroke="#ffffff"
        strokeWidth="2.2"
        strokeDasharray="1.6 3"
        fill="none"
        opacity="0.85"
      />
      <path d="M30 2l18 16-18 18-18-18z" fill="#f08a5d" />
      <path d="M30 2l18 16H12z" fill="#ffd27a" opacity="0.85" />
      <path
        d="M30 2v34M12 18h36"
        stroke="#ffffff"
        strokeWidth="0.9"
        opacity="0.7"
      />
    </svg>
  );
}

export function SkyObjects({ mode }: { mode: SkyMode }) {
  if (mode === 'day') {
    return (
      <>
        {BALLOONS.map((balloon) => (
          <span
            key={balloon.left}
            className={`sky-anim sky-float absolute opacity-70 ${visibility(balloon)}`}
            style={placement(balloon)}
          >
            <Balloon color={balloon.color} />
          </span>
        ))}
        <span
          className="sky-anim sky-kite absolute top-[9%] left-[70%] w-7 origin-top opacity-75 md:top-[12%] md:left-[78%] md:w-9"
          style={{ animationDuration: '7s' }}
        >
          <FilmKite />
        </span>
      </>
    );
  }

  if (mode === 'dawn') {
    return (
      <>
        {PETALS.map((petal) => (
          <span
            key={petal.left}
            className={`sky-anim sky-petal absolute aspect-[4/3] motion-reduce:hidden ${visibility(petal)}`}
            style={placement(petal)}
          />
        ))}
      </>
    );
  }

  return (
    <>
      <img
        src="/images/sky/birds.webp"
        alt=""
        decoding="async"
        className="sky-anim absolute bottom-[28%] left-[2%] w-[clamp(88px,10vw,152px)] opacity-70 motion-safe:animate-[sky-birds-glide_24s_ease-out_both]"
      />
      {STARS.map((star) => (
        <span
          key={`${star.top}-${star.left}`}
          className={`sky-anim sky-star absolute aspect-square rounded-full ${visibility(star)}`}
          style={placement(star)}
        />
      ))}
    </>
  );
}
