import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { HeroSky } from '../../../components/sky/hero-sky';
import { useReducedMotion } from '../../../hooks/use-reduced-motion';
import { cn } from '../../../lib/utils';
import { HomeMovieTabs } from '../components/home-movie-tabs';
import { PosterOrbit } from '../components/poster-orbit';
import { QuickBooking } from '../components/quick-booking';

const HERO_TITLE_ID = 'hero-title';
const QUICK_BOOKING_ID = 'quick-booking';

const HERO_LINK_CLASS =
  'font-semibold whitespace-nowrap underline decoration-2 underline-offset-[6px] transition-colors duration-150 hover:text-white';

function HeroIntro() {
  const reduced = useReducedMotion();

  function jumpToQuickBooking(event: MouseEvent<HTMLAnchorElement>) {
    const target = document.getElementById(QUICK_BOOKING_ID);
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({
      behavior: reduced ? 'auto' : 'smooth',
      block: 'start',
    });
    target.querySelector('select')?.focus({ preventScroll: true });
  }

  return (
    <div className="max-w-xl [text-shadow:0_2px_18px_rgb(16_47_80/0.45)]">
      <h1
        id={HERO_TITLE_ID}
        className="font-display text-[53px] leading-[1.1] text-cream md:text-[63px] xl:text-[76px]"
      >
        SkyCinema
      </h1>
      <p className="mt-4 text-lg leading-relaxed text-cream md:text-xl xl:mt-6 xl:text-[22px]">
        <span className="block">
          Xem{' '}
          <Link
            to="/movies"
            className={cn(HERO_LINK_CLASS, 'decoration-[#9fd6f2]')}
          >
            phim đang chiếu
          </Link>
          ,
        </span>
        <span className="block">
          tìm{' '}
          <Link
            to="/showtimes"
            className={cn(HERO_LINK_CLASS, 'decoration-[#f5b183]')}
          >
            suất gần bạn
          </Link>
          ,
        </span>
        <span className="block">
          hoặc{' '}
          <a
            href={`#${QUICK_BOOKING_ID}`}
            onClick={jumpToQuickBooking}
            className={cn(HERO_LINK_CLASS, 'decoration-[#f4c3d2]')}
          >
            đặt vé nhanh
          </a>
          .
        </span>
      </p>
    </div>
  );
}

export default function HomePage() {
  return (
    <>
      <title>SkyCinema · Lịch chiếu và đặt vé xem phim</title>
      <HeroSky labelledBy={HERO_TITLE_ID}>
        <HeroIntro />
      </HeroSky>
      <div className="page-container pb-14 md:pb-16">
        <PosterOrbit className="mx-auto mt-8 max-w-[880px] md:mt-12" />
        <QuickBooking id={QUICK_BOOKING_ID} className="mt-10 md:mt-12" />
        <HomeMovieTabs className="mt-11 md:mt-14" />
      </div>
    </>
  );
}
