import { HeroSky } from '../../../components/sky/hero-sky';
import { FeaturedCarousel } from '../components/featured-carousel';
import { HomeMovieTabs } from '../components/home-movie-tabs';
import { QuickBooking } from '../components/quick-booking';

export default function HomePage() {
  return (
    <>
      <title>SkyCinema · Lịch chiếu và đặt vé xem phim</title>
      <HeroSky />
      <div className="page-container relative z-10 -mt-6 pb-14 md:pb-16">
        <QuickBooking />
        <FeaturedCarousel className="mt-10 md:mt-12" />
        <HomeMovieTabs className="mt-11 md:mt-14" />
      </div>
    </>
  );
}
