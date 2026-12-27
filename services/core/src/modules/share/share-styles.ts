import { THEME_SWITCH_STYLES } from './theme-switch-styles';

export const SCHEDULE_DAYS_MAX = 31;

const LATIN = 'U+0000-00FF,U+0131,U+2000-206F,U+2122';
const VIETNAMESE =
  'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB';

const font = (family: string, file: string, weight: string, range: string) =>
  `@font-face{font-family:${family};src:url(/fonts/${file}.woff2) format('woff2');font-weight:${weight};font-display:swap;unicode-range:${range}}`;

const FONTS = [
  font('Quicksand', 'quicksand-latin', '300 700', LATIN),
  font('Quicksand', 'quicksand-vietnamese', '300 700', VIETNAMESE),
  ...['400', '600'].flatMap((weight) => [
    font('BeVietnam', `be-vietnam-pro-latin-${weight}`, weight, LATIN),
    font(
      'BeVietnam',
      `be-vietnam-pro-vietnamese-${weight}`,
      weight,
      VIETNAMESE,
    ),
  ]),
].join('\n');

const SELECTED_DAY = Array.from(
  { length: SCHEDULE_DAYS_MAX },
  (_, index) =>
    `.schedule:has(label:nth-of-type(${index + 1}) :checked) .day:nth-of-type(${index + 1})`,
).join(',');

