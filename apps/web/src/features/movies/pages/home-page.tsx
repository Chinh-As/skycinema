import { lazy, Suspense, type MouseEvent } from 'react';
import { ViewportSection } from '../../../components/ui/viewport-section';
import { Link } from 'react-router';
import { HeroSky } from '../../../components/sky/hero-sky';
import { Button } from '../../../components/ui/button';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
const HomeMovieTabs = lazy(() =>
  import('../components/home-movie-tabs').then((m) => ({
    default: m.HomeMovieTabs,
  })),
);

import { PosterOrbit } from '../components/poster-orbit';
import { QuickBooking } from '../components/quick-booking';

const HERO_TITLE_ID = 'hero-title';
const QUICK_BOOKING_ID = 'quick-booking';

function HeroIntro() {
  const reduced = useReducedMotion();

  function jumpToQuickBooking(event: MouseEvent<HTMLAnchorElement>) {
    const target = document.getElementById(QUICK_BOOKING_ID);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'center',
    });
    target
      .querySelector<HTMLElement>('[role=combobox]')
      ?.focus({ preventScroll: true });
  }

  return (
    <div className="max-w-2xl">
      <h1
        id={HERO_TITLE_ID}
        className="font-display text-(length:--hero-title) leading-[1.12] text-cream [text-shadow:0_2px_18px_rgb(16_47_80/0.45)]"
      >
        <span className="sr-only">SkyCinema: </span>
        <span className="block">Mỗi bộ phim,</span>{' '}
        <span className="block">một bầu trời</span>
      </h1>
      <div className="mt-5 flex flex-wrap gap-2 sm:gap-3">
        <Button
          asChild
          size="lg"
          variant="light"
          className="rounded-full bg-cream hover:bg-white max-sm:px-5 max-sm:text-[15px] max-[359px]:px-3.5 max-[359px]:text-sm"
        >
          <a href={`#${QUICK_BOOKING_ID}`} onClick={jumpToQuickBooking}>
            Đặt vé nhanh
          </a>
        </Button>
        <Button
          asChild
          size="lg"
          variant="outline"
          className="sun-sweep rounded-full border-white/70 bg-navy/40 text-white hover:bg-navy/65 max-sm:px-5 max-sm:text-[15px] max-[359px]:px-3.5 max-[359px]:text-sm"
        >
          <Link to="/showtimes">Xem lịch chiếu</Link>
        </Button>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="home-fold">
      <title>SkyCinema · Lịch chiếu và đặt vé xem phim</title>
      <HeroSky labelledBy={HERO_TITLE_ID}>
        <HeroIntro />
      </HeroSky>
      <div className="page-container pb-14 md:pb-16">
        <PosterOrbit className="relative z-10 -mt-(--hero-overlap)" />
        <div className="relative isolate mt-28 md:mt-32">
          <div aria-hidden="true" className="booking-sky" />
          <QuickBooking id={QUICK_BOOKING_ID} />
          <ViewportSection
            className="mt-10 md:mt-12"
            fallback={
              <div
                className="min-h-96"
                role="status"
                aria-label="Đang tải danh sách phim"
              />
            }
          >
            <Suspense
              fallback={<div className="skeleton min-h-96 rounded-panel" />}
            >
              <HomeMovieTabs />
            </Suspense>
          </ViewportSection>
        </div>
      </div>
    </div>
  );
}