export const SHARE_STYLES = `
${FONTS}
html {
  color-scheme: light;
  --primary: #102f50;
  --primary-hover: #0b2440;
  --primary-foreground: #ffffff;
  --background: #f5f9fb;
  --foreground: #102f50;
  --card: #ffffff;
  --border: #cad9e1;
  --field: #7a90a0;
  --muted: #f0f4f6;
  --muted-foreground: #33495a;
  --accent: #e4f1f8;
  --accent-foreground: #124e75;
  --highlight: #155781;
  --ring: #155781;
  --page-top: #82bce2;
  --page-bottom: #d4eefa;
  --page-veil: rgb(245 249 251 / 0.76);
  --page-reading-light: #abbdcc;
  --reading-blend: lighten;
  --locked: #dce5eb;
  --locked-foreground: #556876;
  --footer: #071e38;
  --footer-ridge: url('/images/footer/footer-ridge-day.svg');
  --cloud-02: url('/images/sky/cloud-02.webp');
  --cloud-03: url('/images/sky/cloud-03.webp');
  --header: rgb(255 255 255 / 0.8);
  --header-line: rgb(255 255 255 / 0.6);
  --light: rgb(255 246 206 / 0.8);
}
html[data-sky='night'] {
  color-scheme: dark;
  --primary: #f4c76b;
  --primary-hover: #ffd98c;
  --primary-foreground: #12243a;
  --background: #0b1a2e;
  --foreground: #e8f1f9;
  --card: #13283f;
  --border: #2c4966;
  --field: #7491ad;
  --muted: #1a3350;
  --muted-foreground: #b3c5d7;
  --accent: #1f4265;
  --accent-foreground: #b2dbf7;
  --highlight: #7fc3f0;
  --ring: #8fcdf5;
  --page-top: #081427;
  --page-bottom: #1a3a5d;
  --page-veil: rgb(9 21 38 / 0.6);
  --page-reading-light: #1b3a5c;
  --reading-blend: darken;
  --locked: #243b53;
  --locked-foreground: #9db2c6;
  --footer: #050f1d;
  --footer-ridge: url('/images/footer/footer-ridge-night.svg');
  --cloud-02: url('/images/sky/cloud-02-night.webp');
  --cloud-03: url('/images/sky/cloud-03-night.webp');
  --header: rgb(19 40 63 / 0.8);
  --header-line: rgb(255 255 255 / 0.1);
  --light: rgb(190 215 255 / 0.12);
}
*, ::before, ::after { box-sizing: border-box }
[hidden] { display: none !important }
html { scroll-padding-top: 96px; background: var(--background); -webkit-text-size-adjust: 100%; font-synthesis: none }
body { position: relative; isolation: isolate; display: flex; min-height: 100dvh; flex-direction: column; margin: 0; color: var(--foreground); font: 16px/1.5 BeVietnam, system-ui, sans-serif; -webkit-font-smoothing: antialiased }
main { flex: 1; outline: none }
a { color: inherit; text-decoration: none }
button { padding: 0; border: 0; background: none; color: inherit; font: inherit; cursor: pointer }
p, h1, h2, h3, h4, ul, dl, dd { margin: 0; padding: 0 }
ul { list-style: none }
strong, h3, h4, dt { font-weight: 600 }
h1, h2, .logo { font-family: Quicksand, BeVietnam, system-ui, sans-serif; font-weight: 700; line-height: 1.25 }
h1 { font-size: 39px; overflow-wrap: anywhere }
svg { display: block }
.icon { width: 20px; height: 20px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap }
.wrap { width: 100%; max-width: 1280px; margin-inline: auto; padding-inline: 16px }
.skip { position: fixed; z-index: 50; top: 12px; left: 12px; padding: 12px 16px; border-radius: 8px; background: var(--card); font-weight: 600; transform: translateY(-200%) }
.skip:focus { transform: none }
:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px }

.backdrop { position: fixed; z-index: -1; inset: 0; overflow: hidden; background: linear-gradient(var(--page-top), var(--page-bottom)); pointer-events: none }
.backdrop > * { position: absolute }
.veil, .light, .reading { inset: 0 }
.veil { background: var(--page-veil) }
.light { background: radial-gradient(circle at 90% 4%, var(--light), transparent 40%) }
.reading { background: var(--page-reading-light); mix-blend-mode: var(--reading-blend) }
.cloud { display: block; aspect-ratio: 1024/379; background: var(--cloud-02) 0 0/100% 100% no-repeat }
.far { top: 16%; left: -18%; width: 70%; opacity: 0.45 }
.near { display: none; top: 60%; right: -9%; width: 36%; background-image: var(--cloud-03); opacity: 0.85 }
.balloon { top: 37%; left: 3%; width: clamp(32px, 4vw, 42px); fill: #e9816b; opacity: 0.7 }
.balloon ~ .balloon { top: 64%; left: 91%; width: 20px; fill: #f2c14e }
.balloon ~ .balloon ~ .balloon { display: none; top: 42%; left: 83%; width: 16px; fill: #7fb7d9 }
[data-sky='night'] .balloon { fill: #f4b860 }
[data-sky='night'] .balloon ~ .balloon { display: none }

header { position: sticky; z-index: 40; top: 0; border-bottom: 1px solid var(--header-line); background: var(--header); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px) }
.bar { display: flex; height: 72px; align-items: center; gap: 32px }
.bar .wide { display: none }
.logo { display: inline-flex; align-items: center; gap: 8px; border-radius: 8px; font-size: 26px; line-height: 1 }
.logo svg { width: 28px; height: 28px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round }
.flight-link { position: relative; display: inline-flex; min-height: 44px; align-items: center; font-size: 15px; font-weight: 600 }
.flight-link::after { content: ''; position: absolute; inset: auto 0 4px; height: 2px; border-radius: 99px; background: linear-gradient(90deg, transparent, var(--highlight)); transform: scaleX(0); transform-origin: right }
.flight-plane { position: absolute; right: -13px; bottom: 2px; width: 14px; height: 9px; fill: var(--highlight); opacity: 0 }
.flight-link:focus-visible::after, .flight-link:hover::after { transform: none; transform-origin: left }
.flight-link:focus-visible .flight-plane, .flight-link:hover .flight-plane { opacity: 1 }
.account { margin-left: auto; align-items: center; gap: 12px }
.login { display: inline-flex; min-height: 44px; align-items: center; padding: 0 12px; border-radius: 8px; font-size: 15px; font-weight: 600 }
.login:hover, .panel nav a:hover { background: var(--accent) }
.menu { margin-left: auto }
.menu summary { display: grid; width: 44px; height: 44px; margin-right: -8px; place-items: center; border-radius: 8px; cursor: pointer; list-style: none }
.menu summary::-webkit-details-marker { display: none }
.menu summary .icon { width: 24px; height: 24px }
.panel { position: absolute; top: calc(100% + 8px); right: 16px; width: min(calc(100vw - 32px), 320px); padding: 12px; border: 1px solid var(--border); border-radius: 12px; background: var(--card); box-shadow: 0 18px 40px -18px rgb(0 0 0 / 0.6) }
.panel nav a { display: flex; min-height: 48px; align-items: center; padding: 0 16px; border-radius: 8px }
.row { display: flex; min-height: 60px; align-items: center; justify-content: space-between; margin-top: 8px; padding: 8px 4px 0 16px; border-top: 1px solid var(--border); font-weight: 600 }
.row .login { padding: 0 }

.band { position: relative; isolation: isolate; overflow: hidden }
.band .cloud { position: absolute; z-index: -1; top: 50%; right: -64px; width: min(78vw, 680px); translate: 0 -50% }
.band .wrap { display: flex; min-height: 94px; align-items: center; padding-block: 16px }
.content { padding-top: 24px; padding-bottom: 56px }
.content > p { margin-bottom: 20px }

.back { display: inline-flex; min-height: 44px; align-items: center; gap: 8px; margin-bottom: 8px; color: var(--muted-foreground); font-size: 15px }
.back:hover { color: var(--foreground) }
.back .icon { width: 16px; height: 16px }

.movie { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 24px 16px }
.poster { position: relative; display: grid; align-self: start; aspect-ratio: 2/3; overflow: hidden; border-radius: 6px; background: linear-gradient(165deg, #9cc9dc, #2f6f95 48%, #0f3b5f); box-shadow: 0 14px 30px -20px rgb(16 47 80 / 0.7); color: #fff9ea }
.poster img { width: 100%; height: 100%; object-fit: cover }
.poster span { align-self: end; padding: 12px; font-weight: 600; overflow-wrap: anywhere }
.facts { display: grid; align-content: start; justify-items: start; gap: 12px }
.tag { display: inline-block; width: fit-content; padding: 2px 8px; border-radius: 6px; background: var(--locked); color: var(--locked-foreground); font-size: 12px; font-weight: 600; line-height: 20px }
.state, .age { background: var(--accent); color: var(--accent-foreground) }
.state { font-size: 14px }
.age { min-width: 32px; margin-right: 6px; padding-inline: 6px; text-align: center }
.adult { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--accent-foreground) 40%, transparent) }
.genres { display: flex; flex-wrap: wrap; gap: 6px }
.genres a { display: inline-flex; min-height: 24px; align-items: center; padding: 2px 10px; border: 1px solid var(--border); border-radius: 99px; background: var(--card); font-size: 13px }
.genres a:hover { border-color: var(--field); background: var(--accent) }
.note, .release { color: var(--muted-foreground); font-size: 14px }
.facts .note { margin-top: 4px }
.release { font-size: 15px; line-height: 24px }
.about { display: grid; grid-column: 1/-1; align-content: start; gap: 20px }
.description { max-width: 46rem; line-height: 28px; white-space: pre-line }
dl { display: grid; width: fit-content; grid-template-columns: auto 1fr; gap: 4px 16px; font-size: 15px }
dd { color: var(--muted-foreground) }
.actions { display: flex; flex-wrap: wrap; gap: 12px }
.button { display: inline-flex; min-height: 48px; align-items: center; justify-content: center; gap: 8px; padding: 0 24px; border-radius: 8px; background: var(--primary); color: var(--primary-foreground); font-weight: 600 }
.button:hover { background: var(--primary-hover) }
.button .icon { width: 16px; height: 16px }
.second { border: 1px solid var(--border); background: var(--card); color: var(--foreground) }
.second:hover { border-color: var(--field); background: var(--accent) }
.small { min-height: 44px; padding: 0 16px; font-size: 14px }
.link { display: inline-flex; min-height: 44px; align-items: center; color: var(--accent-foreground); text-decoration: underline; text-underline-offset: 4px }

.showtimes { margin-top: 36px; padding-top: 32px; border-top: 1px solid var(--border) }
.showtimes h2 { margin-bottom: 20px; font-size: 34px }
.schedule { display: grid; gap: 24px }
.days { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 0; padding: 0; border: 0 }
.days label { position: relative; display: flex; min-height: 58px; flex-direction: column; align-items: center; justify-content: center; border: 1px solid var(--border); border-radius: 8px; background: var(--card); font-size: 13px; line-height: 1.25; cursor: pointer }
.days strong { font-size: 18px; font-variant-numeric: tabular-nums }
.days label:hover { border-color: var(--field); background: var(--accent) }
.days label:has(:checked) { border-color: var(--primary); background: var(--primary); color: var(--primary-foreground) }
.days label:has(:focus-visible) { outline: 2px solid var(--ring); outline-offset: 2px }
.days input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer }
.schedule:has(:checked) .day { display: none }
${SELECTED_DAY} { display: block }
.day h3 { margin-bottom: 20px; font-size: 18px }
.day + .day { margin-top: 24px }
.cinemas { display: grid; gap: 24px 32px }
h4 { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; font-size: 18px }
.times { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px }
.times li { display: grid }
.time { position: relative; display: flex; min-height: 80px; flex-direction: column; justify-content: center; padding: 10px 14px; border: 1px solid var(--field); border-radius: 8px; background: var(--card); color: var(--muted-foreground); font-size: 13px; line-height: 1.375 }
.time strong { color: var(--foreground); font-size: 22px; font-variant-numeric: tabular-nums }
a.time:hover { border-color: var(--primary); background: var(--accent) }
.closed { border-color: var(--locked); background: var(--muted) }
.closed, .closed strong { color: var(--locked-foreground) }
.closed .tag { margin-top: 4px }
.empty { padding: 24px 20px; border-radius: 12px; background: var(--accent) }

footer { --ring: #fff9ea; color: #fff; font-size: 15px }
.ridge { height: clamp(130px, 15.6vw, 300px); margin-bottom: -1px; background: var(--footer-ridge) center bottom/cover no-repeat }
.ground { background: var(--footer) }
.columns { display: grid; gap: 32px; padding-block: 24px 36px }
footer h2 { margin-bottom: 8px; font-size: 20px }
footer p, .members { color: rgb(255 255 255 / 0.8); line-height: 1.75 }
.columns nav { display: grid }
.columns a:not(.logo) { display: inline-flex; min-height: 36px; align-items: center; color: #c3dcf0 }
.columns a:hover { color: #fff }
.columns .logo { min-height: 44px }
.columns a.gold { min-height: 44px; color: #f4c76b; font-weight: 600 }
.ruled { padding-block: 24px; border-top: 1px solid rgb(255 255 255 / 0.35); font-size: 14px }
.members { display: grid; gap: 16px 24px }
.members strong { color: #fff; font-size: 15px }
.source { display: grid; gap: 12px }

@media (min-width: 640px) {
  .back { margin-bottom: 16px }
  .movie { grid-template-columns: 176px minmax(0, 1fr); column-gap: 24px }
  .days { display: flex; flex-wrap: wrap; gap: 10px }
  .days label { width: 80px }
  .times { grid-template-columns: repeat(auto-fill, 152px) }
  .columns, .members { grid-template-columns: 1fr 1fr }
}
@media (min-width: 768px) {
  .wrap { padding-inline: 32px }
  .panel { right: 32px }
  .far { width: 40% }
  .near { display: block }
  .balloon ~ .balloon ~ .balloon { display: block }
  .band .wrap { min-height: 100px }
  .cinemas { grid-template-columns: 1fr 1fr }
  .showtimes h2 { font-size: 38px }
  .source { grid-template-columns: auto 1fr auto; align-items: center; gap: 24px }
}
@media (min-width: 1024px) {
  .menu { display: none }
  .bar .wide { display: flex }
  .bar nav { gap: 32px }
  .movie { grid-template-columns: 208px minmax(0, 1fr); column-gap: 36px }
  .poster { grid-row: span 2 }
  .about { grid-column: 2 }
  .columns { grid-template-columns: 1.3fr 0.8fr 1.1fr 1.7fr }
  .members { grid-template-columns: repeat(5, 1fr) }
}
@media (min-width: 1280px) {
  .wrap { padding-inline: 64px }
  h1 { font-size: 51px }
  .band .wrap { min-height: 118px }
}
@media (prefers-reduced-motion: no-preference) {
  html { scroll-behavior: smooth }
  .flight-link::after { transition: transform 220ms cubic-bezier(0.3, 0.7, 0.3, 1) }
  .button, .time, .days label, .login { transition: background-color 150ms, border-color 150ms }
  .far { animation: drift 140s ease-in-out infinite alternate }
  .balloon { animation: bob 9s ease-in-out infinite alternate }
}
@keyframes drift { to { transform: translateX(14vw) } }
@keyframes bob { to { transform: translate3d(6px, -14px, 0) } }
@media print {
  .backdrop, header, footer, .actions, .days { display: none }
  .schedule .day { display: block !important }
}
${THEME_SWITCH_STYLES}`;
